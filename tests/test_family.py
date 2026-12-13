import unittest

from fastapi.testclient import TestClient

from test_api import app


class FamilyWorkspaceTests(unittest.TestCase):
    def setUp(self):
        self.owner = TestClient(app)
        self.owner.get("/api/household")

    def invite(self, name):
        created = self.owner.post("/api/family/members", json={"name": name, "relationship": "Sibling"})
        self.assertEqual(created.status_code, 200, created.text)
        identity = created.json()["member"]
        invite = self.owner.post(f"/api/family/members/{identity}/invite")
        self.assertEqual(invite.status_code, 200, invite.text)
        code = invite.json()["code"]
        member = TestClient(app)
        self.assertEqual(member.post("/api/family/join", json={"code": code}).status_code, 200)
        self.assertEqual(TestClient(app).post("/api/family/join", json={"code": code}).status_code, 403)
        return identity, member

    def set_access(self, kind, identity, mode, recipients=()):
        result = self.owner.post(f"/api/family/access/{kind}/{identity}",
                                 json={"mode": mode, "recipients": list(recipients)})
        self.assertEqual(result.status_code, 200, result.text)

    def test_member_invite_directory_and_responsibilities(self):
        self.assertEqual(self.owner.post("/api/family/members", json={"name": "Riya"}).status_code, 403)
        self.owner.post("/api/role/admin")
        identity, member = self.invite("Riya")
        household = member.get("/api/household").json()
        self.assertEqual(household["person"], identity)
        self.assertEqual(household["name"], "Saurav's household")
        self.assertTrue(household["joined"])
        self.assertEqual({item["name"] for item in household["members"]}, {"Saurav", "Meera", "Arjun", "Riya"})
        self.assertFalse({key for item in household["members"] for key in item} & {"credential", "invitation"})
        self.assertEqual(member.post("/api/role/admin").status_code, 403)
        self.assertEqual(member.post("/api/reset").status_code, 403)
        assignment = {"title": "Schedule purifier service", "recipient": identity}
        self.assertEqual(member.post("/api/family/responsibilities", json=assignment).status_code, 403)
        response = self.owner.post("/api/family/responsibilities", json=assignment)
        task = response.json()[0]
        completion = f'/api/family/responsibilities/{task["id"]}/complete'
        self.assertEqual(self.owner.post(completion).status_code, 403)
        self.assertEqual(member.get("/api/family").json()["tasks"], [task])
        self.assertEqual(member.get("/api/overview").json()["open_responsibilities"], 1)
        self.assertTrue(member.post(completion).json()[0]["completed"])
        self.assertTrue(self.owner.get("/api/family").json()["tasks"][0]["completed"])
        replacement = self.owner.post(f"/api/family/members/{identity}/invite").json()["code"]
        next_browser = TestClient(app)
        self.assertEqual(next_browser.post("/api/family/join", json={"code": replacement}).status_code, 200)
        self.assertEqual(member.get("/api/household").status_code, 403)
        self.assertEqual(member.post("/api/family/leave").status_code, 200)
        self.assertFalse(member.get("/api/household").json()["joined"])

    def test_targeted_sharing_is_enforced_by_roster_record_and_voice_endpoints(self):
        self.owner.post("/api/role/admin")
        riya, first = self.invite("Riya")
        dev, second = self.invite("Dev")
        outsider = TestClient(app)
        self.assertNotIn("Riya", [item["name"] for item in outsider.get("/api/household").json()["members"]])
        self.set_access("card", "current", "selected", [riya])
        self.assertEqual(first.get("/api/cards/current").status_code, 200)
        self.assertEqual(second.get("/api/cards/current").status_code, 404)
        self.assertEqual(first.post("/api/household/check", json={"text": "Which insurance card should I take?"}).json()["code"], "card")
        self.set_access("card", "current", "selected", [riya, dev])
        self.assertEqual(second.get("/api/cards/current").status_code, 200)
        self.set_access("card", "current", "private")
        self.assertEqual(first.get("/api/cards/current").status_code, 404)
        self.set_access("utility", "old", "selected", [riya])
        self.assertEqual(first.post("/api/utilities/old/refresh").status_code, 200)
        self.assertEqual(second.post("/api/utilities/old/refresh").status_code, 404)
        pending = {"account": "old", "next_step": "File this statement.", "recipient": riya}
        self.assertEqual(self.owner.post("/api/handovers", json={**pending, "recipient": dev}).status_code, 403)
        self.assertEqual(self.owner.post("/api/handovers", json=pending).status_code, 200)
        self.assertEqual(len(first.get("/api/handovers").json()), 1)
        self.assertEqual(second.get("/api/handovers").json(), [])
        memories = first.post("/api/memories", json={
            "title": "Workshop keys", "body": "In the blue tray.", "category": "Documents", "shared": True,
            "access": {"mode": "selected", "recipients": ["admin"]},
        }).json()
        memory = next(item for item in memories if item["title"] == "Workshop keys")
        self.assertEqual(memory["author_name"], "Riya")
        self.assertIn(memory["id"], {item["id"] for item in self.owner.get("/api/memories").json()})
        self.assertNotIn(memory["id"], {item["id"] for item in second.get("/api/memories").json()})
        self.assertEqual(self.owner.post(f'/api/family/access/memory/{memory["id"]}',
                                        json={"mode": "everyone"}).status_code, 404)
        self.assertEqual(first.post(f'/api/family/access/memory/{memory["id"]}',
                                    json={"mode": "everyone"}).status_code, 200)
        self.assertIn(memory["id"], {item["id"] for item in second.get("/api/memories").json()})
