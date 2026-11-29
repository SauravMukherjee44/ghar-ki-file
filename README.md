# Ghar Ki File · घर की फ़ाइल

A voice-first family playbook that helps one person take over a household responsibility from another. Built for Scaler × Wispr Flow, **Everyday access for all**.

## Run locally

From the repository root:

```sh
docker compose up
```

Open [http://localhost:8080](http://localhost:8080) in a recent Chrome, Firefox, or Safari and allow the microphone. Docker with Compose and a browser are sufficient. The first image build downloads dependencies and a checksum-verified 181 MiB multilingual Whisper model. The model, speech synthesis, fonts, and examples are then available locally. No API credentials, Google sign-in, or .env file are needed. SQLite data persists in the Compose volume.

## Try both handovers

1. **Electricity bill.** Start as **Arjun** and say **“पुराने फ्लैट का बिजली बिल भर गया है क्या?”**. Stop recording, review the transcript, and choose **Check the file**. The simulated biller shows ₹1,240 due on account ending 4271. The saved ₹1,240 receipt is linked to 8642. The app reads out the discrepancy. In **Demo controls**, try a matching payment, a wrong billing month, or a biller outage.
2. **Leave an instruction.** Switch to **Meera**, choose **Leave an instruction**, and record your process. Review the transcript, select the linked masked account, and choose whether to share with Arjun. Switch back to see how that choice affects his lookup.
3. **Insurance.** As Arjun, ask **“अस्पताल के लिए कौन सा बीमा कार्ड ले जाऊँ?”**. The expired card is visible. Choose **Record missing current card**, switch to Meera, and share the current card. Switch back to Arjun and repeat the question.
4. To hear a sample prompt, select a task card on the right. Examples fill the editable input. Use the microphone to try your own words. Open **Demo controls** to reset your sample household.

Both displayed roles are deliberate demo personas in the same fictional household. Each visitor receives a separate sample household. The app verifies record access for the active persona and never initiates payments. Use fictional input when trying the public demo.

## How it works

The browser captures PCM microphone audio via an AudioWorklet and sends a short WAV file to FastAPI. The bundled whisper.cpp engine transcribes the recording. A local intent router handles household questions in Hindi, Hinglish, and English, asks for the property when ambiguous, and runs the applicable lookup. Account, provider, and billing month establish receipt matches. The biller status and an unambiguous visible receipt establish verified payment. eSpeak NG generates replayable speech locally. Raw recordings are discarded after transcription.

React, TypeScript, Vite, FastAPI, SQLite, whisper.cpp, eSpeak NG. The Cloud Run profile uses Firestore. There are no metered model APIs or runtime CDNs. CPU transcription can be slower on low-powered machines, especially on the first request. The editable transcript and typed input keep the flow usable when a recording is unclear.

## Tests and hosting

The Docker run above is the submission entry point. For API regression tests on a development machine:

```sh
python3 -m pip install -r requirements.txt httpx
python3 -m unittest discover -s tests -v
```

For a public HTTPS deployment, a maintainer with a billing-enabled Google Cloud project can run `scripts/deploy-cloud-run.sh PROJECT_ID`. It deploys the same Dockerfile to Cloud Run and uses a dedicated service identity and Firestore database in Mumbai. Build and hosting charges are borne by the deployment project. Deploy from a clean checkout of the submission commit. Cloud access is required solely for this hosting step.

The household scene is original AI-generated editorial artwork. It depicts the fictional family used in the demo.

## Local verification

The first successful build took about 2 minutes 5 seconds on an Apple M2 (Docker Desktop 29.7.2), with base images already cached and the model downloaded during the run. The packaged arm64 image is about 263 MB. An uncached build also pulls the base images and compiler dependencies. Startup and transcription time depend on available CPU and RAM.

On that machine, a clean local clone started with Compose and no project configuration. In a container with networking disabled, both recorded Hindi questions produced the expected results and playable spoken answers. Median transcription time was 11.2 seconds across three requests. The speech model made some spelling errors, so the interface lets the speaker review the transcript before the lookup. SQLite instruction persistence was verified after a restart.
