"""Request burst protection and shared limits for demo walkthroughs."""
from collections import deque
from dataclasses import dataclass
import logging
from math import ceil
import os
import re
from time import monotonic, time
from uuid import uuid4

from starlette.concurrency import run_in_threadpool
from starlette.datastructures import MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

COOKIE = "ghar_session"
SESSION_PATTERN = re.compile(r"[0-9a-f]{32}")
LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True)
class WalkthroughLimits:
    per_hour: int = 500
    per_day: int = 1000
    duration: int = 30 * 60
    api_per_minute: int = 45
    api_per_walkthrough: int = 120
    voice_per_walkthrough: int = 24

    @classmethod
    def from_environment(cls):
        per_hour = int(os.getenv("GHAR_WALKTHROUGHS_PER_HOUR", cls.per_hour))
        per_day = int(os.getenv("GHAR_WALKTHROUGHS_PER_DAY", cls.per_day))
        if min(per_hour, per_day) < 1:
            raise ValueError("Walkthrough limits must be positive.")
        return cls(per_hour=per_hour, per_day=per_day)


class RateLimited(Exception):
    def __init__(self, message, retry_after):
        super().__init__(message)
        self.retry_after = max(1, ceil(retry_after))


def active(usage, now):
    return usage is not None and usage["until"] > now


def reserve_walkthrough(usage, starts, now, voice, limits):
    """Return updated usage and optional global history, or deny without changing either."""
    if not active(usage, now):
        starts = sorted(start for start in starts if start > now - 86400)
        recent = [start for start in starts if start > now - 3600]
        waits = []
        if len(recent) >= limits.per_hour:
            waits.append(recent[-limits.per_hour] + 3600 - now)
        if len(starts) >= limits.per_day:
            waits.append(starts[-limits.per_day] + 86400 - now)
        if waits:
            raise RateLimited("The demo has reached its limit for new walkthroughs.", max(waits))
        starts.append(now)
        usage = {"until": now + limits.duration, "requests": 0, "voice": 0, "recent": []}

    if usage["requests"] >= limits.api_per_walkthrough:
        raise RateLimited("This walkthrough has reached its request limit.", usage["until"] - now)
    if voice and usage["voice"] >= limits.voice_per_walkthrough:
        raise RateLimited("This walkthrough has reached its voice limit. You can still type a question.",
                          usage["until"] - now)
    recent_requests = sorted(stamp for stamp in usage["recent"] if stamp > now - 60)
    if len(recent_requests) >= limits.api_per_minute:
        raise RateLimited("Too many requests from this walkthrough. Please slow down.",
                          recent_requests[-limits.api_per_minute] + 60 - now)

    return {
        "until": usage["until"],
        "requests": usage["requests"] + 1,
        "voice": usage["voice"] + int(voice),
        "recent": [*recent_requests, now],
    }, starts


class RequestWindow:
    """A cheap per-instance guard, including the app shell, assets and unknown paths."""

    def __init__(self, maximum, seconds=60):
        self.maximum = maximum
        self.seconds = seconds
        self.accepted = deque()

    def take(self):
        # Called synchronously on the ASGI worker's event loop, before its first await.
        now = monotonic()
        while self.accepted and self.accepted[0] <= now - self.seconds:
            self.accepted.popleft()
        if len(self.accepted) >= self.maximum:
            raise RateLimited("This demo is receiving too many requests.",
                              self.accepted[0] + self.seconds - now)
        self.accepted.append(now)


def limited(error):
    return JSONResponse({"detail": str(error)}, status_code=429, headers={
        "Retry-After": str(error.retry_after),
        "Cache-Control": "no-store",
    })


class TrafficLimits:
    def __init__(self, app, reserve, limits, http_per_minute=600, api_per_minute=240):
        self.app = app
        self.reserve = reserve
        self.limits = limits
        self.http = RequestWindow(http_per_minute)
        self.api = RequestWindow(api_per_minute)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        path = scope["path"]
        api = path == "/api" or path.startswith("/api/")
        try:
            self.http.take()
            if api:
                self.api.take()
        except RateLimited as error:
            return await limited(error)(scope, receive, send)

        # Static resources and metadata use the request windows without starting a walkthrough.
        if not api or path.rstrip("/") == "/api/voice":
            return await self.app(scope, receive, send)

        cookie = Request(scope).cookies.get(COOKIE, "")
        new_session = not SESSION_PATTERN.fullmatch(cookie)
        session = uuid4().hex if new_session else cookie
        voice = (path.rstrip("/") in {"/api/transcribe", "/api/speak"}
                 or path.startswith("/api/electricity/replies/")
                 or (scope["method"] == "POST" and path in {"/api/imports/upload", "/api/imports/whatsapp/inbox"}))
        try:
            await run_in_threadpool(self.reserve, session, voice, self.limits, time())
        except RateLimited as error:
            return await limited(error)(scope, receive, send)
        except Exception:
            LOGGER.exception("Walkthrough rate-limit storage unavailable")
            response = JSONResponse({"detail": "The demo is temporarily unavailable. Please try again."},
                                    status_code=503, headers={"Retry-After": "5", "Cache-Control": "no-store"})
            return await response(scope, receive, send)

        scope.setdefault("state", {})["ghar_session"] = session
        if new_session:
            cookie_response = Response()
            cookie_response.set_cookie(COOKIE, session, httponly=True, samesite="strict",
                                       secure=bool(os.getenv("K_SERVICE")), max_age=86400 * 10)
            cookie_header = cookie_response.headers["set-cookie"]

            async def send_with_cookie(message):
                if message["type"] == "http.response.start":
                    MutableHeaders(scope=message).append("set-cookie", cookie_header)
                await send(message)

            return await self.app(scope, receive, send_with_cookie)

        return await self.app(scope, receive, send)
