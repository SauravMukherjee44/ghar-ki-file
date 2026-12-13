import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import wispr
from app.limits import TrafficLimits, WalkthroughLimits
from app.storage import SQLiteStore

ORIGIN = "http://127.0.0.1:8140"
LINK = "https://notes.wisprflow.ai/shared/example-link"


class WisprImportTests(unittest.TestCase):
    @staticmethod
    def instance(store):
        app = FastAPI()
        router, _ = wispr.create_router(store)
        app.include_router(router)
        app.add_middleware(TrafficLimits, reserve=store.reserve, limits=WalkthroughLimits.from_environment())

        async def loopback(scope, receive, send):
            return await app(dict(scope, client=("127.0.0.1", 49152)), receive, send)

        return loopback

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        store = SQLiteStore(Path(folder.name) / "households.sqlite")
        self.store = store
        self.app = self.instance(store)
        self.client = TestClient(self.app, base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False)
        env = patch.dict("os.environ", {"GHAR_WISPR_ORIGIN": ORIGIN, "GHAR_STORAGE": "sqlite", "K_SERVICE": ""})
        env.start()
        self.addCleanup(env.stop)

    @patch("app.wispr.register", return_value="demo-client")
    @patch("app.wispr.exchange")
    def test_callback_and_summary_import_are_bound_to_the_browser(self, exchange, _register):
        response = self.client.post("/api/wispr/connect", json={})
        self.assertEqual(response.status_code, 200)
        params = parse_qs(urlsplit(response.json()["authorize"]).query)
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertEqual(params["resource"], [wispr.RESOURCE])
        callback = {"state": params["state"][0], "iss": wispr.ISSUER, "code": "demo-code"}
        other = TestClient(self.app, base_url=ORIGIN, headers={"Origin": ORIGIN}, follow_redirects=False)
        self.assertIn("wispr=unavailable", other.get(wispr.CALLBACK, params=callback).headers["location"])
        exchange.assert_not_called()

        def respond_to_provider(url, body, headers, _response_id=None):
            if url == wispr.ISSUER + "/oauth2/token":
                form = parse_qs(body.decode())
                self.assertGreaterEqual(len(form["code_verifier"][0]), 43)
                self.assertEqual(form["code"], ["demo-code"])
                return {"access_token": "test-access-token", "expires_in": 600}, {}
            self.assertEqual(url, wispr.RESOURCE)
            self.assertEqual(headers["Authorization"], "Bearer test-access-token")
            message = json.loads(body)
            if message["method"] == "notifications/initialized":
                return {}, {}
            if message["method"] == "initialize":
                result = {"protocolVersion": "2025-11-25", "capabilities": {"tools": {}}}
            elif message["method"] == "tools/list":
                result = {"tools": [{"name": "resolve_share_link", "inputSchema": {
                    "properties": {"shareUrl": {"type": "string"}}, "required": ["shareUrl"],
                }}]}
            elif message["params"]["name"] == "search_meetings":
                self.assertEqual(message["params"]["arguments"], {"limit": 6})
                result = {"content": [{"type": "text", "text": json.dumps({"meetings": [
                    {"meeting_id": "owner-meeting", "title": "Water filter call", "started_at": "2026-12-01T12:00:00Z",
                     "summary": "Private detail that must not appear in the list"},
                    {"meeting_id": "shared-meeting", "title": "Shared filter call", "is_mine": False, "share_link": LINK},
                ]})}]}
            elif message["params"]["name"] == "get_meeting":
                self.assertEqual(message["params"]["arguments"], {"meeting_id": "owner-meeting"})
                result = {"structuredContent": {"title": "Water filter call", "summary": "Replace the filter in June."}}
            else:
                self.assertEqual(message["params"], {"name": "resolve_share_link", "arguments": {"shareUrl": LINK}})
                result = {"structuredContent": {"note": {"title": "Water filter call", "summary": "Replace the filter in June.",
                                                          "transcript": "Unrelated private transcript"}}}
            return {"id": message["id"], "result": result}, {}

        exchange.side_effect = respond_to_provider
        self.assertIn("wispr=connected", self.client.get(wispr.CALLBACK, params=callback).headers["location"])
        self.assertTrue(self.client.get("/api/wispr/status").json()["connected"])
        self.assertFalse(other.get("/api/wispr/status").json()["connected"])
        self.assertEqual(other.post("/api/wispr/import", json={"link": LINK}).status_code, 401)
        notes = self.client.post("/api/wispr/recent", json={}).json()["notes"]
        self.assertEqual([note["title"] for note in notes], ["Water filter call", "Shared filter call"])
        self.assertEqual(notes[0]["date"], "2026-12-01T12:00:00Z")
        self.assertEqual(set(notes[0]), {"id", "title", "date"})
        self.assertEqual(other.post("/api/wispr/recent", json={}).status_code, 401)
        self.assertEqual(self.client.post("/api/wispr/import", json={"id": "a" * 22}).status_code, 404)
        for item in notes:
            with self.subTest(note=item["title"]):
                selected = self.client.post("/api/wispr/import", json={"id": item["id"]})
                self.assertEqual(selected.json()["body"], "Replace the filter in June.")
        session = self.client.cookies.get("ghar_session")
        self.store.apply(session, lambda state: state.update(person="mother"))
        self.assertEqual(self.client.post("/api/wispr/recent", json={}).status_code, 401)
        self.store.apply(session, lambda state: state.update(person="son"))
        self.assertEqual(self.client.post("/api/wispr/import", json={"link": "https://example.org/"}).status_code, 422)
        self.assertEqual(self.client.post("/api/wispr/import", json={"link": LINK}).json(),
                         {"title": "Water filter call", "body": "Replace the filter in June.", "truncated": False})
        self.assertEqual(self.client.post("/api/wispr/disconnect", json={}).status_code, 200)
        self.assertFalse(self.client.get("/api/wispr/status").json()["connected"])
        self.assertIn("wispr=unavailable", self.client.get(wispr.CALLBACK, params=callback).headers["location"])

    def test_disabled_in_cloud_and_post_requires_same_origin(self):
        self.assertEqual(self.client.post("/api/wispr/connect", json={}, headers={"Origin": "https://example.org"}).status_code, 403)
        with patch.dict("os.environ", {"K_SERVICE": "demo"}):
            self.assertEqual(self.client.get("/api/wispr/status").json(), {"enabled": False, "connected": False})
            self.assertEqual(self.client.post("/api/wispr/connect", json={}).status_code, 404)

    @patch("app.wispr.register", return_value="hosted-client")
    @patch("app.wispr.exchange", return_value=({"access_token": "hosted-token", "expires_in": 600}, {}))
    def test_hosted_callback_uses_shared_storage_when_strict_cookies_are_absent(self, exchange, register):
        origin = "https://example.run.app"
        with patch.dict("os.environ", {"K_SERVICE": "demo", "GHAR_WISPR_ORIGIN": origin}):
            opener = TestClient(self.app, base_url=origin, headers={"Origin": origin}, follow_redirects=False)
            response = opener.post("/api/wispr/connect", json={"destination": "settings"})
            self.assertEqual(response.status_code, 200, response.text)
            register.assert_called_once_with(origin + wispr.CALLBACK)
            state = parse_qs(urlsplit(response.json()["authorize"]).query)["state"][0]
            ticket = response.cookies[wispr.CALLBACK_COOKIE]
            self.assertIn("Secure", response.headers["set-cookie"])

            callback_instance = TestClient(self.instance(self.store), base_url=origin, follow_redirects=False)
            callback_instance.cookies.set(wispr.CALLBACK_COOKIE, ticket)
            request = {"state": state, "code": "demo-code", "iss": wispr.ISSUER}
            self.assertEqual(callback_instance.get(wispr.CALLBACK, params=request).headers["location"],
                             "/?wispr=connected#settings")
            self.assertEqual(opener.get("/api/wispr/status").json(), {"enabled": True, "connected": True})
            self.assertFalse(callback_instance.get("/api/wispr/status").json()["connected"])
            callback_instance.cookies.set(wispr.CALLBACK_COOKIE, ticket)
            self.assertIn("wispr=unavailable", callback_instance.get(wispr.CALLBACK, params=request).headers["location"])
            exchange.assert_called_once()

            alias = TestClient(self.app, base_url="https://some-other.run.app")
            self.assertFalse(alias.get("/api/wispr/status").json()["enabled"])

    def test_loopback_defaults_to_the_preview_origin(self):
        with patch.dict("os.environ", {"GHAR_WISPR_ORIGIN": ORIGIN}):
            os.environ.pop("GHAR_WISPR_ORIGIN")
            self.assertEqual(self.client.get("/api/wispr/status").json(), {"enabled": True, "connected": False})
            other = TestClient(self.app, base_url="http://example.org")
            self.assertEqual(other.get("/api/wispr/status").json(), {"enabled": False, "connected": False})
