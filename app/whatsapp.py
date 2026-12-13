"""Opt-in WhatsApp Business forwarding into a member's private import inbox."""

from datetime import datetime, timezone
from hashlib import sha256
import hmac
import json
import os
import re
from secrets import token_hex
from time import time
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.error import URLError

from fastapi import APIRouter, HTTPException, Request as Incoming
from fastapi.responses import PlainTextResponse
from starlette.concurrency import run_in_threadpool

from . import family, memory_sources

CODE = re.compile(r"^GKF[ \t]+([a-f0-9]{24})(?:\s+([\s\S]+))?$", re.IGNORECASE)
MEDIA = {"audio/mpeg": ("call", ".mp3"), "audio/ogg": ("call", ".ogg"), "audio/mp4": ("call", ".m4a"),
         "audio/aac": ("call", ".aac"), "audio/amr": ("call", ".amr"),
         "image/jpeg": ("document", ".jpg"), "image/png": ("document", ".png"),
         "application/pdf": ("document", ".pdf"), "text/plain": ("document", ".txt"),
         "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ("document", ".docx")}


def enabled():
    return all(os.getenv(key) for key in ("GHAR_WHATSAPP_APP_SECRET", "GHAR_WHATSAPP_VERIFY_TOKEN",
                                         "GHAR_WHATSAPP_PHONE_ID", "GHAR_WHATSAPP_NUMBER"))


def connection(state):
    return state.get("whatsapp_codes", {}).get(state["person"])


def status(state):
    active = connection(state)
    number = re.sub(r"\D", "", os.getenv("GHAR_WHATSAPP_NUMBER", ""))
    return {"enabled": enabled() and bool(number), "connected": bool(active and active["expires"] > time() and active.get("paired")),
            "number": number if enabled() else ""}


def connect(state, code):
    state.setdefault("whatsapp_codes", {})[state["person"]] = {"hash": family.digest(code), "expires": time() + 86400}


def disconnect(state):
    state.get("whatsapp_codes", {}).pop(state["person"], None)


def inbox(state):
    now = time()
    return [{"id": item["id"], "preview": item["text"][:100] or item["media"]["filename"],
             "media": bool(item["media"]), "received_at": item["date"]}
            for item in reversed(list(state.get("whatsapp_inbox", {}).values()))
            if item["owner"] == state["person"] and item["expires"] > now]


def read_item(state, identity):
    item = state.get("whatsapp_inbox", {}).get(identity)
    if not item or item["owner"] != state["person"] or item["expires"] <= time():
        raise HTTPException(404, "This WhatsApp source is unavailable.")
    return item


def accept_event(store, payload):
    if not isinstance(payload, dict) or payload.get("object") != "whatsapp_business_account":
        return
    phone_id = os.environ["GHAR_WHATSAPP_PHONE_ID"]
    for entry in payload.get("entry", [])[:15]:
        for change in entry.get("changes", [])[:20]:
            value = change.get("value", {})
            if change.get("field") != "messages" or value.get("metadata", {}).get("phone_number_id") != phone_id:
                continue
            for message in value.get("messages", [])[:25]:
                accept_message(store, message)


def accept_message(store, message):
    kind = message.get("type")
    content = message.get(kind, {}) if kind in {"text", "audio", "image", "document"} else {}
    sender = message.get("from", "")
    if not isinstance(message.get("id"), str) or not isinstance(sender, str) or not re.fullmatch(r"[0-9]{6,20}", sender):
        return
    sender_key = "whatsapp-sender-" + hmac.new(os.environ["GHAR_WHATSAPP_APP_SECRET"].encode(), sender.encode(), sha256).hexdigest()
    incoming = (content.get("body") or content.get("caption") or "").strip()
    match = CODE.fullmatch(incoming)
    if match:
        key = family.digest(match[1].lower())
        pointer = store.read("whatsapp-" + key)
    else:
        pointer = store.read(sender_key)
        key = pointer["hash"] if pointer else ""
    if not pointer or pointer["expires"] <= time():
        return
    text = ((match[2] or "") if match else incoming).strip()[:8500]
    media = {}
    mime = content.get("mime_type", "").split(";")[0]
    if kind != "text" and mime in MEDIA and re.fullmatch(r"[0-9]{1,30}", str(content.get("id", ""))):
        media = {"id": str(content["id"]), "mime": mime, "filename": str(content.get("filename") or "WhatsApp attachment")[:90]}
    identity = sha256(message["id"].encode()).hexdigest()

    def save(state):
        owner = pointer["person"]
        code = state.get("whatsapp_codes", {}).get(owner, {})
        if owner not in family.members(state) or code.get("hash") != key or code.get("expires", 0) <= time():
            return False
        if match:
            if code.get("sender") and code["sender"] != sender_key:
                return False
            code["sender"] = sender_key
            code["paired"] = True
        if not text and not media:
            return True
        entries = state.setdefault("whatsapp_inbox", {})
        for expired in [item for item, record in entries.items() if record["expires"] <= time()]:
            del entries[expired]
        if identity in entries:
            return True
        while len(entries) >= 16:
            del entries[min(entries, key=lambda item: entries[item]["expires"])]
        entries[identity] = {"id": identity, "owner": owner, "text": text, "media": media,
                             "date": datetime.now(timezone.utc).isoformat(), "expires": time() + 86400}
        return True
    if store.apply(pointer["household"], save) and match:
        store.apply(sender_key, lambda state: state.update(
            household=pointer["household"], person=pointer["person"], expires=pointer["expires"], hash=key))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def download(media):
    token, version = os.getenv("GHAR_WHATSAPP_ACCESS_TOKEN"), os.getenv("GHAR_WHATSAPP_GRAPH_VERSION", "")
    if not token or not re.fullmatch(r"v[0-9]{1,3}\.0", version):
        raise family.ValidationError("The WhatsApp inbox needs media access. Download the file and upload it directly.")
    opener = build_opener(NoRedirect())
    headers = {"Authorization": "Bearer " + token}
    try:
        with opener.open(Request(f'https://graph.facebook.com/{version}/{media["id"]}', headers=headers), timeout=12) as response:
            info = json.loads(response.read(32768))
        parts = urlsplit(info["url"])
        if parts.scheme != "https" or parts.netloc != "lookaside.fbsbx.com" or info.get("id") != media["id"]:
            raise ValueError("Unexpected media response")
        with opener.open(Request(info["url"], headers=headers), timeout=18) as response:
            payload = response.read(memory_sources.MAX_UPLOAD + 1)
    except (URLError, KeyError, OSError, ValueError) as error:
        raise family.ValidationError("WhatsApp could not supply this attachment. Try uploading it directly.") from error
    if len(payload) > memory_sources.MAX_UPLOAD:
        raise family.ValidationError("Choose a WhatsApp attachment under 8 MB.")
    return payload


def webhook(store):
    router = APIRouter()

    @router.get("/webhooks/whatsapp", response_class=PlainTextResponse)
    def verify(request: Incoming):
        if not enabled():
            raise HTTPException(404)
        query = request.query_params
        challenge = query.get("hub.challenge", "")
        if (query.get("hub.mode") != "subscribe" or not challenge.isascii() or not challenge.isdigit()
                or len(challenge) > 32 or not hmac.compare_digest(query.get("hub.verify_token", "").encode(),
                                                                 os.environ["GHAR_WHATSAPP_VERIFY_TOKEN"].encode())):
            raise HTTPException(403)
        return challenge

    @router.post("/webhooks/whatsapp")
    async def event(request: Incoming):
        if not enabled():
            raise HTTPException(404)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > 256 * 1024:
                raise HTTPException(413)
        signature = "sha256=" + hmac.new(os.environ["GHAR_WHATSAPP_APP_SECRET"].encode(), body, sha256).hexdigest()
        if not hmac.compare_digest(signature.encode(), request.headers.get("X-Hub-Signature-256", "").encode()):
            raise HTTPException(403)
        try:
            await run_in_threadpool(accept_event, store, json.loads(body))
        except (TypeError, AttributeError, ValueError) as error:
            raise HTTPException(400, "Unreadable WhatsApp event.") from error
        return {"received": True}

    return router


def new_code(store, household, person):
    code = token_hex(12)
    store.apply("whatsapp-" + family.digest(code), lambda state: state.update(
        household=household, person=person, expires=time() + 86400))
    return code
