#!/usr/bin/env bash
set -euo pipefail

project="${1:?Usage: scripts/deploy-cloud-run.sh BILLING_ENABLED_PROJECT_ID}"
region="asia-south1"
service="ghar-ki-file"
database="ghar-ki-file"
identity="${service}@${project}.iam.gserviceaccount.com"
root="$(cd "$(dirname "$0")/.." && pwd)"

if [[ "$(gcloud billing projects describe "$project" --format='value(billingEnabled)')" != "True" ]]; then
  echo "Enable Cloud Billing on $project first." >&2
  exit 1
fi

gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com \
  firestore.googleapis.com iam.googleapis.com --project "$project"
if ! gcloud firestore databases describe --database "$database" --project "$project" >/dev/null 2>&1; then
  gcloud firestore databases create --database "$database" --location "$region" \
    --type firestore-native --project "$project"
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

gcloud run deploy "$service" --source "$root" --project "$project" --region "$region" \
  --allow-unauthenticated --service-account "$identity" --memory 2Gi --cpu 2 \
  --concurrency 4 --max 2 --min 0 --timeout 60 --port 8080 \
  --set-env-vars "GHAR_STORAGE=firestore,FIRESTORE_DATABASE=$database" --quiet
gcloud run services describe "$service" --project "$project" --region "$region" --format='value(status.url)'
