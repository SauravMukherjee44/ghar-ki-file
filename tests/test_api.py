import os
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient

fixture = tempfile.TemporaryDirectory()
os.environ["GHAR_DB"] = str(Path(fixture.name) / "test.sqlite")
os.environ["GHAR_WEB"] = fixture.name

from app.main import app


class HandoverTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.client.get("/api/household")

    def ask(self, text, followup=False):
        response = self.client.post("/api/ask", json={"text": text, "followup": followup})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_equal_amount_wrong_account(self):
        answer = self.ask("पुराने फ्लैट का बिजली बिल भर गया है क्या?")
        self.assertEqual(answer["code"], "unconfirmed")
        self.assertEqual([item["amount"] for item in answer["records"]], [1240, 1240])
        self.assertEqual([item["account"][-4:] for item in answer["records"]], ["4271", "8642"])
        self.assertEqual(answer["language"], "hi")

    def test_handled_variations(self):
        self.assertEqual(self.ask("Was the electricity bill paid?")["code"], "clarify")
        self.assertEqual(self.ask("Purana flat", True)["code"], "unconfirmed")
        self.assertEqual(self.ask("Old flat")["code"], "retry")

    def test_companion_navigates_without_mutating_household_access(self):
        for text, expected in [
            ("Can you open Family Memories?", "memories"),
            ("settings kholo", "settings"),
            ("बीमा हैंडओवर खोलो", "insurance"),
            ("Add a memory", "new_memory"),
        ]:
            with self.subTest(text=text):
                answer = self.client.post("/api/household/check", json={"text": text}).json()
                self.assertEqual((answer["code"], answer["destination"]), ("navigation", expected))
                self.assertTrue(answer["reply_id"])
        self.assertNotIn("destination", self.client.post("/api/household/check", json={"text": "Where are the house papers?"}).json())
        self.assertNotIn("destination", self.client.post("/api/household/check", json={"text": "Open https://example.org"}).json())
        self.assertEqual(self.client.get("/api/cards/current").status_code, 404)

    def test_biller_changes_and_last_check(self):
        before = self.ask("old flat bill")["checked_at"]
        self.client.post("/api/scenario/outage")
        self.assertEqual(self.ask("old flat bill")["checked_at"], before)
        self.client.post("/api/scenario/wrong_month")
        self.assertEqual(self.ask("old flat bill")["code"], "unconfirmed")
        self.client.post("/api/scenario/paid")
        self.assertEqual(self.ask("old flat bill")["code"], "paid")

    def test_card_server_access_and_rehearsal(self):
        self.assertEqual(self.client.get("/api/cards/current").status_code, 404)
        self.assertEqual(self.client.post("/api/share").status_code, 403)
        self.assertEqual(self.ask("Which card should I take to the hospital?")["code"], "expired")
        self.assertTrue(self.client.post("/api/gap").json()["gap"])
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.post("/api/share").status_code, 200)
        self.client.post("/api/role/son")
        self.assertEqual(self.client.get("/api/cards/current").status_code, 200)
        self.assertEqual(self.ask("अस्पताल के लिए कौन सा कार्ड है?")["code"], "card")

    def test_instruction_validation_and_revocation(self):
        note = {"text": "Check the last four digits.", "account": "old", "shared": False}
        self.assertEqual(self.client.post("/api/instructions", json=note).status_code, 403)
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.post("/api/instructions", json=note).status_code, 200)
        self.client.post("/api/role/son")
        self.assertEqual(self.ask("Old flat electricity bill")["code"], "unshared")
        self.assertNotIn("old", self.client.get("/api/household").json()["notes"])

    def test_sessions_are_isolated(self):
        other = TestClient(app)
        self.client.post("/api/scenario/paid")
        self.assertEqual(other.get("/api/household").json()["scenario"], "mismatch")
        other.post("/api/reset")
        self.assertEqual(self.client.get("/api/household").json()["scenario"], "paid")

    def test_invalid_speech_payloads(self):
        self.assertEqual(self.client.post("/api/transcribe", content=b"not a wave file").status_code, 422)
        self.assertEqual(self.client.post("/api/transcribe", content=b"x" * 650001).status_code, 413)
        self.assertEqual(self.client.post("/api/speak", json={"text": "hello", "language": "x"}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
