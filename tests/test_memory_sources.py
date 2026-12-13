from hashlib import sha256
import hmac
from io import BytesIO
import json
from unittest import TestCase
from unittest.mock import patch
from zipfile import ZipFile

from fastapi.testclient import TestClient

from app import memory_sources
from test_api import app


class MemorySourceTests(TestCase):
    def setUp(self):
        self.client = TestClient(app.build_middleware_stack())
        self.client.get("/api/household")

    def test_import_requires_the_actual_excerpt_and_keeps_proof_private(self):
        draft = self.client.post("/api/imports/text", json={
            "kind": "whatsapp", "title": "RO service", "text": "The visit is booked for 16 December at 11 am.",
        }).json()
        selection = {"draft_id": draft["id"], "excerpt_ids": [draft["excerpts"][0]["id"]]}
        memory = {"title": draft["title"], "body": draft["body"], "category": "Home care", "shared": True,
                  "source_selections": [selection]}
        invalid = {**memory, "source_selections": [{**selection, "excerpt_ids": ["forged"]}]}
        self.assertEqual(self.client.post("/api/memories", json=invalid).status_code, 422)
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.post("/api/memories", json=memory).status_code, 422)
        self.client.post("/api/role/son")
        saved = next(item for item in self.client.post("/api/memories", json=memory).json() if item["title"] == "RO service")
        route = "/api/memories/" + saved["id"]
        self.assertEqual(saved["sources"][0]["excerpts"][0]["locator"], "Message line 1")
        self.client.post("/api/role/mother")
        view = next(item for item in self.client.get("/api/memories").json() if item["id"] == saved["id"])
        self.assertTrue(view["has_proof"])
        self.assertNotIn("sources", view)
        self.client.post("/api/role/son")
        del memory["source_selections"]
        self.client.post(route, json={**memory, "share_proof": True})
        self.client.post("/api/role/mother")
        view = next(item for item in self.client.get("/api/memories").json() if item["id"] == saved["id"])
        self.assertEqual(view["sources"][0]["excerpts"][0]["quote"], "The visit is booked for 16 December at 11 am.")
        self.client.post("/api/role/son")
        self.client.post(route, json={**memory, "remove_proof": True})
        self.client.post("/api/role/mother")
        view = next(item for item in self.client.get("/api/memories").json() if item["id"] == saved["id"])
        self.assertNotIn("has_proof", view)

    def test_document_upload_extracts_a_selectable_pdf_with_page_evidence(self):
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject, DecodedStreamObject, NameObject

        writer = PdfWriter()
        page = writer.add_blank_page(width=210, height=300)
        names = lambda item: NameObject("/" + item)
        page[names("Resources")] = DictionaryObject({
            names("Font"): DictionaryObject({names("F1"): DictionaryObject({
                names("Type"): names("Font"), names("Subtype"): names("Type1"), names("BaseFont"): names("Helvetica"),
            })}),
        })
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 200 Td (Service appointment at 11 am) Tj ET")
        page[names("Contents")] = writer._add_object(stream)
        buffer = BytesIO()
        writer.write(buffer)
        response = self.client.post("/api/imports/upload?kind=document&filename=Service.pdf", content=buffer.getvalue())
        self.assertEqual(response.status_code, 200, response.text)
        proof = response.json()["excerpts"][0]
        self.assertEqual(proof["locator"], "Page 1")
        self.assertIn("Service appointment at 11 am", proof["quote"])
        bad = self.client.post("/api/imports/upload?kind=document&filename=Service.pdf", content=b"Invalid PDF")
        self.assertEqual(bad.status_code, 422)

    def test_whatsapp_zip_keeps_messages_and_multiline_followups(self):
        archive = BytesIO()
        with ZipFile(archive, "w") as files:
            files.writestr("_chat.txt", "[12/12/26, 16:32:48] Meera: The technician is coming.\n"
                           "Bring the warranty card.\n[12/12/26, 16:33:07] Arjun: I have it.")
            files.writestr("audio-01.opus", b"unselected audio")
        response = self.client.post("/api/imports/upload?kind=whatsapp&filename=Household.zip", content=archive.getvalue())
        self.assertEqual(response.status_code, 200, response.text)
        excerpts = response.json()["excerpts"]
        self.assertEqual(len(excerpts), 2)
        self.assertEqual(excerpts[0]["locator"], "Chat export · line 1")
        self.assertIn("Bring the warranty card.", excerpts[0]["quote"])
        self.assertEqual(excerpts[1]["locator"], "Chat export · line 3")

    def test_gemini_draft_only_accepts_claims_linked_to_real_excerpt_ids(self):
        segments = memory_sources.lines("The service is at 11 am.")
        response = {"title": "Service visit", "category": "Home care", "claims": [
            {"text": "सेवा सुबह 11 बजे है।", "evidence_ids": [segments[0]["id"]]},
            {"text": "Made-up claim", "evidence_ids": ["missing"]},
        ]}
        with patch.object(memory_sources, "gemini_enabled", return_value=True), patch.object(memory_sources, "generate", return_value=response):
            draft = memory_sources.prepare("call", "Call transcript", segments, "hi", True)
        self.assertEqual(draft["engine"], "Gemini draft")
        self.assertEqual(draft["source_title"], "Call transcript")
        self.assertEqual(draft["body"], "सेवा सुबह 11 बजे है।")

    @patch.dict("os.environ", {"GHAR_WHATSAPP_APP_SECRET": "sample-app-secret", "GHAR_WHATSAPP_VERIFY_TOKEN": "sample-verify",
                              "GHAR_WHATSAPP_PHONE_ID": "123", "GHAR_WHATSAPP_NUMBER": "919999999999"})
    def test_whatsapp_signed_forwarding_is_private_deduplicated_and_revocable(self):
        webhook = "/webhooks/whatsapp"
        challenge = self.client.get(webhook, params={"hub.mode": "subscribe", "hub.verify_token": "sample-verify",
                                                      "hub.challenge": "314159"})
        self.assertEqual(challenge.text, "314159")
        code = self.client.post("/api/imports/whatsapp/connect").json()["code"]

        def deliver(identity, body, valid=True):
            event = {"object": "whatsapp_business_account", "entry": [{"changes": [{"field": "messages", "value": {
                "metadata": {"phone_number_id": "123"}, "messages": [
                    {"id": identity, "from": "919898989898", "type": "text", "text": {"body": body}}],
            }}]}]}
            payload = json.dumps(event).encode()
            signature = hmac.new(b"sample-app-secret" if valid else b"wrong-secret", payload, sha256).hexdigest()
            return self.client.post(webhook, content=payload, headers={"X-Hub-Signature-256": "sha256=" + signature})

        self.assertEqual(deliver("pair", code, valid=False).status_code, 403)
        self.assertFalse(self.client.get("/api/imports/status").json()["whatsapp"]["connected"])
        self.assertEqual(deliver("pair", code).status_code, 200)
        self.assertTrue(self.client.get("/api/imports/status").json()["whatsapp"]["connected"])
        deliver("forward-1", "The service receipt is in the blue folder.")
        deliver("forward-1", "The service receipt is in the blue folder.")
        inbox = self.client.get("/api/imports/whatsapp/inbox").json()
        self.assertEqual(len(inbox), 1)
        review = self.client.post("/api/imports/whatsapp/inbox", json={"id": inbox[0]["id"]}).json()
        self.assertIn("blue folder", review["body"])
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/imports/whatsapp/inbox").json(), [])
        self.client.post("/api/role/son")
        self.client.post("/api/imports/whatsapp/disconnect")
        deliver("forward-2", "This must not arrive.")
        self.assertEqual(len(self.client.get("/api/imports/whatsapp/inbox").json()), 1)
