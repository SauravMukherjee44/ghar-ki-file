"""HTTP application and keyless speech endpoints."""
from array import array
from copy import deepcopy
import io
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from typing import Literal
import wave

from fastapi import FastAPI, HTTPException, Query, Request, Response, WebSocket
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import assistant, domain, electricity, family, live, memories, memory_sources, providers, speech, utilities, whatsapp, wispr
from .limits import TrafficLimits, WalkthroughLimits
from .storage import create_store

app = FastAPI(title="Ghar Ki File")
store = create_store()
app.add_middleware(TrafficLimits, reserve=store.reserve, limits=WalkthroughLimits.from_environment())
wispr_router, clear_wispr = wispr.create_router(store)
app.include_router(wispr_router)
app.include_router(whatsapp.webhook(store))


class Question(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    followup: bool = False


class AccessInput(BaseModel):
    mode: Literal["private", "selected", "everyone"]
    recipients: list[str] = Field(default_factory=list, max_length=24)


class Instruction(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    account: Literal["old", "new"]
    shared: bool
    access: AccessInput | None = None


class DraftCheck(BaseModel):
    text: str = Field(min_length=1, max_length=600)

    def clean_text(self):
        text = self.text.strip()
        if not text:
            raise HTTPException(422, "Enter a question or instruction first.")
        return text


class DraftSave(Instruction):
    draft_id: str = Field(pattern=r"^[0-9a-f]{32}$")


class MemoryInput(BaseModel):
    title: str = Field(min_length=1, max_length=90)
    body: str = Field(min_length=1, max_length=2000)
    category: Literal["Bills", "Documents", "Health & insurance", "Home care", "Routines", "Contacts"]
    shared: bool
    access: AccessInput | None = None
    source_selections: list["SourceSelection"] = Field(default_factory=list, max_length=3)
    share_proof: bool | None = None
    remove_proof: bool = False


class SourceSelection(BaseModel):
    draft_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    excerpt_ids: list[str] = Field(min_length=1, max_length=4)


class ImportText(BaseModel):
    kind: Literal["whatsapp", "document", "call", "wispr"]
    title: str = Field(default="", max_length=90)
    text: str = Field(default="", max_length=10000)
    sample: bool = False
    use_gemini: bool = False
    language: Literal["original", "en", "hi", "bn", "ta"] = "original"


class InboxSelection(BaseModel):
    id: str = Field(pattern=r"^[a-f0-9]{64}$")
    use_gemini: bool = False
    language: Literal["original", "en", "hi", "bn", "ta"] = "original"


class UtilityHandover(BaseModel):
    account: str = Field(pattern=r"^[a-z0-9-]{1,40}$")
    next_step: str = Field(min_length=1, max_length=320)
    recipient: str | None = None


class ProviderVerification(BaseModel):
    kind: Literal["Electricity", "LPG", "Broadband", "Health insurance", "Bank card"]
    provider: str = Field(max_length=40)
    reference: str = Field(min_length=1, max_length=40)
    property: str = Field(default="", max_length=30)


class ProviderConfirmation(BaseModel):
    id: str = Field(pattern=r"^[0-9a-f]{32}$")


class FamilyMemberInput(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    relationship: str = Field(default="", max_length=60)


class FamilyTaskInput(BaseModel):
    recipient: str
    title: str = Field(min_length=1, max_length=90)
    detail: str = Field(default="", max_length=320)


class InviteInput(BaseModel):
    code: str = Field(min_length=65, max_length=65)


class Preferences(BaseModel):
    language: Literal["auto", "hi", "en"]
    auto_play: bool
    live_language: str = "auto"

    @field_validator("live_language")
    @classmethod
    def supported_live_language(cls, value):
        if value not in assistant.LIVE_LANGUAGES:
            raise ValueError("Choose a supported Live language.")
        return value


class Speech(BaseModel):
    text: str = Field(min_length=1, max_length=700)
    language: Literal["en", "hi"]


def transact(request, response, operation):
    response.headers["Cache-Control"] = "no-store"
    try:
        return family.apply(store, request.state.ghar_session, request.cookies.get(family.COOKIE, ""), operation)
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    except family.ValidationError as error:
        raise HTTPException(422, str(error)) from error


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/household")
def household(request: Request, response: Response):
    return transact(request, response, domain.view)


def family_workspace(state):
    person = state["person"]
    records = [{"kind": "memory", "id": item["id"], "label": item["title"], "access": item["access"]}
               for item in memories.visible(state) if person == item["author"]]
    records += [{"kind": "card", "id": key, "label": item["name"] if key in domain.CARDS else item["issuer"],
                 "owner": domain.asset_owner(state, "card", key), "access": domain.card_access(state, key)}
                for key, item in domain.card_records(state).items() if domain.is_asset_manager(state, "card", key)]
    records += [{"kind": "utility", "id": item["id"], "label": (item["property"] + " · " if item["property"] else "") + item["name"],
                 "owner": domain.asset_owner(state, "utility", item["id"]), "access": domain.utility_access(state, item["id"])}
                for item in utilities.linked_accounts(state) if domain.is_asset_manager(state, "utility", item["id"])]
    return {"records": records, "tasks": family.responsibilities(state)}


@app.get("/api/family")
def get_family(request: Request, response: Response):
    return transact(request, response, family_workspace)


@app.post("/api/family/members")
def add_family_member(item: FamilyMemberInput, request: Request, response: Response):
    def add(state):
        if not item.name.strip():
            raise family.ValidationError("Enter the family member’s name.")
        key = family.add(state, item.name.strip(), item.relationship.strip())
        return {"member": key, "household": domain.view(state)}
    return transact(request, response, add)


@app.post("/api/family/members/{key}/invite")
def invite_family_member(key: str, request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    try:
        if request.cookies.get(family.COOKIE):
            raise PermissionError("Only the household admin can create invitations.")
        return {"code": family.issue_invite(store, request.state.ghar_session, key)}
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.post("/api/family/join")
def join_family(item: InviteInput, response: Response):
    response.headers["Cache-Control"] = "no-store"
    try:
        credential = family.accept(store, item.code)
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error
    response.set_cookie(family.COOKIE, credential, httponly=True, samesite="strict",
                        secure=bool(os.getenv("K_SERVICE")), max_age=86400 * 10)
    return {"joined": True}


@app.post("/api/family/leave")
def leave_family(response: Response):
    response.headers["Cache-Control"] = "no-store"
    response.delete_cookie(family.COOKIE)
    return {"joined": False}


@app.post("/api/family/access/{kind}/{key}")
def set_family_access(kind: Literal["memory", "card", "utility"], key: str, item: AccessInput,
                      request: Request, response: Response):
    def change(state):
        person = state["person"]
        if kind == "memory":
            entry = memories.records(state).get(key)
            if not entry or entry["author"] != person:
                raise LookupError("Only the contributor can change access to this memory.")
            entry["access"] = family.policy(state, person, item.mode, item.recipients)
            entry["shared"] = item.mode != "private"
        else:
            valid = key in domain.card_records(state) if kind == "card" else any(
                account["id"] == key for account in utilities.linked_accounts(state))
            if not valid:
                raise LookupError("That card or account is unavailable.")
            if not domain.is_asset_manager(state, kind, key):
                raise PermissionError("Only the connection owner or household admin can change this access.")
            access = family.policy(state, domain.asset_owner(state, kind, key), item.mode, item.recipients)
            state.setdefault("asset_access", {})[kind + ":" + key] = access
            if kind == "card" and key == "current":
                if domain.shared_with_arjun(state):
                    state["gap"] = False
                else:
                    state["insurance_rechecked"] = False
            if kind == "utility" and key in domain.ACCOUNTS:
                for account in domain.ACCOUNTS:
                    state.get("last_statements", {}).pop(account, None)
        electricity.clear_replies(state)
        return family_workspace(state)
    try:
        return transact(request, response, change)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.post("/api/family/responsibilities")
def assign_responsibility(item: FamilyTaskInput, request: Request, response: Response):
    def assign(state):
        if not item.title.strip():
            raise family.ValidationError("Enter a responsibility first.")
        return family.assign(state, item.recipient, item.title.strip(), item.detail.strip())
    return transact(request, response, assign)


@app.post("/api/family/responsibilities/{identity}/complete")
def complete_responsibility(identity: str, request: Request, response: Response):
    return transact(request, response, lambda state: family.complete(state, identity))


@app.get("/api/utilities")
def household_utilities(request: Request, response: Response):
    return transact(request, response, utilities.view)


@app.get("/api/utilities/providers")
def utility_providers(request: Request, response: Response):
    return transact(request, response, lambda state: [provider.listing() for provider in providers.SAMPLES])


@app.post("/api/utilities/connections/verify")
def verify_utility_connection(item: ProviderVerification, request: Request, response: Response):
    try:
        return transact(request, response, lambda state: utilities.prepare_connection(
            state, item.kind, item.provider, item.reference, item.property))
    except utilities.ProviderUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except utilities.ConnectionConflict as error:
        raise HTTPException(409, str(error)) from error


@app.post("/api/utilities/connections/confirm")
def confirm_utility_connection(item: ProviderConfirmation, request: Request, response: Response):
    try:
        return transact(request, response, lambda state: utilities.confirm_connection(state, item.id))
    except utilities.ProviderUnavailable as error:
        raise HTTPException(503, str(error)) from error
    except utilities.ConnectionConflict as error:
        raise HTTPException(409, str(error)) from error


@app.get("/api/overview")
def household_overview(request: Request, response: Response):
    def overview(state):
        accounts = utilities.linked_accounts(state)
        return {
            "accounts": accounts,
            "open_handovers": sum(not item["acknowledged"] and item["account"] is not None and item["to"] == state["person"]
                                  for item in utilities.handovers(state)),
            "open_responsibilities": sum(not task["completed"] and task["to"] == state["person"]
                                         for task in family.responsibilities(state)),
        }
    return transact(request, response, overview)


@app.post("/api/utilities/{key}/link")
def link_utility(key: str, request: Request, response: Response):
    try:
        return transact(request, response, lambda state: utilities.link(state, key))
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.post("/api/utilities/{key}/refresh")
def refresh_utility(key: str, request: Request, response: Response):
    try:
        return transact(request, response, lambda state: utilities.refresh(state, key))
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/handovers")
def household_handovers(request: Request, response: Response):
    return transact(request, response, utilities.handovers)


@app.post("/api/handovers")
def assign_handover(item: UtilityHandover, request: Request, response: Response):
    next_step = item.next_step.strip()
    if not next_step:
        raise HTTPException(422, "Enter the next step first.")
    try:
        return transact(request, response, lambda state: utilities.assign(state, item.account, next_step, item.recipient))
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.post("/api/handovers/{identity}/acknowledge")
def acknowledge_handover(identity: str, request: Request, response: Response):
    try:
        return transact(request, response, lambda state: utilities.acknowledge(state, identity))
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/cards/{key}")
def evidence(key: str, request: Request, response: Response):
    item = transact(request, response, lambda state: domain.card(state, key))
    if item is None:
        raise HTTPException(404, "Card unavailable")
    return item


@app.post("/api/role/{role}")
def role(role: Literal["mother", "son", "admin"], request: Request, response: Response):
    def change(state):
        if state.get("joined"):
            raise PermissionError("This invitation is for your own family profile.")
        if state["person"] != role:
            electricity.clear_context(state)
        state["person"] = role
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/ask")
def ask(question: Question, request: Request, response: Response):
    return transact(request, response, lambda state: domain.ask(state, question.text, question.followup))


@app.post("/api/instructions")
def instruction(item: Instruction, request: Request, response: Response):
    if not item.text.strip():
        raise HTTPException(422, "Enter an instruction first.")
    def change(state):
        access = family.policy(state, "mother", item.access.mode, item.access.recipients) if item.access else None
        domain.note(state, item.account, item.text, item.shared, access)
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/electricity/check")
def electricity_check(item: DraftCheck, request: Request, response: Response):
    return transact(request, response, lambda state: electricity.check(state, item.clean_text()))


@app.post("/api/household/check")
def household_check(item: DraftCheck, request: Request, response: Response):
    return transact(request, response, lambda state: assistant.ask_text(state, item.clean_text()))


@app.get("/api/memories")
def list_memories(request: Request, response: Response):
    return transact(request, response, memories.visible)


@app.post("/api/memories")
@app.post("/api/memories/{entry_id}")
def save_memory(item: MemoryInput, request: Request, response: Response, entry_id: str | None = None):
    title, body = item.title.strip(), item.body.strip()
    if not title or not body:
        raise HTTPException(422, "Add a title and some details before saving.")
    try:
        def change(state):
            sharing = (family.policy(state, state["person"], item.access.mode, item.access.recipients)
                       if item.access is not None else None)
            sources = memory_sources.attach(state, item.source_selections)
            return memories.save(state, entry_id, title, body, item.category, item.shared, sharing,
                                 sources, item.share_proof, item.remove_proof)
        return transact(request, response, change)
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/imports/status")
def import_status(request: Request, response: Response):
    return transact(request, response, lambda state: {"gemini": memory_sources.gemini_enabled(), "whatsapp": whatsapp.status(state)})


def save_source_draft(request, response, profile, draft):
    def save(state):
        if state["person"] != profile:
            raise HTTPException(409, "Your family profile changed while the source was processing.")
        return memory_sources.remember(state, draft)
    return transact(request, response, save)


@app.post("/api/imports/text")
def import_text(item: ImportText, request: Request, response: Response):
    profile = transact(request, response, lambda state: state["person"])
    title, text = memory_sources.SAMPLES[item.kind] if item.sample else (item.title, item.text)
    excerpts = memory_sources.whatsapp_segments(text) if item.kind == "whatsapp" else memory_sources.lines(text)
    draft = prepare_source(item.kind, title, excerpts, item.language, item.use_gemini, item.sample)
    return save_source_draft(request, response, profile, draft)


def prepare_source(kind, title, excerpts, language, use_gemini, sample=False):
    try:
        return memory_sources.prepare(kind, title, excerpts, language, use_gemini, sample)
    except family.ValidationError as error:
        raise HTTPException(422, str(error)) from error


@app.post("/api/imports/upload")
async def import_upload(request: Request, response: Response, kind: Literal["document", "call", "whatsapp"],
                        filename: str = Query(max_length=120), use_gemini: bool = False,
                        language: Literal["original", "en", "hi", "bn", "ta"] = "original"):
    from starlette.concurrency import run_in_threadpool

    profile = await run_in_threadpool(transact, request, response, lambda state: state["person"])
    content = bytearray()
    async for chunk in request.stream():
        content.extend(chunk)
        if len(content) > memory_sources.MAX_UPLOAD:
            raise HTTPException(413, "Choose a source under 8 MB.")
    name = Path(filename).name
    suffix = Path(name).suffix.lower()
    try:
        if kind == "whatsapp" and suffix in {".txt", ".zip"}:
            excerpts = await run_in_threadpool(memory_sources.whatsapp_export, bytes(content), suffix)
        elif kind in {"call", "whatsapp"} and suffix != ".txt":
            excerpts = await run_in_threadpool(memory_sources.audio_segments, bytes(content), suffix, "auto", use_gemini)
        else:
            excerpts = await run_in_threadpool(memory_sources.document_segments, name, bytes(content))
    except family.ValidationError as error:
        raise HTTPException(422, str(error)) from error
    draft = await run_in_threadpool(prepare_source, kind, name, excerpts, language, use_gemini)
    return await run_in_threadpool(save_source_draft, request, response, profile, draft)


@app.post("/api/imports/whatsapp/connect")
def connect_whatsapp(request: Request, response: Response):
    status = transact(request, response, whatsapp.status)
    if not status["enabled"]:
        raise HTTPException(404, "Live WhatsApp forwarding has not been configured. You can paste a chat or upload an export.")
    profile = transact(request, response, lambda state: state["person"])
    visitor = request.state.ghar_session
    credential = request.cookies.get(family.COOKIE, "")
    household = family.locate(store, credential)[0] if credential else visitor
    code = whatsapp.new_code(store, household, profile)

    def connect(state):
        if state["person"] != profile:
            raise HTTPException(409, "Your family profile changed. Generate the code again.")
        whatsapp.connect(state, code)
        return {**whatsapp.status(state), "code": "GKF " + code}
    return transact(request, response, connect)


@app.post("/api/imports/whatsapp/disconnect")
def disconnect_whatsapp(request: Request, response: Response):
    def disconnect(state):
        whatsapp.disconnect(state)
        return whatsapp.status(state)
    return transact(request, response, disconnect)


@app.get("/api/imports/whatsapp/inbox")
def whatsapp_inbox(request: Request, response: Response):
    return transact(request, response, whatsapp.inbox)


@app.post("/api/imports/whatsapp/inbox")
def import_whatsapp_inbox(item: InboxSelection, request: Request, response: Response):
    profile, source = transact(request, response, lambda state: (state["person"], whatsapp.read_item(state, item.id)))
    try:
        if media := source["media"]:
            content = whatsapp.download(media)
            kind, suffix = whatsapp.MEDIA[media["mime"]]
            excerpts = (memory_sources.audio_segments(content, suffix, "auto", item.use_gemini) if kind == "call"
                        else memory_sources.document_segments("attachment" + suffix, content))
        else:
            excerpts = memory_sources.lines(source["text"], "Message line")
    except family.ValidationError as error:
        raise HTTPException(422, str(error)) from error
    draft = prepare_source("whatsapp", "Forwarded WhatsApp item", excerpts, item.language, item.use_gemini)
    return save_source_draft(request, response, profile, draft)


@app.get("/api/preferences")
def get_preferences(request: Request, response: Response):
    return transact(request, response, memories.preferences)


@app.post("/api/preferences")
def set_preferences(item: Preferences, request: Request, response: Response):
    return transact(request, response, lambda state: memories.save_preferences(state, item.model_dump(exclude_unset=True)))


@app.get("/api/workflows/preview/{scenario}")
def preview_workflow(scenario: Literal["mismatch", "paid", "wrong_month", "outage"],
                     request: Request, response: Response):
    def simulate(state):
        preview = deepcopy(state)
        preview["scenario"] = scenario
        answer = electricity.check(preview, "Was the old flat electricity bill paid?")
        answer.pop("reply_id", None)
        return answer
    return transact(request, response, simulate)


@app.post("/api/electricity/draft")
def electricity_draft(item: DraftCheck, request: Request, response: Response):
    return transact(request, response, lambda state: electricity.start_draft(state, item.clean_text()))


@app.post("/api/electricity/save")
def electricity_save(item: DraftSave, request: Request, response: Response):
    text = item.text.strip()
    if not text:
        raise HTTPException(422, "Enter an instruction first.")
    try:
        def change(state):
            access = family.policy(state, "mother", item.access.mode, item.access.recipients) if item.access else None
            return electricity.save_draft(state, item.draft_id, item.account, text, item.shared, access)
        return transact(request, response, change)
    except ValueError as error:
        raise HTTPException(409, str(error)) from error


@app.get("/api/electricity/replies/{reply_id}")
def electricity_reply(reply_id: str, request: Request, response: Response, local: bool = False):
    item = transact(request, response, lambda state: electricity.get_reply(state, reply_id))
    if item is None:
        raise HTTPException(404, "This reply expired. Ask the file again.")
    if not local and (audio := speech.hosted_audio(item["text"], item["language"])):
        return Response(audio, media_type="audio/mpeg",
                        headers={"Cache-Control": "no-store", "X-Voice-Provider": "google"})
    return Response(speech.local_audio(item["text"], item["language"]), media_type="audio/wav",
                    headers={"Cache-Control": "no-store", "X-Voice-Provider": "local"})


@app.get("/api/voice")
def voice_mode():
    result = {"hosted": speech.hosted_enabled(), "cloud_transcription": speech.cloud_recognition_enabled()}
    if live.enabled():
        result["live"] = True
        result["live_languages"] = [{"code": code, "label": label} for code, label in assistant.LIVE_LANGUAGES.items()]
    return result


@app.websocket("/api/voice/live")
async def live_conversation(socket: WebSocket):
    await live.conversation(socket, store)


@app.post("/api/gap")
def gap(request: Request, response: Response):
    def change(state):
        if state["person"] != "son":
            raise PermissionError("Switch to Arjun to record a handover gap.")
        state["gap"] = not domain.shared_with_arjun(state)
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/share")
def share(request: Request, response: Response):
    def change(state):
        if state["person"] != "mother":
            raise PermissionError("Switch to Meera to share the current card.")
        access = domain.card_access(state, "current")
        if access["mode"] != "everyone":
            state.setdefault("asset_access", {})["card:current"] = family.policy(
                state, "mother", "selected", [*access["recipients"], "son"])
        state["insurance_shared"] = True
        state["gap"] = False
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/scenario/{scenario}")
def scenario(scenario: Literal["mismatch", "paid", "wrong_month", "outage"],
             request: Request, response: Response):
    def change(state):
        if state.get("joined"):
            raise PermissionError("Only the sample household owner can change the demo provider.")
        state["scenario"] = scenario
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/reset")
def reset(request: Request, response: Response):
    def change(state):
        if state.get("joined"):
            raise PermissionError("Only the sample household owner can reset the workspace.")
        state.clear()
        state.update(domain.new_household())
        return domain.view(state)
    household = transact(request, response, change)
    clear_wispr(request.state.ghar_session)
    return household


def transcribe_audio(payload, language="auto", purpose="question"):
    try:
        with wave.open(io.BytesIO(payload), "rb") as audio:
            if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
                raise HTTPException(422, "Expected mono speech audio.")
            if not 3200 <= audio.getnframes() <= 320000:
                raise HTTPException(422, "Record between 0.2 seconds and 20 seconds.")
            samples = array("h", audio.readframes(audio.getnframes()))
            if sys.byteorder == "big":
                samples.byteswap()
            if not samples or max(abs(sample) for sample in samples) < 230:
                raise HTTPException(422, "The recording was too quiet. Try speaking closer to the microphone.")
    except (ValueError, EOFError, wave.Error) as error:
        raise HTTPException(422, "The recording could not be read.") from error

    if transcript := speech.recognize_cloud(payload, language):
        return {"text": transcript[:600], "engine": "google"}

    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "utterance.wav"
        path.write_bytes(payload)
        output = Path(temp) / "transcript"
        try:
            subprocess.run(
                [os.getenv("WHISPER_BIN", "whisper-cli"), "-m", os.getenv("WHISPER_MODEL", "/models/model.bin"),
                 "-f", str(path), "-l", language, "-t", "4", "-nt", "-otxt", "-of", str(output)],
                check=True, timeout=45, capture_output=True,
            )
            transcript = output.with_suffix(".txt").read_text().strip()
        except (OSError, subprocess.SubprocessError) as error:
            if purpose == "memory" and memory_sources.gemini_enabled():
                try:
                    excerpts = memory_sources.cloud_transcript(payload)
                except family.ValidationError as cloud_error:
                    raise HTTPException(503, "Transcription is temporarily unavailable. Retry, type your memory, or use Wispr Flow dictation.") from cloud_error
                if text := " ".join(excerpt["quote"] for excerpt in excerpts).strip():
                    return {"text": text[:2000], "engine": "gemini"}
                raise HTTPException(422, "No words detected. Try speaking again.")
            message = ("This recording could not be transcribed. Retry, type your memory, or use Wispr Flow dictation."
                       if purpose == "memory" else "Speech could not be transcribed. Retry or type the question.")
            raise HTTPException(503, message) from error
        cleaned = re.sub(r"^\s*[\[(][^\])]+[\])]\s*$", "", transcript)
        if not cleaned or not any(character.isalpha() for character in cleaned):
            raise HTTPException(422, "No words detected. Try speaking again.")
        return {"text": cleaned[:600], "engine": "local"}


@app.post("/api/transcribe")
async def transcribe(request: Request, purpose: Literal["question", "memory"] = "question"):
    from starlette.concurrency import run_in_threadpool

    chunks = bytearray()
    async for chunk in request.stream():
        chunks.extend(chunk)
        if len(chunks) > 650000:
            raise HTTPException(413, "Recording exceeds 20 seconds.")
    def language_for(state):
        preference = memories.preferences(state)["language"]
        return electricity.recognition_language(state) if preference == "auto" and purpose == "question" else preference
    language = await run_in_threadpool(transact, request, Response(), language_for)
    return await run_in_threadpool(transcribe_audio, bytes(chunks), language, purpose)


@app.post("/api/speak")
def speak(item: Speech):
    audio = speech.local_audio(item.text, item.language)
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})


mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")
app.mount("/", StaticFiles(directory=os.getenv("GHAR_WEB", "./dist"), html=True), name="web")
