#!/usr/bin/env bash
set -euo pipefail

project="${1:?Usage: scripts/deploy-cloud-run.sh BILLING_ENABLED_PROJECT_ID [GCLOUD_ACCOUNT]}"
if [[ -n "${2:-}" ]]; then
  export CLOUDSDK_CORE_ACCOUNT="$2"
fi
region="asia-south1"
service="ghar-ki-file"
database="ghar-ki-file"
repository="cloud-run-source-deploy"
image="$region-docker.pkg.dev/$project/$repository/$service"
identity="${service}@${project}.iam.gserviceaccount.com"
builder="${service}-build@${project}.iam.gserviceaccount.com"
root="$(cd "$(dirname "$0")/.." && pwd)"
walkthroughs_per_hour="${GHAR_WALKTHROUGHS_PER_HOUR:-500}"
walkthroughs_per_day="${GHAR_WALKTHROUGHS_PER_DAY:-1000}"
live_voice="${GHAR_LIVE_VOICE:-0}"
request_timeout=60

if [[ "$(gcloud billing projects describe "$project" --format='value(billingEnabled)')" != "True" ]]; then
  echo "Enable Cloud Billing on $project first." >&2
  exit 1
fi

gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  firestore.googleapis.com iam.googleapis.com texttospeech.googleapis.com speech.googleapis.com --project "$project"
for attempt in {1..8}; do
  if gcloud firestore databases list --project "$project" --quiet --limit 1 >/dev/null; then
    break
  fi
  if [[ "$attempt" == 8 ]]; then
    exit 1
  fi
  sleep 5
done
if ! gcloud firestore databases describe --database "$database" --project "$project" >/dev/null 2>&1; then
  gcloud firestore databases create --database "$database" --location "$region" \
    --type firestore-native --project "$project" --quiet
fi
if [[ "$(gcloud firestore databases describe --database "$database" --project "$project" --format='value(locationId)')" != "$region" ]]; then
  echo "The existing $database database must be in $region." >&2
  exit 1
fi

if ! gcloud iam service-accounts describe "$identity" --project "$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$service" --display-name "Ghar Ki File Cloud Run runtime" --project "$project"
fi
gcloud projects add-iam-policy-binding "$project" --member "serviceAccount:$identity" \
  --role roles/datastore.user \
  --condition "expression=resource.name == 'projects/$project/databases/$database',title=GharKiFileDatabase" \
  --quiet >/dev/null

gcloud projects add-iam-policy-binding "$project" --member "serviceAccount:$identity" \
  --role roles/serviceusage.serviceUsageConsumer --condition=None --quiet >/dev/null
gcloud projects add-iam-policy-binding "$project" --member "serviceAccount:$identity" \
  --role roles/speech.client --condition=None --quiet >/dev/null
if [[ "$live_voice" == 1 ]]; then
  gcloud services enable aiplatform.googleapis.com --project "$project"
  request_timeout=120
fi

if ! gcloud iam service-accounts describe "$builder" --project "$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${service}-build" --display-name "Ghar Ki File build identity" --project "$project"
fi
gcloud projects add-iam-policy-binding "$project" --member "serviceAccount:$builder" \
  --role roles/run.builder --condition=None --quiet >/dev/null

if ! gcloud artifacts repositories describe "$repository" --project "$project" --location "$region" >/dev/null 2>&1; then
  gcloud artifacts repositories create "$repository" --project "$project" --location "$region" \
    --repository-format docker --quiet
fi
tag="$(date -u +%Y%m%d-%H%M%S)"
gcloud builds submit "$root" --config "$root/cloudbuild.yaml" --region "$region" --project "$project" \
  --service-account "projects/$project/serviceAccounts/$builder" \
  --substitutions "_GHAR_IMAGE=$image:$tag,_GHAR_WITH_LIVE_VOICE=$live_voice" --quiet
digest="$(gcloud artifacts docker images describe "$image:$tag" --project "$project" --format='value(image_summary.digest)')"
gcloud run deploy "$service" --image "$image@$digest" --project "$project" --region "$region" \
  --allow-unauthenticated --service-account "$identity" --memory 2Gi --cpu 2 \
  --concurrency 4 --max 2 --min 0 --timeout "$request_timeout" --port 8080 \
  --set-env-vars "GHAR_STORAGE=firestore,FIRESTORE_DATABASE=$database,GHAR_TTS=google,GHAR_STT=google,GHAR_WALKTHROUGHS_PER_HOUR=$walkthroughs_per_hour,GHAR_WALKTHROUGHS_PER_DAY=$walkthroughs_per_day,GHAR_LIVE_VOICE=$live_voice,GHAR_LIVE_PROJECT=$project" --quiet
gcloud run services describe "$service" --project "$project" --region "$region" --format='value(status.url)'
