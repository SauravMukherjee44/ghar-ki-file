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
import uuid
import wave

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import domain, electricity, memories, speech
from .storage import create_store

app = FastAPI(title="Ghar Ki File")
store = create_store()
COOKIE = "ghar_session"


class Question(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    followup: bool = False


class Instruction(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    account: Literal["old", "new"]
    shared: bool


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


class Preferences(BaseModel):
    language: Literal["auto", "hi", "en"]
    auto_play: bool


class Speech(BaseModel):
    text: str = Field(min_length=1, max_length=700)
    language: Literal["en", "hi"]


def transact(request, response, operation):
    session = request.cookies.get(COOKIE, "")
    if not re.fullmatch("[0-9a-f]{32}", session):
        session = uuid.uuid4().hex
        response.set_cookie(COOKIE, session, httponly=True, samesite="strict",
                            secure=bool(os.getenv("K_SERVICE")), max_age=86400 * 10)
    response.headers["Cache-Control"] = "no-store"
    try:
        return store.apply(session, operation)
    except PermissionError as error:
        raise HTTPException(403, str(error)) from error


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/household")
def household(request: Request, response: Response):
    return transact(request, response, domain.view)


@app.get("/api/cards/{key}")
def evidence(key: str, request: Request, response: Response):
    item = transact(request, response, lambda state: domain.card(state, key))
    if item is None:
        raise HTTPException(404, "Card unavailable")
    return item


@app.post("/api/role/{role}")
def role(role: Literal["mother", "son"], request: Request, response: Response):
    def change(state):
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
        domain.note(state, item.account, item.text, item.shared)
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/electricity/check")
def electricity_check(item: DraftCheck, request: Request, response: Response):
    return transact(request, response, lambda state: electricity.check(state, item.clean_text()))


@app.post("/api/household/check")
def household_check(item: DraftCheck, request: Request, response: Response):
    return transact(request, response, lambda state: memories.ask(state, item.clean_text()))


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
        return transact(request, response, lambda state: memories.save(
            state, entry_id, title, body, item.category, item.shared,
        ))
    except LookupError as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/preferences")
def get_preferences(request: Request, response: Response):
    return transact(request, response, memories.preferences)


@app.post("/api/preferences")
def set_preferences(item: Preferences, request: Request, response: Response):
    return transact(request, response, lambda state: memories.save_preferences(state, item.model_dump()))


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
        return transact(request, response, lambda state: electricity.save_draft(
            state, item.draft_id, item.account, text, item.shared,
        ))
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
    return {"hosted": speech.hosted_enabled(), "cloud_transcription": speech.cloud_recognition_enabled()}


@app.post("/api/gap")
def gap(request: Request, response: Response):
    def change(state):
        if state["person"] != "son":
            raise PermissionError("Switch to Arjun to record a handover gap.")
        state["gap"] = not state["insurance_shared"]
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/share")
def share(request: Request, response: Response):
    def change(state):
        if state["person"] != "mother":
            raise PermissionError("Switch to Meera to share the current card.")
        state["insurance_shared"] = True
        state["gap"] = False
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/scenario/{scenario}")
def scenario(scenario: Literal["mismatch", "paid", "wrong_month", "outage"],
             request: Request, response: Response):
    def change(state):
        state["scenario"] = scenario
        return domain.view(state)
    return transact(request, response, change)


@app.post("/api/reset")
def reset(request: Request, response: Response):
    def change(state):
        state.clear()
        state.update(domain.new_household())
        return domain.view(state)
    return transact(request, response, change)


def transcribe_audio(payload, language="auto"):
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
            raise HTTPException(503, "Speech could not be transcribed. Retry or type the question.") from error
        cleaned = re.sub(r"^\s*[\[(][^\])]+[\])]\s*$", "", transcript)
        if not cleaned or not any(character.isalpha() for character in cleaned):
            raise HTTPException(422, "No words detected. Try speaking again.")
        return {"text": cleaned[:600], "engine": "local"}


@app.post("/api/transcribe")
async def transcribe(request: Request):
    from starlette.concurrency import run_in_threadpool

    chunks = bytearray()
    async for chunk in request.stream():
        chunks.extend(chunk)
        if len(chunks) > 650000:
            raise HTTPException(413, "Recording exceeds 20 seconds.")
    session = request.cookies.get(COOKIE, "")
    language = "auto"
    if re.fullmatch("[0-9a-f]{32}", session):
        def language_for(state):
            preference = memories.preferences(state)["language"]
            return electricity.recognition_language(state) if preference == "auto" else preference
        language = await run_in_threadpool(store.apply, session, language_for)
    return await run_in_threadpool(transcribe_audio, bytes(chunks), language)


@app.post("/api/speak")
def speak(item: Speech):
    audio = speech.local_audio(item.text, item.language)
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})


mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")
app.mount("/", StaticFiles(directory=os.getenv("GHAR_WEB", "./dist"), html=True), name="web")
