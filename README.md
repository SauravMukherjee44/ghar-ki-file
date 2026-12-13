# Ghar Ki File · घर की फ़ाइल

**Keep home running. Together.**

Ghar Ki File is a voice-first workspace for Indian households. When the person who usually handles the bills, paperwork, or routines is away, another family member can ask what to do, see the source, and take over. The family can decide who sees each record and who handles the next step.

Built for the **Scaler × Wispr Flow Build for Bharat** finale.

**[Open the live app](https://ghar-ki-file-603623668823.asia-south1.run.app/)** · **[Watch the two-minute demo](https://ghar-ki-file-603623668823.asia-south1.run.app/demo/)** · **[Research & Results](https://ghar-ki-file-603623668823.asia-south1.run.app/#research)** · **[Run locally](#run-locally)**

## Watch the demo or open the live app

<table>
  <thead>
    <tr>
      <th>Two-minute walkthrough</th>
      <th>Scan to open the live app</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center">
        <a href="https://ghar-ki-file-603623668823.asia-south1.run.app/demo/">
          <img src="https://ghar-ki-file-603623668823.asia-south1.run.app/demo/poster.jpg" alt="Play the Ghar Ki File product walkthrough" width="590">
        </a>
      </td>
      <td align="center">
        <a href="https://ghar-ki-file-603623668823.asia-south1.run.app/">
          <img src="docs/finale/ghar-ki-file-qr.png" alt="QR code for the live Ghar Ki File app" width="160">
        </a>
      </td>
    </tr>
  </tbody>
</table>

The walkthrough was recorded in the deployed sample household. It uses Saurav Mukherjee’s ElevenLabs founder voice and includes English captions.

| Video time | What the demo shows |
| --- | --- |
| 0:00 | When the person who normally handles bills or paperwork is away, the family can find the record and take the next step. |
| 0:17 | **Ask the File** compares the bill and receipt, finds different account numbers, and keeps payment unconfirmed. |
| 0:32 | **Family Memories** retrieves the spare-key note and turns a WhatsApp message into a shared memory with its source. The video also shows sample Wispr Notetaker, document, and call imports. |
| 0:55 | **Cards & Utilities** verifies a sample provider reference, links a broadband account, and shows the refreshed statement and a sample bank card. |
| 1:09 | **Insurance handover** follows Arjun’s request, Meera’s share, and Arjun’s recheck through to completion. |
| 1:24 | **Family Workspace** shows Saurav assigning a responsibility and Arjun completing it. |
| 1:35 | **Mitra** opens Family Memories from a spoken request. The walkthrough closes with voice settings and the research screen. |

## Indian-language voice support

The hosted **Ask the File** and **Mitra** offer **13 live conversation choices** plus **Automatic**. You can select English, Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, or Urdu. In [Settings](https://ghar-ki-file-603623668823.asia-south1.run.app/#settings), open **Voice & Language → Live conversation language**, save your choice, and start a new conversation.

The [public demo’s scripted voice benchmark](#evaluation-and-benchmark) covered **English, Hindi, and Hinglish**. The wider language list applies to **hosted live conversation**. The separate recording fallback offers Hindi and English.

## Try it in three minutes

The live demo opens with a fictional household and requires no sign-in. Use **Demo controls → Reset sample** if the walkthrough has already been changed in your browser.

| Try this | What to look for |
| --- | --- |
| **Ask about a bill.** Open [Ask the File](https://ghar-ki-file-603623668823.asia-south1.run.app/#ask). Tap the mic once, ask “बिजली का बिल भर गया क्या?”, then say “पुराना वाला” when asked which flat. You can also type “Was the old flat’s electricity bill paid?” | Both amounts are ₹1,240, but the bill ends in **4271** and the receipt in **8642**. The app shows **Payment unconfirmed** and displays both records. |
| **Hand over an insurance card.** As Arjun, open the [insurance handover](https://ghar-ki-file-603623668823.asia-south1.run.app/#workflows/insurance). Request the current card, switch to Meera to share it, then return to Arjun and recheck. | Arjun first sees an expired card. After Meera confirms sharing, he can retrieve the current card. |
| **Navigate with Mitra.** Open **Ask Mitra** in the bottom-right corner and start a voice conversation. Say “Open Family Memories,” then “What do I need to do today?” or “Link a card.” | One microphone starts and ends the conversation. Mitra can open pages and review forms, read the current profile’s tasks, and prepare drafts. You confirm any save, share, or assignment in the app. |

| Mitra and Ask the File | Family Memories |
| --- | --- |
| ![Mitra voice panel over the Ask the File workspace](docs/screenshots/finale-mitra.jpg) | ![The interactive bookshelf in Family Memories](docs/screenshots/finale-memories.jpg) |

## What’s in the workspace

| Area | What you can do |
| --- | --- |
| **Today** | Open the active profile’s utility status, handovers, and recent memories. |
| **Ask the File** | Speak in a [supported live language](#indian-language-voice-support) or type a question. Follow up in the same session and read the evidence beside the answer. |
| **Family Memories** | Browse the bookshelf and chapters, search records, or save a note from dictation, a message, a document, or a recording. Review the source excerpts and select who can see them. |
| **Cards & Utilities** | Choose an account or card type, verify a sample provider reference, review the masked connection, and confirm. Refresh sample electricity, LPG, and broadband statements. An outage leaves the last successful check available. |
| **Family Workspace & Handovers** | Find family members, use a one-time invitation in another browser, share a record with selected members or the household, assign a responsibility as Saurav, and acknowledge it as the recipient. Refresh to see changes from another browser. |
| **Settings** | Set the active profile’s speech language and playback preference, manage connected apps, and reset the browser’s sample household. |

### Bring a source into a memory

Open **Family Memories → Add a memory → Add from a source**, choose the excerpts to keep, and review the draft and visibility before saving.

- **Wispr Flow** can dictate directly into the Details field using your device shortcut. The hosted **Wispr Notetaker** connector uses Wispr sign-in and can load recent summaries from an eligible account for review.
- **WhatsApp** accepts pasted messages, TXT or ZIP chat exports, and voice notes. The inbound **WhatsApp Business** inbox requires a configured Meta Business number and webhook and is disabled on the public demo.
- **Documents and calls** support selectable-text PDFs, DOCX, text, PNG and JPEG images, and supported recordings. The limit is 8 MB per upload, up to 12 PDF pages or 90 seconds of audio. On configured cloud runs, Gemini can draft or translate with links to source excerpts. The app keeps extracted evidence for review and discards the original upload.

## Evaluation and benchmark

| Check | Result |
| --- | --- |
| Public voice benchmark | **46/48** turns returned the expected outcome and source across Hindi, Hinglish, and English. |
| Time to first returned audio | **1.53 s median**, **1.90 s p90**, measured from the end of scripted speech in an open session. |
| Workflow checks | **8/8** passed and were verified again after the finale deployment. |
| Mitra action tests | **12/14** in the release rehearsal and **6/7** in the public smoke test. The spoken assignment was the public miss. |

The public benchmark used scripted questions and fictional records on 13 December 2026. Hindi scored **14/16**, Hinglish **16/16**, and English **16/16**. Both misses came from an ambiguous Hindi question about house papers. The research page lists the measured revision, connection setup times, and the planned household pilot. Household time savings await pilot measurement. [Read the results and methodology](https://ghar-ki-file-603623668823.asia-south1.run.app/#research)

![Research & Results with selectable figures for evidence accuracy, response time, and workflow checks](docs/screenshots/finale-research.jpg)

## Run locally

Install Docker with Compose, then run this from a terminal.

```sh
git clone https://github.com/SauravMukherjee44/ghar-ki-file.git
cd ghar-ki-file
docker compose up --build
```

Open [http://localhost:8080](http://localhost:8080). In **Ask the File**, tap the microphone to start and again to finish a local recording. The transcript is editable and typing is always available there.

- **Credentials and storage.** Compose uses SQLite and bundled speech tools without cloud credentials. The sample household persists in the `ghar-data` volume and is tied to the browser’s session cookie.
- **First build.** Internet is needed for the base images, packages, and the checksum-verified 181 MiB Whisper model. After building, run `docker compose up --no-build --pull never` to start the installed image. CPU transcription speed depends on the machine.
- **Browser.** Use localhost or HTTPS for microphone access. If port `8080` is busy, change the host port in [docker-compose.yml](docker-compose.yml).
- **Cloud features.** Mitra’s continuous voice, Gemini drafting, Wispr sign-in, and WhatsApp Business forwarding require their respective online services and configuration. Typed lookup, sample accounts, record sharing, and handovers run in the local build.

## Architecture

| Layer | Implementation |
| --- | --- |
| **Web** | React 19, TypeScript, Vite, Tailwind CSS, and Motion. FastAPI serves the built app and its APIs. |
| **Voice** | Cloud Run uses Gemini Live over WebSocket for conversation. Docker uses whisper.cpp for transcription and browser speech or eSpeak NG for playback. Google Cloud Speech-to-Text and Text-to-Speech also support hosted recording and playback. |
| **Records** | The server validates the active profile and record visibility, resolves the household intent and evidence, then sends the result back to the app. Voice can prepare a draft and open its review screen. |
| **Data** | Firestore on Cloud Run in Mumbai and SQLite in Docker. HTTP rate limits and walkthrough quotas constrain demo traffic. |

The repository is organised into [backend and integrations](app/), [web app](web/), [tests](tests/), and [deployment and benchmark scripts](scripts/). The demo uses fictional sample providers and does not make payments, validate coverage, or connect to real banks. Use sample data when trying it.

### How the hosted app scales

- **Traffic.** Cloud Run in Mumbai adds FastAPI instances as traffic grows, within the deployment’s configured limits. Firestore stores household records, member access, and walkthrough counters, so requests on different instances use the same data. Firestore transactions keep updates and shared admission limits consistent across instances. [Cloud Run autoscaling](https://docs.cloud.google.com/run/docs/about-instance-autoscaling)
- **Voice and languages.** Gemini Live handles streaming speech over WebSockets. Each language choice uses the same backend to check what the active family member can see and retrieve the source. Live conversations occupy a connection for their duration, while the household data stays in Firestore. [Cloud Run WebSockets](https://docs.cloud.google.com/run/docs/triggering/websockets)
- **Public demo limits.** The current deployment is configured for a maximum of **2 instances** and **4 concurrent requests per instance**. The app allows **2 simultaneous live voice sessions per instance** and admits up to **500 new walkthroughs per rolling hour** and **1,000 per rolling day**. These are configuration limits. The [evaluation](#evaluation-and-benchmark) measures accuracy and response time.
- **Scaling beyond the demo.** A larger deployment can raise the instance, concurrency, and walkthrough limits after load testing ordinary requests and live voice together. Voice capacity also depends on available Gemini Live capacity and the app’s per-instance voice cap. The service settings and walkthrough quotas are in the [deployment script](scripts/deploy-cloud-run.sh), and the voice cap is in [the live conversation handler](app/live.py).

## Verify the build

Use Python 3.12 and Node.js 22 for the developer checks.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt -r requirements-live.txt httpx
python -m unittest discover -s tests -v
npm ci --prefix web
npm run build --prefix web
```

With the app running, check health and run the eight workflow scenarios.

```sh
curl -fsS http://localhost:8080/health
python scripts/benchmark-workflows.py http://localhost:8080 --out /tmp/ghar-workflows.json
```

The [voice runner](scripts/benchmark-voice.py) uses macOS `say`, `afconvert`, the Lekha and Rishi voices, and `websockets==12.0` for Live runs. It supports `--suite mitra` for navigation and draft tests. The dated figures displayed in the app are in [benchmark-results.json](web/src/benchmark-results.json).

## Deploy your own instance

The event submission uses the [existing Cloud Run URL](https://ghar-ki-file-603623668823.asia-south1.run.app/). To deploy a separate copy, use the Google Cloud CLI and a billing-enabled project where you can enable APIs, create service accounts, and grant IAM roles.

```sh
gcloud auth login
scripts/deploy-cloud-run.sh YOUR_PROJECT_ID
```

The script builds the container with Cloud Build, stores it in Artifact Registry, and provisions Cloud Run and Firestore in `asia-south1`. Set `GHAR_LIVE_VOICE=1` when running the script to build with cloud voice dependencies. The Cloud Run runtime identity also needs Vertex AI inference access for Live voice and Gemini drafting. See [the environment template](.env.example) for import, Wispr and WhatsApp configuration. Use deployment secrets for credentials. Cloud resources and hosted speech usage can incur charges.

## Brand and demo assets

- [Finale poster](docs/finale/ghar-ki-file-product-banner.png) · [iPad showcase](docs/finale/ghar-ki-file-ipad-landscape.png) · [QR code for the submitted URL](docs/finale/ghar-ki-file-qr.png)
- [App icon](web/public/favicon.svg) · [Mitra artwork](web/public/mitra-pet.png) · [Live app screenshots](docs/screenshots/)

The household artwork and demo data depict a fictional family. The Research and request-activity scenes use the supplied Dot and ECHOID motion assets. The Research phone uses the [Nokia Cellphone FC Small webfont](https://www.onlinewebfonts.com/fonts).
