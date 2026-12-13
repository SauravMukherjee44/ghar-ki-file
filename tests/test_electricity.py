import os
from unittest import TestCase
from unittest.mock import patch
from google.api_core.exceptions import ResourceExhausted

from test_api import app
from fastapi.testclient import TestClient


class ElectricityWorkflowTests(TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.client.get("/api/household")

    def post(self, path, data, status=200):
        result = self.client.post("/api/" + path, json=data)
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def check(self, words):
        return self.post("electricity/check", {"text": words})

    def test_hinglish_clarification_survives_a_new_request(self):
        self.assertEqual(self.check("बिजली का बिल भर गया क्या?")["code"], "clarify")
        answer = self.check("purana wala")
        self.assertEqual(answer["code"], "unconfirmed")
        self.assertEqual(answer["language"], "hi")
        self.assertEqual([entry["account"][-4:] for entry in answer["records"]], ["4271", "8642"])
        self.assertEqual([entry["state"] for entry in answer["steps"]], ["done"] * 3)
        self.assertEqual(self.check("रसीद दिखाओ")["account"], "old")

    def test_draft_must_be_explicitly_saved_and_shared(self):
        words = "पुराने फ्लैट के बिजली बिल का महीना देख लेना।"
        self.post("electricity/draft", {"text": words}, 403)
        before = self.post("role/mother", {})["notes"]["old"]["text"]
        draft = self.post("electricity/draft", {"text": words})["draft"]
        self.assertEqual(draft["account"], "old")
        self.assertEqual(self.client.get("/api/household").json()["notes"]["old"]["text"], before)
        save = {"draft_id": draft["id"], "text": words, "account": "old", "shared": False}
        self.post("electricity/save", {**save, "draft_id": "0" * 32}, 409)
        self.assertEqual(self.post("electricity/save", save)["notes"]["old"]["text"], words)
        self.post("electricity/save", save)
        self.post("role/son", {})
        denied = self.check("पुराना बिजली बिल")
        self.assertEqual(denied["code"], "unshared")
        self.assertNotIn("records", denied)
        self.post("role/mother", {})
        new_draft = self.post("electricity/draft", {"text": words})["draft"]
        self.post("electricity/save", {**save, "draft_id": new_draft["id"], "shared": True})
        self.post("role/son", {})
        self.assertEqual(self.check("पुराना बिजली बिल")["instruction"], words)

    def test_confirmed_payment_and_outage_are_explained(self):
        self.post("scenario/paid", {})
        paid = self.check("account 4271 electricity bill")
        self.assertEqual(paid["code"], "paid")
        self.post("scenario/outage", {})
        outage = self.check("can you check again?")
        self.assertEqual(outage["code"], "outage")
        self.assertEqual(outage["steps"][1]["state"], "blocked")
        self.assertEqual(outage["checked_at"], paid["checked_at"])

    def test_reply_is_scoped_to_the_same_household_and_role(self):
        url = "/api/electricity/replies/" + self.check("old flat bill")["reply_id"]
        self.assertEqual(TestClient(app).get(url).status_code, 404)
        self.post("role/mother", {})
        self.assertEqual(self.client.get(url).status_code, 404)

    def test_short_hindi_follow_up_uses_hindi_recognition(self):
        self.check("बिजली का बिल भर गया क्या?")
        with patch("app.main.transcribe_audio", return_value={"text": "पुराना वाला।"}) as recognizer:
            result = self.client.post("/api/transcribe", content=b"audio")
        self.assertEqual(result.status_code, 200)
        recognizer.assert_called_once_with(b"audio", "hi", "question")

    @patch.dict(os.environ, {"GHAR_TTS": "google"})
    @patch("app.speech.google_client")
    def test_hosted_reply_sends_application_text_to_google(self, provider):
        synthesize = provider.return_value.synthesize_speech
        synthesize.return_value.audio_content = b"mock mp3"
        answer = self.check("पुराने फ्लैट का बिजली बिल")
        response = self.client.get("/api/electricity/replies/" + answer["reply_id"])
        self.assertEqual(response.headers["X-Voice-Provider"], "google")
        self.assertEqual(response.content, b"mock mp3")
        request = synthesize.call_args.kwargs["request"]
        self.assertEqual(request["input"], {"text": answer["speech"]})
        self.assertEqual(request["voice"]["name"], "hi-IN-Chirp3-HD-Kore")

    @patch.dict(os.environ, {"GHAR_TTS": "google"})
    @patch("app.speech.local_audio", return_value=b"local wav")
    @patch("app.speech.google_client")
    def test_provider_quota_failure_uses_local_playback(self, provider, local_synthesis):
        provider.return_value.synthesize_speech.side_effect = ResourceExhausted("quota")
        answer = self.check("old flat electricity bill")
        response = self.client.get("/api/electricity/replies/" + answer["reply_id"])
        self.assertEqual(response.headers["X-Voice-Provider"], "local")
        self.assertEqual(response.content, b"local wav")
        local_synthesis.assert_called_once_with(answer["speech"], answer["language"])
