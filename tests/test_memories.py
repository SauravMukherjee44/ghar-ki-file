from unittest import TestCase

from fastapi.testclient import TestClient

from test_api import app


class HouseholdMemoriesTests(TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.client.get("/api/household")
        self.sample = {
            "title": "Neighbour’s spare key",
            "body": "Ask Priya next door for the spare shed key.",
            "shared": False,
            "category": "Home care",
        }

    def test_create_edit_and_publish_a_private_memory(self):
        created = self.client.post("/api/memories", json=self.sample)
        self.assertEqual(created.status_code, 200)
        entry_id = created.json()[0]["id"]
        self.client.post("/api/role/mother")
        visible = self.client.get("/api/memories").json()
        self.assertNotIn(entry_id, {item["id"] for item in visible})
        self.assertEqual(self.client.post("/api/memories/" + entry_id, json=self.sample).status_code, 404)
        self.client.post("/api/role/son")
        new_value = {**self.sample, "body": "Ring Priya before going over.", "shared": True}
        saved = self.client.post("/api/memories/" + entry_id, json=new_value)
        self.assertEqual(saved.json()[0]["body"], new_value["body"])
        self.client.post("/api/role/mother")
        self.assertIn(entry_id, {item["id"] for item in self.client.get("/api/memories").json()})
        self.assertEqual(self.client.post("/api/memories/" + entry_id, json=self.sample).status_code, 403)

    def test_document_and_bill_lookups_route_to_separate_workflows(self):
        document = self.client.post("/api/household/check", json={"text": "Where is the lease?"}).json()
        self.assertEqual(document["code"], "memory")
        self.assertEqual(document["memories"][0]["id"], "emergency-documents")
        self.assertIn("green folder", document["speech"])
        question = self.client.post("/api/household/check", json={"text": "बिजली का बिल भर गया क्या?"}).json()
        self.assertEqual(question["code"], "clarify")
        followup = self.client.post("/api/household/check", json={"text": "पुराना वाला।"}).json()
        self.assertEqual(followup["account"], "old")
        changed = self.client.post("/api/household/check", json={"text": "The new flat."}).json()
        self.assertEqual(changed["account"], "new")
        self.assertEqual(changed["code"], "paid")
        mixed = self.client.post("/api/household/check", json={
            "text": "पुराने फ्लैग का इलेक्ट्रिसिटी बिल पर है क्या?",
        }).json()
        self.assertEqual(mixed["account"], "old")
        self.assertEqual(mixed["code"], "unconfirmed")
        receipt = self.client.post("/api/household/check", json={"text": "Where are the electricity receipts?"}).json()
        self.assertEqual(receipt["memories"][0]["id"], "flat-receipts")

    def test_sample_topics_work_in_english_hindi_and_hinglish(self):
        examples = {
            "Papa ka insurance kaha hai?": "dad-policy",
            "पापा का बीमा कहाँ है?": "dad-policy",
            "Which healthcare providers should I speak to?": "care-contacts",
            "I need to take Dad to a doctor": "care-contacts",
            "मुझे कौन से हेल्थ केयर प्रोवाइडर से बात करनी चाहिए?": "care-contacts",
            "Mere ghar ke papers kahan hain?": "emergency-documents",
            "मेरे घर के पेपर कहाँ हैं?": "emergency-documents",
            "Where is the broadband bill?": "internet-bill",
            "पानी का वाल्व कहाँ है?": "water-shutoff",
            "कचरा कब जाता है?": "waste-day",
            "Which electrician should I call?": "repair-contacts",
        }
        for question, expected in examples.items():
            with self.subTest(question=question):
                answer = self.client.post("/api/household/check", json={"text": question}).json()
                self.assertEqual(answer["code"], "memory")
                self.assertEqual(answer["memories"][0]["id"], expected)
                self.assertNotIn("cards", answer)

    def test_new_samples_backfill_without_overwriting_existing_edits(self):
        from app import domain, memories

        state = domain.new_household()
        old_item = {**memories.SEED_RECORDS["emergency-documents"], "body": "The new shelf.",
                    "updated_at": "2026-11-30T10:00:00+00:00"}
        state["memories"] = {"emergency-documents": old_item}
        answer = memories.ask(state, "Where is the lease?")
        self.assertIn("care-contacts", state["memories"])
        self.assertEqual(answer["lines"], ["The new shelf."])
        self.assertNotIn("The new shelf.", answer["speech"])

    def test_current_card_stays_private_until_meera_shares_it(self):
        question = {"text": "अस्पताल के लिए कौन सा कार्ड ले जाना है?"}
        expired = self.client.post("/api/household/check", json=question).json()
        self.assertEqual(expired["code"], "expired")
        self.assertEqual([card["id"] for card in expired["cards"]], ["expired"])
        self.assertTrue(expired["cards"][0]["expired"])
        self.assertNotIn("DEMO-203", str(expired))
        whisper_result = self.client.post("/api/household/check", json={
            "text": "अस्पताल के लिए कुँन सा भीमा कार्द लेजांग",
        }).json()
        self.assertEqual(whisper_result["code"], "expired")
        self.assertEqual(self.client.get("/api/cards/current").status_code, 404)
        self.assertEqual(self.client.post("/api/share").status_code, 403)
        self.assertTrue(self.client.post("/api/gap").json()["gap"])
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/cards/current").status_code, 200)
        shared = self.client.post("/api/share").json()
        self.assertTrue(shared["insurance_shared"])
        self.assertFalse(shared["gap"])
        self.client.post("/api/role/son")
        answer = self.client.post("/api/household/check", json=question).json()
        self.assertEqual(answer["code"], "card")
        self.assertEqual([card["id"] for card in answer["cards"]], ["current"])
        self.assertFalse(answer["cards"][0]["expired"])
        self.assertTrue(self.client.get("/api/household").json()["insurance_rechecked"])
        other = TestClient(app)
        other.get("/api/household")
        self.assertEqual(other.get("/api/cards/current").status_code, 404)

    def test_simulation_is_isolated_and_preferences_are_per_profile(self):
        simulation = self.client.get("/api/workflows/preview/outage")
        self.assertEqual(simulation.json()["code"], "outage")
        self.assertEqual(self.client.get("/api/household").json()["scenario"], "mismatch")
        updated = self.client.post("/api/preferences", json={"language": "hi", "auto_play": False})
        self.assertEqual(updated.json()["language"], "hi")
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/preferences").json()["language"], "auto")
        self.client.post("/api/role/son")
        self.assertEqual(self.client.get("/api/preferences").json()["auto_play"], False)

    def test_live_language_is_per_profile_and_survives_a_legacy_preferences_update(self):
        saved = self.client.post("/api/preferences", json={"language": "auto", "auto_play": True, "live_language": "kn"})
        self.assertEqual(saved.json()["live_language"], "kn")
        legacy = self.client.post("/api/preferences", json={"language": "en", "auto_play": False})
        self.assertEqual(legacy.json()["live_language"], "kn")
        self.client.post("/api/role/mother")
        self.assertEqual(self.client.get("/api/preferences").json()["live_language"], "auto")
        unsupported = self.client.post("/api/preferences", json={"language": "auto", "auto_play": True, "live_language": "invalid"})
        self.assertEqual(unsupported.status_code, 422)
