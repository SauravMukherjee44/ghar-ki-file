"""HTTP application and keyless speech endpoints."""
from array import array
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

from . import domain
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


def transcribe_audio(payload):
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

    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "utterance.wav"
        path.write_bytes(payload)
        output = Path(temp) / "transcript"
        try:
            subprocess.run(
                [os.getenv("WHISPER_BIN", "whisper-cli"), "-m", os.getenv("WHISPER_MODEL", "/models/model.bin"),
                 "-f", str(path), "-l", "auto", "-t", "4", "-nt", "-otxt", "-of", str(output)],
                check=True, timeout=45, capture_output=True,
            )
            transcript = output.with_suffix(".txt").read_text().strip()
        except (OSError, subprocess.SubprocessError) as error:
            raise HTTPException(503, "Speech could not be transcribed. Retry or type the question.") from error
        cleaned = re.sub(r"^\s*[\[(][^\])]+[\])]\s*$", "", transcript)
        if not cleaned or not any(character.isalpha() for character in cleaned):
            raise HTTPException(422, "No words detected. Try speaking again.")
        return {"text": cleaned[:600]}


@app.post("/api/transcribe")
async def transcribe(request: Request):
    from starlette.concurrency import run_in_threadpool

    chunks = bytearray()
    async for chunk in request.stream():
        chunks.extend(chunk)
        if len(chunks) > 650000:
            raise HTTPException(413, "Recording exceeds 20 seconds.")
    return await run_in_threadpool(transcribe_audio, bytes(chunks))


@app.post("/api/speak")
def speak(item: Speech):
    with tempfile.TemporaryDirectory() as temp:
        output = Path(temp) / "reply.wav"
        try:
            subprocess.run(
                [os.getenv("ESPEAK_BIN", "espeak-ng"), "-v", item.language, "-s", "148",
                 "-w", str(output), "--stdin"],
                input=item.text.encode(), capture_output=True, timeout=8, check=True,
            )
            audio = output.read_bytes()
        except (OSError, subprocess.SubprocessError) as error:
            raise HTTPException(503, "Speech playback is unavailable.") from error
    return Response(audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})


mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")
app.mount("/", StaticFiles(directory=os.getenv("GHAR_WEB", "./dist"), html=True), name="web")
