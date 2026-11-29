"""Bundled offline speech and optional Google Cloud Text-to-Speech."""

from functools import lru_cache
import logging
import os
from pathlib import Path
import subprocess
import tempfile
from threading import BoundedSemaphore

from fastapi import HTTPException
from google.api_core.exceptions import GoogleAPICallError
from google.auth.exceptions import GoogleAuthError

VOICES = {"hi": "hi-IN-Chirp3-HD-Kore", "en": "en-IN-Chirp3-HD-Kore"}
HOSTED_CONCURRENCY = BoundedSemaphore(2)
LOGGER = logging.getLogger(__name__)


def local_audio(text, language):
    with tempfile.TemporaryDirectory() as temp:
        output = Path(temp) / "reply.wav"
        try:
            subprocess.run(
                [os.getenv("ESPEAK_BIN", "espeak-ng"), "-v", language, "-s", "138",
                 "-w", str(output), "--stdin"],
                input=text.encode(), capture_output=True, timeout=8, check=True,
            )
            return output.read_bytes()
        except (OSError, subprocess.SubprocessError) as error:
            raise HTTPException(503, "Speech playback is unavailable.") from error


def hosted_enabled():
    return os.getenv("GHAR_TTS") == "google"


@lru_cache(maxsize=1)
def google_client():
    from google.cloud import texttospeech

    return texttospeech.TextToSpeechClient(
        client_options={"api_endpoint": "asia-southeast1-texttospeech.googleapis.com"},
    )


def hosted_audio(text, language):
    if not hosted_enabled() or not HOSTED_CONCURRENCY.acquire(blocking=False):
        return None
    name = VOICES[language]
    try:
        response = google_client().synthesize_speech(
            request={
                "input": {"text": text},
                "voice": {"language_code": name[:5], "name": name},
                "audio_config": {"audio_encoding": "MP3"},
            },
            retry=None,
            timeout=5,
        )
        return response.audio_content or None
    except (GoogleAPICallError, GoogleAuthError, OSError) as error:
        LOGGER.warning("Cloud speech unavailable: %s", type(error).__name__)
        return None
    finally:
        HOSTED_CONCURRENCY.release()


def cloud_recognition_enabled():
    return os.getenv("GHAR_STT") == "google"


def recognize_cloud(payload, language):
    if not cloud_recognition_enabled():
        return None

    from base64 import b64encode
    from google.auth.transport.requests import AuthorizedSession
    from requests.exceptions import RequestException

    locale = "en-IN" if language == "en" else "hi-IN"
    config = {
        "languageCode": locale,
        "model": "latest_short",
        "enableAutomaticPunctuation": True,
    }
    if language == "auto":
        config["alternativeLanguageCodes"] = ["en-IN"]

    try:
        credentials, project = recognition_credentials()
        with AuthorizedSession(credentials) as client:
            response = client.post(
                "https://speech.googleapis.com/v1/speech:recognize",
                json={"config": config, "audio": {"content": b64encode(payload).decode("ascii")}},
                headers={"x-goog-user-project": project} if project else {},
                timeout=(1.5, 3.5),
                max_allowed_time=5,
            )
            response.raise_for_status()
            return " ".join(
                segment["alternatives"][0]["transcript"].strip()
                for segment in response.json().get("results", []) if segment.get("alternatives")
            ).strip()
    except (GoogleAuthError, RequestException, ValueError) as error:
        LOGGER.warning("Cloud transcription unavailable: %s", type(error).__name__)
        return None


@lru_cache(maxsize=1)
def recognition_credentials():
    from google.auth import default

    return default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
