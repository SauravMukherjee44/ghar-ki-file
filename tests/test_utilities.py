from unittest import TestCase

from fastapi.testclient import TestClient

from test_api import app


class UtilityWorkspaceTests(TestCase):
    def setUp(self):
        self.client = TestClient(app.build_middleware_stack())
        self.client.get("/api/household")

    def test_link_and_refresh_a_sample_in_the_current_household(self):
        self.assertEqual(self.client.post("/api/utilities/lpg/refresh").status_code, 404)
        linked = self.client.post("/api/utilities/lpg/link").json()
        self.assertIn("lpg", [account["id"] for account in linked["accounts"]])
        self.assertNotIn("lpg", [account["id"] for account in linked["available"]])
        result = self.client.post("/api/utilities/lpg/refresh").json()
        self.assertEqual(result["code"], "due")
        self.assertEqual(result["records"][0]["amount"], 803)
        self.assertIn("demo provider", result["records"][0]["source"])
        self.client.post("/api/scenario/outage")
        offline = self.client.post("/api/utilities/lpg/refresh").json()
        self.assertEqual(offline["code"], "outage")
        self.assertEqual(offline["checked_at"], result["checked_at"])
        self.assertNotIn("records", offline)
        self.assertEqual(TestClient(app).post("/api/utilities/lpg/refresh").status_code, 404)

    def test_provider_verification_requires_explicit_confirmation(self):
        providers = self.client.get("/api/utilities/providers").json()
        self.assertEqual({item["kind"] for item in providers},
                         {"Electricity", "LPG", "Broadband", "Health insurance", "Bank card"})
        payload = {"kind": "Electricity", "provider": "prakash-power",
                   "reference": "DEMO-ELEC-6721", "property": "New flat"}
        verify = "/api/utilities/connections/verify"
        confirm = "/api/utilities/connections/confirm"
        self.assertEqual(self.client.post(verify, json={**payload, "kind": "LPG"}).status_code, 422)
        self.assertEqual(self.client.post(verify, json={**payload, "reference": "DEMO-WRONG"}).status_code, 422)
        self.assertEqual(self.client.post(verify, json={**payload, "property": ""}).status_code, 422)
        review = self.client.post(verify, json=payload).json()
        self.assertEqual(review["statement"]["amount"], 1460)
        self.assertNotIn(payload["reference"], str(review))
        self.assertEqual(self.client.post("/api/utilities/prakash-power/refresh").status_code, 404)
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.post(confirm, json={"id": review["id"]}).status_code, 409)
        self.client.post("/api/role/son")
        self.client.post("/api/scenario/outage")
        self.assertEqual(self.client.post(confirm, json={"id": review["id"]}).status_code, 503)
        self.client.post("/api/scenario/mismatch")
        linked = self.client.post(confirm, json={"id": review["id"]}).json()
        self.assertEqual(linked["linked_id"], "prakash-power")
        self.assertEqual(linked, self.client.post(confirm, json={"id": review["id"]}).json())
        self.assertEqual(self.client.post(verify, json=payload).status_code, 409)
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.post("/api/utilities/prakash-power/refresh").status_code, 404)
        self.client.post("/api/role/admin")
        self.assertEqual(self.client.post("/api/utilities/prakash-power/refresh").json()["records"][0]["amount"], 1460)

    def test_linked_bank_and_insurance_cards_use_family_permissions(self):
        for kind, key, reference in (("Bank card", "nilaya-bank", "DEMO-BANK-7016"),
                                     ("Health insurance", "janani-health", "DEMO-HEALTH-1042")):
            verify = self.client.post("/api/utilities/connections/verify",
                                      json={"kind": kind, "provider": key, "reference": reference})
            self.assertEqual(verify.status_code, 200)
            response = self.client.post("/api/utilities/connections/confirm", json={"id": verify.json()["id"]})
            self.assertEqual(response.status_code, 200)
            self.assertNotIn(reference, response.text)
        bank = self.client.post("/api/utilities/nilaya-bank/refresh").json()
        self.assertEqual(bank["title"], "Statement due")
        self.assertEqual(bank["records"][0]["amount"], 2350)
        self.assertEqual(self.client.get("/api/cards/janani-health").json()["holder"], "Arjun")
        self.assertEqual(self.client.get("/api/cards/current").status_code, 404)
        self.assertEqual(self.client.post("/api/household/check", json={
            "text": "Which insurance card should I take?"
        }).json()["cards"][0]["id"], "janani-health")
        self.assertFalse(self.client.get("/api/household").json()["insurance_rechecked"])
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/cards/janani-health").status_code, 404)
        self.assertEqual(self.client.post("/api/utilities/nilaya-bank/refresh").status_code, 404)
        self.client.post("/api/role/admin")
        response = self.client.post("/api/family/access/card/janani-health",
                                    json={"mode": "selected", "recipients": ["mother"]})
        self.assertEqual(response.status_code, 200)
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/cards/janani-health").status_code, 200)

    def test_electricity_reuses_comparison_and_profile_access(self):
        result = self.client.post("/api/utilities/old/refresh").json()
        self.assertEqual(result["code"], "unconfirmed")
        self.assertEqual([entry["account"][-4:] for entry in result["records"]], ["4271", "8642"])
        self.client.post("/api/role/mother")
        self.client.post("/api/instructions", json={"text": "Keep private", "account": "old", "shared": False})
        self.client.post("/api/role/son")
        self.assertNotIn("old", [account["id"] for account in self.client.get("/api/utilities").json()["accounts"]])
        self.assertEqual(self.client.post("/api/utilities/old/refresh").status_code, 404)

    def test_voice_returns_the_same_linked_statement_and_keeps_archive_lookup(self):
        ask = lambda text: self.client.post("/api/household/check", json={"text": text}).json()
        question = "Broadband का bill कितना due है?"
        self.assertEqual(ask(question)["code"], "utility_unlinked")
        self.client.post("/api/utilities/broadband/link")
        result = ask(question)
        account = next(item for item in self.client.get("/api/overview").json()["accounts"] if item["id"] == "broadband")
        self.assertEqual(result["records"][0]["amount"], 649)
        self.assertEqual(account["statement"]["account"], result["records"][0]["account"])
        self.assertEqual(account["checked_at"], result["checked_at"])
        self.assertEqual(ask("Gas की receipt कहाँ मिलेगी?")["memories"][0]["id"], "cylinder-bills")
        self.assertEqual(ask("ब्रॉडबैंड का बिल कितना बकाया है?")["language"], "hi")
        saved = self.client.get("/api/utilities").json()["accounts"][-1]
        self.client.post("/api/scenario/outage")
        failure = ask(question)
        self.assertEqual(failure["code"], "outage")
        self.assertEqual(failure["checked_at"], saved["checked_at"])
        self.assertEqual(self.client.get("/api/utilities").json()["accounts"][-1], saved)

    def test_handover_requires_a_check_and_recipient_acknowledgement(self):
        payload = {"account": "old", "next_step": "Match the account ending before filing the receipt."}
        self.assertEqual(self.client.post("/api/handovers", json=payload).status_code, 404)
        self.client.post("/api/utilities/old/refresh")
        item = self.client.post("/api/handovers", json=payload).json()[0]
        self.assertEqual(item["account"]["ending"], "•• 4271")
        acknowledge = "/api/handovers/" + item["id"] + "/acknowledge"
        self.assertEqual(self.client.post(acknowledge).status_code, 403)
        self.client.post("/api/role/mother")
        self.assertTrue(self.client.post(acknowledge).json()[0]["acknowledged"])
        self.client.post("/api/instructions", json={"text": "Private", "account": "old", "shared": False})
        self.assertEqual(self.client.post("/api/handovers", json=payload).status_code, 403)
        self.client.post("/api/role/son")
        hidden = self.client.get("/api/handovers").json()[0]
        self.assertIsNone(hidden["account"])
        self.assertEqual(hidden["next_step"], "")
        self.assertEqual(TestClient(app).get("/api/handovers").json(), [])
