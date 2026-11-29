# Ghar Ki File · घर की फ़ाइल

Ghar Ki File is a voice-first family playbook for the person taking over at home. One family member records how a bill, document, or routine is handled and chooses who can see it. Another asks in Hindi, Hinglish, or English and sees the records behind the answer.

Built for the Scaler × Wispr Flow **Build for Bharat** hackathon.

**[Open the live app](https://ghar-ki-file-603623668823.asia-south1.run.app/)** · **[Watch the 1:47 product walkthrough](https://youtu.be/kfhOElApSmU)** · **[Run it locally](#run-locally)**

![Ghar Ki File household overview with the family archive, voice assistant and common handovers](docs/screenshots/household-overview.webp)

## What you can try

| Part of the app | What it does |
| --- | --- |
| **Ask the File** | Record or type a question, review the transcript, follow the lookup, and replay the answer. |
| **Bills & Utilities** | Link a bill instruction to a masked account. The app checks the biller, account, billing month and saved receipt before confirming payment. |
| **Health & Insurance** | Spot an expired card, request the current one, and check it again after a family member shares it. |
| **Family Memories** | Capture, search and edit household instructions for documents, healthcare, routines, home care and contacts. Filter by folder or contributor. |
| **Workflows, Bahi Khata and Settings** | See how a handover works, browse the household’s linked electricity accounts, and change the active profile’s recognition language or reply playback. |

## Run locally

You need Docker with Compose and a browser with microphone support. Allow a few minutes for the first build and keep an internet connection for the image, package, compiler and model downloads.

```sh
git clone https://github.com/SauravMukherjee44/ghar-ki-file.git
cd ghar-ki-file
docker compose up
```

1. Open [http://localhost:8080](http://localhost:8080).
2. Open **Ask the File**, tap the microphone, and allow browser access. Tap again to finish the recording. You can edit the transcript or type directly.
3. Press **Ctrl+C** in the terminal to stop the app. Restart with `docker compose up`. Your household persists in the `ghar-data` SQLite volume and is associated with your browser’s demo session cookie.

Compose uses built-in defaults. No `.env`, Google login, API key, or host Python or Node installation is required. The first build bundles a checksum-verified **181 MiB** multilingual Whisper model, fonts, sample data and local speech playback. After the build, the app runs offline. To repeat a previously built run without building or pulling anything, use `docker compose up --no-build --pull never`.

### Local constraints

- **Build and storage.** An earlier build on an Apple M2 with 8 GB RAM took about **2 minutes 5 seconds** with cached base images and a fresh model download. A clean machine also downloads base images and build dependencies. The tested arm64 image is about **263 MB**. Docker’s build cache uses additional disk space.
- **Speech speed and recognition.** CPU transcription varies with hardware. In a small test using the same three prerecorded Hindi and Hinglish questions three times per build, median transcription response was **11.52 s** in Docker on that Apple M2 and **1.47 s** on Cloud Run. The local build missed the same Hinglish question in all three repeats. Correct its transcript or type the question if that happens. These times cover transcription requests, excluding recording, lookup and playback.
- **Microphone and playback.** Use `localhost` or HTTPS so the browser can enable microphone capture. Recordings are limited to 20 seconds. If autoplay is blocked, select **Replay**. Local playback uses an available offline device voice or the bundled eSpeak NG voice.
- **Port and state.** Port `8080` must be free. If it is in use, change the host side of `8080:8080` in `docker-compose.yml` and open that port. Use **Demo controls → Reset sample** to reset the current browser’s household.

## Test the handovers

Use the same steps in the live app or locally. Reset the sample first if a previous walkthrough changed the scenario or shared the card.

### Electricity bill

1. Switch to **Meera** and open **Ask the File → Leave a bill instruction**. Record or type “पुराने फ्लैट का बिजली बिल देखते समय, रसीद में खाता और महीना मिला लेना।” Review the draft, link **Old flat**, and select **Share this instruction with Arjun** before saving.
2. Switch to **Arjun** and ask “बिजली का बिल भर गया क्या?” The file asks which flat. Reply “पुराना वाला।” You can also type “Was the old flat’s electricity bill paid?”
3. Check **Payment unconfirmed**. The demo biller shows ₹1,240 due on account **4271**. The ₹1,240 receipt belongs to the new flat, account **8642**. Change the biller scenario in **Demo controls** to try a matching receipt, a wrong billing month, or a biller outage.

![The old-flat bill and new-flat receipt show the same amount and different account endings](docs/screenshots/bill-evidence.webp)

### Insurance card

1. As **Arjun**, open **Workflows → Hand over an insurance card** or ask the file “अस्पताल के लिए कौन सा बीमा कार्ड ले जाऊँ?” Check that only the expired card is available.
2. Select **Request current card** and continue as **Meera**. Review the replacement and select **Share current card with Arjun**.
3. Switch back to **Arjun** and ask again. The current card now appears. The app checks the saved expiry date and the selected profile’s access before returning the card.

| Before sharing | After Meera shares the current card |
| --- | --- |
| ![Expired former employer insurance card in Arjun’s result](docs/screenshots/insurance-expired.webp) | ![In-date family insurance card available in Arjun’s result](docs/screenshots/insurance-current.webp) |

### Family archive

Ask “मेरे घर के पेपर कहाँ हैं?” or “Who is our family doctor?” In **Family Memories**, create a fictional note, mark it private and switch profiles to check that the other person cannot see it. Switch back and edit the note to share it.

<details>
<summary>More app screenshots</summary>

| Ask the File | Family Memories |
| --- | --- |
| ![Voice recording, editable transcript and lookup activity](docs/screenshots/ask-the-file.webp) | ![Search, filters and shared memories](docs/screenshots/family-memories.webp) |
| **Workflows** | **Settings** |
| ![Household workflow guide and handover options](docs/screenshots/workflows.webp) | ![Profile-specific speech and replay preferences](docs/screenshots/settings.webp) |

</details>

## Technical overview

| Layer | Docker | Hosted demo |
| --- | --- | --- |
| **App** | React, TypeScript and Vite. FastAPI serves the UI and APIs. | Same app on Google Cloud Run in Mumbai. |
| **Speech recognition** | Bundled `whisper.cpp` with the multilingual Small model. | Google Cloud Speech-to-Text `latest_short`, with local Whisper fallback. |
| **Spoken replies** | An offline browser voice when available, with eSpeak NG as fallback. | Google Cloud Text-to-Speech Chirp 3 HD Kore for Hindi and Indian English, with local playback fallback. |
| **State** | SQLite in the Compose volume. | Firestore in Mumbai. |

The browser captures short WAV recordings using an AudioWorklet. FastAPI transcribes each clip, then the workflow router checks what the active profile can see and resolves the request against the relevant records. The electricity workflow checks the account and month. The insurance workflow checks sharing and expiry. The transcript is editable, and the evidence stays visible after the spoken reply. The app discards raw recordings after transcription. In the hosted demo, Google receives the recognition audio and the generated reply text for synthesis.

The household and its records are fictional. Profile switching is deliberate so visitors can try both sides of a handover. The biller is simulated and read-only. The insurance check does not verify coverage or hospital eligibility. Use sample information in the public demo.

### Traffic limits

The first household API request starts a 30-minute walkthrough for that browser session. Role switches, resets and follow-up questions stay in the same walkthrough. New walkthroughs share rolling limits of **500 per hour** and **1,000 per 24 hours**, enforced in Firestore across Cloud Run instances and in SQLite for local Docker.

Each walkthrough allows 120 API requests, up to 45 per minute. Transcription and speech playback share a 24-request allowance within that total. Every HTTP route, including assets and health, also has a per-instance limit of 600 requests per minute. API routes have an additional per-instance limit of 240 per minute. The server returns HTTP 429 with a `Retry-After` header when a limit is reached.

Set `GHAR_WALKTHROUGHS_PER_HOUR` and `GHAR_WALKTHROUGHS_PER_DAY` before starting Compose or running the deploy script to override the default admission limits.

## Run the regression tests

For contributors with Python 3.12 and Node.js 22:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt httpx
python -m unittest discover -s tests -v

npm ci --prefix web
npm run build --prefix web
```

The tests cover session isolation, record visibility, receipt reconciliation, the biller outage path, memory updates and speech fallbacks. With the app running, `curl -fsS http://localhost:8080/health` should return `{"status":"ok"}`.

Release verification on Apple Silicon included a fresh Compose checkout with no `.env`, SQLite persistence across a restart, and both handovers with prerecorded Hindi clips and local speech playback in a container with networking disabled. Both handovers were also checked against the hosted demo.

## Deploy your own live demo

The existing public instance is available at **[Ghar Ki File on Cloud Run](https://ghar-ki-file-603623668823.asia-south1.run.app/)**.

To deploy a separate instance, install the Google Cloud CLI, sign in, and use a billing-enabled project where you can enable APIs, create service accounts, and grant IAM roles. From a clean checkout at the repository root, run:

```sh
gcloud auth login
scripts/deploy-cloud-run.sh YOUR_PROJECT_ID
```

The deploy script builds the root Dockerfile through Cloud Build, pushes the image to Artifact Registry, and deploys the public HTTPS service to Cloud Run. It uses a dedicated build identity and runtime identity, configures a named Firestore database in `asia-south1`, and enables Google speech through the runtime identity. The script prints the service URL. Append `/health` to check your deployment and run both handovers above in a fresh browser session.

Hosting, build, database and hosted speech usage are billed to your Google Cloud project. The keyless local build is available independently. See [`.env.example`](.env.example) for optional storage and speech settings.

The original AI-generated household artwork depicts the fictional Sharma family. The screenshots show the hosted prototype with sample data.
