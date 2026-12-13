"""Opt-in browsing and import of Wispr Notetaker summaries."""
import base64
from functools import lru_cache
import hashlib
import json
import os
import re
from secrets import compare_digest, token_urlsafe
from time import time
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request as UpstreamRequest, build_opener

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from . import family, memory_sources
from .limits import SESSION_PATTERN

RESOURCE = "https://api.wisprflow.ai/connect/mcp"
ISSUER = "https://mcp-auth.wisprflow.com"
CALLBACK = "/integrations/wispr/callback"
CALLBACK_COOKIE = "ghar_wispr_state"
MAX_RESPONSE = 512_000
MAX_LINKED_PROFILES = 4
RECENT_LIMIT = 6


class ProviderError(Exception):
    def __init__(self, status: int = 502):
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = build_opener(NoRedirect())


def exchange(url, payload, headers, response_id=None):
    request = UpstreamRequest(url, data=payload, headers=headers, method="POST")
    try:
        with opener.open(request, timeout=10) as response:
            if response.status in (202, 204):
                return {}, response.headers
            if response.headers.get_content_type() == "text/event-stream":
                return read_event_stream(response, response_id), response.headers
            body = response.read(MAX_RESPONSE + 1)
            if len(body) > MAX_RESPONSE:
                raise ProviderError()
            document = json.loads(body)
            if not isinstance(document, dict):
                raise ProviderError()
            return document, response.headers
    except HTTPError as error:
        error.close()
        raise ProviderError(error.code) from None
    except (URLError, ValueError, OSError):
        raise ProviderError() from None


def read_event_stream(response, response_id):
    remaining = MAX_RESPONSE
    data = []
    while remaining:
        raw = response.readline(remaining + 1)
        remaining -= len(raw)
        if not raw or remaining < 0:
            break
        line = raw.rstrip(b"\r\n")
        if line.startswith(b"data:"):
            data.append(line[5:].lstrip())
        elif not line and data:
            message = json.loads(b"\n".join(data))
            if isinstance(message, dict) and message.get("id") == response_id:
                return message
            data.clear()
    raise ProviderError()


@lru_cache(maxsize=4)
def register(redirect_uri):
    body = {
        "client_name": "Ghar Ki File",
        "redirect_uris": [redirect_uri],
        "grant_types": ["authorization_code", "refresh_token"],
        "response_types": ["code"],
        "token_endpoint_auth_method": "none",
    }
    response, _ = exchange(ISSUER + "/oauth2/register", json.dumps(body).encode(), {"Content-Type": "application/json"})
    client = response.get("client_id")
    if not isinstance(client, str) or not client:
        raise ProviderError()
    return client


class WisprMCP:
    def __init__(self, token):
        self.headers = {
            "Authorization": "Bearer " + token,
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        }
        self.sequence = 0
        result = self.request("initialize", {
            "protocolVersion": "2025-11-25",
            "capabilities": {},
            "clientInfo": {"name": "Ghar Ki File", "version": "1.0.0"},
        })
        version = result.get("protocolVersion")
        if version not in {"2025-11-25", "2025-06-18", "2025-03-26"}:
            raise ProviderError()
        self.headers["MCP-Protocol-Version"] = version
        self.request("notifications/initialized", {}, notify=True)

    def request(self, method, params, notify=False):
        body = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notify:
            self.sequence += 1
            body["id"] = self.sequence
        document, headers = exchange(RESOURCE, json.dumps(body).encode(), self.headers, body.get("id"))
        if session := headers.get("Mcp-Session-Id"):
            self.headers["Mcp-Session-Id"] = session
        if notify:
            return {}
        result = document.get("result")
        if document.get("id") != self.sequence or not isinstance(result, dict):
            raise ProviderError()
        return result

    def resolve(self, link):
        cursor = None
        for _ in range(4):
            page = self.request("tools/list", {"cursor": cursor} if cursor else {})
            for tool in page.get("tools", []):
                if tool.get("name") == "resolve_share_link":
                    schema = tool.get("inputSchema", {})
                    properties = schema.get("properties", {})
                    field = next((key for key in properties if key.replace("_", "").lower() in {
                        "sharelink", "shareurl", "sharedlink", "sharedurl", "link", "url", "notelink", "meetingurl",
                    }), None)
                    if not field or set(schema.get("required", [])) - {field}:
                        raise ProviderError()
                    return self.call("resolve_share_link", {field: link})
            cursor = page.get("nextCursor")
            if not cursor:
                break
        raise ProviderError()

    def call(self, name, arguments):
        return self.request("tools/call", {"name": name, "arguments": arguments})


