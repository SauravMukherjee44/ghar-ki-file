from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import tempfile
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.limits import RateLimited, TrafficLimits, WalkthroughLimits
from app.storage import SQLiteStore


class WalkthroughQuotaTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "limits.sqlite"
        self.store = SQLiteStore(self.path)

    def test_new_sessions_count_once_and_share_rolling_limits(self):
        limits = WalkthroughLimits(per_hour=2, per_day=3)
        self.store.reserve("first", False, limits, 100_000)
        self.store.reserve("first", True, limits, 100_005)
        self.store.reserve("second", False, limits, 100_010)
        restarted = SQLiteStore(self.path)
        with self.assertRaises(RateLimited) as hourly:
            restarted.reserve("third", False, limits, 100_020)
        self.assertEqual(hourly.exception.retry_after, 3580)

        restarted.reserve("first", False, limits, 100_021)
        restarted.reserve("third", False, limits, 103_600)
        with self.assertRaises(RateLimited) as daily:
            restarted.reserve("fourth", False, limits, 103_601)
        self.assertEqual(daily.exception.retry_after, 82799)
        restarted.reserve("fourth", False, limits, 186_400)

    def test_concurrent_admissions_do_not_overshoot_shared_limit(self):
        limits = WalkthroughLimits(per_hour=4, per_day=4)
        second_instance = SQLiteStore(self.path)

        def admit(index):
            store = self.store if index % 2 else second_instance
            try:
                store.reserve(str(index), False, limits, 100_000)
                return True
            except RateLimited:
                return False

        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(admit, range(16))), 4)

    def test_voice_and_api_limits_are_independent_within_a_walkthrough(self):
        limits = WalkthroughLimits(api_per_minute=3, api_per_walkthrough=4, voice_per_walkthrough=1)
        self.store.reserve("visitor", True, limits, 100_000)
        with self.assertRaisesRegex(RateLimited, "voice limit"):
            self.store.reserve("visitor", True, limits, 100_001)
        self.store.reserve("visitor", False, limits, 100_001)
        self.store.reserve("visitor", False, limits, 100_002)
        with self.assertRaises(RateLimited) as burst:
            self.store.reserve("visitor", False, limits, 100_003)
        self.assertEqual(burst.exception.retry_after, 57)
        self.store.reserve("visitor", False, limits, 100_060)
        with self.assertRaisesRegex(RateLimited, "request limit"):
            self.store.reserve("visitor", False, limits, 100_061)
        self.store.reserve("visitor", True, limits, 101_800)

    def test_http_guard_includes_static_assets_health_and_unknown_routes(self):
        app = FastAPI()
        app.add_middleware(TrafficLimits, reserve=self.store.reserve, limits=WalkthroughLimits(),
                           http_per_minute=2)
        app.add_api_route("/favicon.svg", lambda: {"static": True})
        app.add_api_route("/health", lambda: {"status": "ok"})
        client = TestClient(app)
        self.assertEqual(client.get("/favicon.svg").status_code, 200)
        self.assertEqual(client.get("/health").status_code, 200)
        result = client.get("/unknown")
        self.assertEqual(result.status_code, 429)
        self.assertGreater(int(result.headers["Retry-After"]), 0)
        self.assertEqual(result.headers["Cache-Control"], "no-store")

    def test_middleware_reuses_first_session_and_blocks_voice_before_handler(self):
        app = FastAPI()
        app.add_middleware(TrafficLimits, reserve=self.store.reserve,
                           limits=WalkthroughLimits(per_hour=1, voice_per_walkthrough=1))
        app.add_api_route("/api/household", lambda: {"ready": True})
        spoken = []

        def speak():
            spoken.append(True)
            return {"played": True}

        app.add_api_route("/api/speak", speak, methods=["POST"])
        client = TestClient(app)
        self.assertEqual(client.get("/api/household").status_code, 200)
        self.assertIsNotNone(client.cookies.get("ghar_session"))
        self.assertEqual(client.post("/api/speak").status_code, 200)
        self.assertEqual(client.post("/api/speak").status_code, 429)
        self.assertEqual(spoken, [True])
        self.assertEqual(client.get("/api/household").status_code, 200)
        self.assertEqual(TestClient(app).get("/api/household").status_code, 429)