def tool_payloads(result):
    if value := result.get("structuredContent"):
        yield value
    for item in result.get("content", []):
        if not isinstance(item, dict) or item.get("type") != "text":
            continue
        plain = item.get("text")
        if isinstance(plain, str):
            try:
                yield json.loads(plain)
            except ValueError:
                yield plain


def recent_notes(result):
    if result.get("isError"):
        raise HTTPException(422, "Wispr could not list recent notes. Check that Notetaker MCP access is enabled in Flow.")
    for value in tool_payloads(result):
        if isinstance(value, dict):
            value = value.get("meetings", value.get("results"))
        if isinstance(value, list):
            break
    else:
        raise ProviderError()

    notes = []
    references = {}
    for meeting in value[:RECENT_LIMIT]:
        if not isinstance(meeting, dict):
            continue
        if meeting.get("is_mine") is False:
            try:
                reference = ("link", canonical_link(meeting.get("share_link", "")))
            except HTTPException:
                continue
        else:
            meeting_id = meeting.get("meeting_id") or meeting.get("id")
            if not isinstance(meeting_id, str) or not meeting_id or len(meeting_id) > 256:
                continue
            reference = ("meeting", meeting_id)
        entry_id = token_urlsafe(16)
        title = meeting.get("title")
        date = next((meeting[key] for key in ("start_time", "started_at", "start_at", "start", "created_at")
                     if isinstance(meeting.get(key), str) and meeting[key]), None)
        notes.append({"id": entry_id, "title": title.strip()[:150] if isinstance(title, str) and title.strip()
                      else "Untitled Notetaker note", "date": date[:40] if date else None})
        references[entry_id] = reference
    return notes, references


def summary_fields(value):
    """Read named summary fields without treating a transcript or scratchpad as a summary."""
    if not isinstance(value, dict):
        return "", ""
    title = next((value[key] for key in ("title", "meetingTitle", "meeting_title", "name")
                  if isinstance(value.get(key), str) and value[key].strip()), "")
    for key in ("summary", "summaryMarkdown", "summary_markdown", "summaryText", "summary_text",
                "meeting_summary", "meetingSummary"):
        summary = value.get(key)
        if isinstance(summary, dict):
            summary = summary.get("markdown") or summary.get("text")
        if isinstance(summary, str) and summary.strip():
            return title, summary
    for key in ("note", "meeting", "data", "result", "sharedNote", "shared_note"):
        nested_title, summary = summary_fields(value.get(key))
        if summary:
            return nested_title or title, summary
    return title, ""


def summary_draft(result):
    if result.get("isError"):
        raise HTTPException(422, "Wispr could not open this note. Check the link and that your account can view it.")
    for value in tool_payloads(result):
        title, summary = summary_fields(value)
        if isinstance(value, str):
            section = re.search(r"^#{1,6}\s+(?:Meeting )?Summary\s*$\n(.*?)(?=^#{1,6}\s|\Z)", value,
                                re.IGNORECASE | re.MULTILINE | re.DOTALL)
            heading = re.search(r"^#\s+(.+)$", value, re.MULTILINE)
            if section:
                title = heading.group(1) if heading and heading.start() < section.start() else ""
                summary = section.group(1)
        if summary := summary.strip():
            return {"title": title.strip()[:90] or "Wispr Notetaker summary", "body": summary[:2000],
                    "truncated": len(summary) > 2000}
    raise HTTPException(422, "This note has no accessible summary. Try another completed Notetaker note.")


class ImportOptions(BaseModel):
    evidence: bool = False
    use_gemini: bool = False
    language: Literal["original", "en", "hi", "bn", "ta"] = "original"


class NoteLink(ImportOptions):
    link: str = Field(min_length=1, max_length=700)


class NoteSelection(ImportOptions):
    id: str = Field(pattern=r"^[A-Za-z0-9_-]{22}$")


class ConnectionOptions(BaseModel):
    destination: Literal["memory", "settings"] = "memory"


def canonical_link(raw):
    try:
        parsed = urlsplit(raw.strip()) if isinstance(raw, str) else None
    except ValueError:
        parsed = None
    if (not parsed or parsed.scheme != "https" or parsed.netloc != "notes.wisprflow.ai"
            or not re.fullmatch(r"/shared/[A-Za-z0-9_-]{1,200}/?", parsed.path)):
        raise HTTPException(422, "Paste a Notetaker link from notes.wisprflow.ai.")
    return "https://notes.wisprflow.ai" + parsed.path


def connection_origin(request):
    if os.getenv("K_SERVICE"):
        origin = os.getenv("GHAR_WISPR_ORIGIN", "")
        if not re.fullmatch(r"https://[a-z0-9-]+\.[a-z0-9.-]+", origin):
            return ""
        return origin if request.headers.get("host") == urlsplit(origin).netloc else ""
    browser_origin = str(request.base_url).rstrip("/")
    origin = os.getenv("GHAR_WISPR_ORIGIN", browser_origin)
    if os.getenv("GHAR_STORAGE") == "firestore" or not re.fullmatch(
        r"http://(?:127\.0\.0\.1|localhost)(?::\d{1,5})?", origin
    ):
        return ""
    if not request.client or request.client.host not in {"127.0.0.1", "::1"}:
        return ""
    return origin if browser_origin == origin else ""


def create_router(store):
    router = APIRouter()

    def session_data(browser, operation):
        def update(data):
            now = time()
            for key, grant in list(data.get("connections", {}).items()):
                if grant["expires"] <= now:
                    del data["connections"][key]
            if data.get("pending") and data["pending"]["expires"] <= now:
                del data["pending"]
            return operation(data)
        return store.apply_wispr(browser, update)

    def identity(request):
        browser = request.state.ghar_session
        credential = request.cookies.get(family.COOKIE, "")
        try:
            person = family.apply(store, browser, credential, lambda state: state["person"])
        except PermissionError as error:
            raise HTTPException(403, str(error)) from error
        return browser, family.digest(person + ":" + credential), person

    def protect(request, response):
        response.headers["Cache-Control"] = "no-store"
        origin = connection_origin(request)
        if not origin:
            raise HTTPException(404, "Direct Wispr sign-in is unavailable on this site.")
        if request.method == "POST" and request.headers.get("Origin") != origin:
            raise HTTPException(403, "Open Ghar Ki File before connecting.")
        return origin

    def active_connection(request, response):
        protect(request, response)
        key = identity(request)
        grant = session_data(key[0], lambda data: data.get("connections", {}).get(key[1]))
        if not grant:
            raise HTTPException(401, "Connect Wispr Flow to read a note.")
        return key, grant

    def current_grant(data, key, grant):
        active = data.get("connections", {}).get(key[1])
        return active if active and active["flow"] == grant["flow"] else None

    def provider_call(key, grant, operation):
        try:
            return operation(WisprMCP(grant["token"]))
        except ProviderError as error:
            if error.status == 401:
                def clear_expired(data):
                    if current_grant(data, key, grant):
                        del data["connections"][key[1]]

                session_data(key[0], clear_expired)
                raise HTTPException(401, "The Wispr connection expired. Connect again.") from None
            raise HTTPException(502, "Wispr Notetaker could not load. Try again shortly.") from None

    def verify_active(request, key, grant, notes=None):
        if identity(request) != key:
            raise HTTPException(409, "The active profile changed. Retry in the current profile.")

        def verify(data):
            active = current_grant(data, key, grant)
            if notes is not None and active:
                # Firestore can store arrays as map values, so references must be lists.
                active["notes"] = {note_id: list(reference) for note_id, reference in notes.items()}
            return bool(active)

        if not session_data(key[0], verify):
            raise HTTPException(409, "The Wispr connection changed. Connect again.")

    @router.get("/api/wispr/status")
    def status(request: Request, response: Response):
        response.headers["Cache-Control"] = "no-store"
        if not connection_origin(request):
            return {"enabled": False, "connected": False}
        browser, profile, _ = identity(request)
        connected = session_data(browser, lambda data: profile in data.get("connections", {}))
        return {"enabled": True, "connected": connected}

    @router.post("/api/wispr/connect")
    def connect(request: Request, response: Response, options: ConnectionOptions | None = None):
        origin = protect(request, response)
        redirect = origin + CALLBACK
        browser, profile, _ = identity(request)
        try:
            client = register(redirect)
        except ProviderError:
            raise HTTPException(502, "Wispr could not start the connection. Try again shortly.") from None
        state = token_urlsafe(32)
        verifier = token_urlsafe(64)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        session_data(browser, lambda data: data.update(pending={
            "state": state, "profile": profile, "client": client, "verifier": verifier, "redirect": redirect,
            "destination": options.destination if options else "memory", "expires": time() + 300,
        }))
        response.set_cookie(CALLBACK_COOKIE, browser + "." + state, httponly=True, samesite="lax",
                            secure=origin.startswith("https:"), max_age=300, path=CALLBACK)
        args = {"client_id": client, "redirect_uri": redirect, "response_type": "code", "state": state,
                "code_challenge": challenge, "code_challenge_method": "S256", "scope": "openid offline_access",
                "resource": RESOURCE}
        return {"authorize": ISSUER + "/oauth2/authorize?" + urlencode(args)}

    @router.get(CALLBACK)
    def callback(request: Request, state: str = "", code: str = "", iss: str = ""):
        origin = connection_origin(request)
        if not origin:
            raise HTTPException(404)
        browser, _, expected = request.cookies.get(CALLBACK_COOKIE, "").partition(".")
        outcome, destination = "unavailable", "memory"

        if (SESSION_PATTERN.fullmatch(browser) and re.fullmatch(r"[A-Za-z0-9_-]{43}", state)
                and compare_digest(expected, state)):
            def claim(data):
                entry = data.get("pending")
                if not entry or entry["state"] != state or entry.get("claimed"):
                    return None
                entry["claimed"] = True
                return entry.copy()

            pending = session_data(browser, claim)
            if pending:
                destination = pending["destination"]
                grant = None
                if code and len(code) <= 4096 and iss == ISSUER:
                    try:
                        credentials, _ = exchange(ISSUER + "/oauth2/token", urlencode({
                            "grant_type": "authorization_code", "client_id": pending["client"],
                            "redirect_uri": pending["redirect"], "code": code,
                            "code_verifier": pending["verifier"], "resource": RESOURCE,
                        }).encode(), {"Content-Type": "application/x-www-form-urlencoded"})
                        token = credentials.get("access_token")
                        lifetime = min(900, int(credentials.get("expires_in", 900)))
                        if not isinstance(token, str) or not token or len(token) > 16000 or lifetime <= 0:
                            raise ProviderError()
                        grant = {"expires": time() + lifetime, "token": token, "flow": state}
                    except (ProviderError, TypeError, ValueError):
                        pass

                def complete(data):
                    if data.get("pending", {}).get("state") != state:
                        return False
                    del data["pending"]
                    if grant is None:
                        return False
                    connections = data.setdefault("connections", {})
                    if pending["profile"] not in connections and len(connections) >= MAX_LINKED_PROFILES:
                        del connections[min(connections, key=lambda key: connections[key]["expires"])]
                    connections[pending["profile"]] = grant
                    return True

                if session_data(browser, complete):
                    outcome = "connected"
        route = "#settings" if destination == "settings" else "#memories/new"
        response = RedirectResponse("/?wispr=" + outcome + route, status_code=303, headers={
            "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        })
        response.delete_cookie(CALLBACK_COOKIE, path=CALLBACK, secure=origin.startswith("https:"), httponly=True, samesite="lax")
        return response

    @router.post("/api/wispr/recent")
    def recent(request: Request, response: Response):
        key, grant = active_connection(request, response)
        result = provider_call(key, grant, lambda mcp: mcp.call("search_meetings", {"limit": RECENT_LIMIT}))
        try:
            notes, references = recent_notes(result)
        except ProviderError:
            raise HTTPException(502, "Wispr returned an unreadable notes list. Refresh or paste a note link.") from None
        verify_active(request, key, grant, references)
        return {"notes": notes}

    @router.post("/api/wispr/import")
    def import_note(item: NoteLink | NoteSelection, request: Request, response: Response):
        key, grant = active_connection(request, response)
        if isinstance(item, NoteLink):
            kind, source = "link", canonical_link(item.link)
        else:
            reference = grant.get("notes", {}).get(item.id)
            if not reference:
                raise HTTPException(404, "This note left the recent list. Refresh and choose it again.")
            kind, source = reference
        result = provider_call(key, grant, lambda mcp: mcp.resolve(source) if kind == "link"
                               else mcp.call("get_meeting", {"meeting_id": source}))
        draft = summary_draft(result)
        if item.evidence:
            prepared = memory_sources.prepare("wispr", draft["title"], memory_sources.lines(draft["body"], "Summary line"),
                                              item.language, item.use_gemini)
            verify_active(request, key, grant)

            def save(state):
                if state["person"] != key[2]:
                    raise HTTPException(409, "The active profile changed. Retry in the current profile.")
                return memory_sources.remember(state, prepared)

            try:
                draft["source"] = family.apply(store, key[0], request.cookies.get(family.COOKIE, ""), save)
            except PermissionError as error:
                raise HTTPException(403, str(error)) from error
        else:
            verify_active(request, key, grant)
        return draft

    @router.post("/api/wispr/disconnect")
    def disconnect(request: Request, response: Response):
        protect(request, response)
        browser, profile, _ = identity(request)

        def remove(data):
            data.get("connections", {}).pop(profile, None)
            if data.get("pending", {}).get("profile") == profile:
                del data["pending"]

        session_data(browser, remove)
        return {"connected": False}

    def clear(browser):
        session_data(browser, dict.clear)

    return router, clear
