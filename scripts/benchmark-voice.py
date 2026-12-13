#!/usr/bin/env python3
"""Replay a fixed multilingual suite against a finale build on macOS."""

import argparse
import asyncio
from collections import Counter
from datetime import datetime, timedelta, timezone
from http.cookiejar import CookieJar
import json
from math import ceil
from pathlib import Path
from statistics import median
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic
from urllib.request import Request, build_opener, HTTPCookieProcessor
import wave


QUESTIONS = {
    "Hindi": (
        "क्या बिजली का बिल भर गया?", "पुराना वाला।", "ब्रॉडबैंड का कितना बिल बकाया है?",
        "गैस की रसीद कहाँ है?", "अस्पताल के लिए कौन सा बीमा कार्ड ले जाऊँ?",
        "घर के कागज़ कहाँ हैं?", "पानी का वाल्व कहाँ है?", "पौधों को पानी कब देना है?",
    ),
    "Hinglish": (
        "बिजली का bill paid है क्या?", "पुराना flat वाला।", "Broadband का bill कितना due है?",
        "Gas की receipt कहाँ मिलेगी?", "Hospital के लिए कौन सा insurance card ले जाऊँ?",
        "Lease के papers कहाँ हैं?", "Kitchen का water valve कहाँ है?", "Balcony plants को पानी कब दें?",
    ),
    "English": (
        "Is the electricity bill paid?", "The old flat.", "How much is due on the broadband bill?",
        "Where are the cooking gas receipts?", "Which insurance card should I take to the hospital?",
        "Where is our lease?", "Where is the water valve?", "When should we water the balcony plants?",
    ),
}

EXPECTED = (
    ("clarify", None), ("unconfirmed", "4271"), ("due", "6194"), ("memory", "cylinder-bills"),
    ("expired", "expired"), ("memory", "emergency-documents"), ("memory", "water-shutoff"), ("memory", "plants"),
)
MITRA = {
    "English": (
        ("Open Family Memories.", ("navigation", "memories")),
        ("What do I need to do today?", ("today", None)),
        ("Remember that the purifier service is on Friday.", ("memory_review", "friday")),
        ("Assign Meera to book the purifier service.", ("assignment_review", "mother")),
        ("Link a card.", ("navigation", "link_account")),
    ),
    "Hindi": (
        ("सेटिंग्स खोलो।", ("navigation", "settings")),
        ("आज मुझे क्या करना है?", ("today", None)),
    ),
}


def matches(answer, expected):
    code, source = expected
    if answer.get("code") != code:
        return False
    if code in {"due", "unconfirmed"}:
        return answer["records"][0]["account"].endswith(source)
    if code in {"memory", "expired"}:
        return answer["memories" if code == "memory" else "cards"][0]["id"] == source
    if code == "navigation":
        return answer.get("destination") == source
    if code == "memory_review":
        return source in answer.get("memory_draft", {}).get("body", "").casefold()
    if code == "assignment_review":
        draft = answer.get("assignment_draft", {})
        return draft.get("recipient") == source and "purifier" in draft.get("title", "").casefold()
    return True


def make_clips(folder, suite):
    clips = {}
    for language, questions in suite.items():
        voice = "Rishi" if language == "English" else "Lekha"
        paths = []
        for index, (question, _) in enumerate(questions):
            wav = folder / f"{language}-{index}.wav"
            aiff = wav.with_suffix(".aiff")
            subprocess.run(["say", "-v", voice, "-r", "165", "-o", aiff, question], check=True)
            subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1", aiff, wav], check=True)
            paths.append(wav)
        clips[language] = paths
    return clips


def session(base):
    jar = CookieJar()
    client = build_opener(HTTPCookieProcessor(jar))
    def api(path, data=None, media="application/json"):
        return client.open(Request(f"{base}/api/{path}", data, headers={"Content-Type": media}), timeout=50)
    with api("household") as response:
        response.read()
    with api("utilities/broadband/link", b"{}") as response:
        response.read()
    return api, "; ".join(f"{cookie.name}={cookie.value}" for cookie in jar)


def recorded_turn(api, clip, row):
    started = monotonic()
    with api("transcribe", clip.read_bytes(), "audio/wav") as response:
        text = json.load(response)["text"]
    row["transcript"] = monotonic() - started
    with api("household/check", json.dumps({"text": text}).encode()) as response:
        answer = json.load(response)
    row["evidence"] = monotonic() - started
    row["correct"] = matches(answer, row["expected"])
    row["answer_code"] = answer["code"]
    with api(f"electricity/replies/{answer['reply_id']}") as response:
        if response.read(240):
            row["audio"] = monotonic() - started


async def live_turn(socket, clip, row):
    with wave.open(str(clip), "rb") as reader:
        audio = reader.readframes(reader.getnframes())
    frame_bytes = 2048
    started = monotonic()
    speech_end = started + len(audio) / 32000

    async def stream():
        for offset in range(0, len(audio), frame_bytes):
            await asyncio.sleep(max(0, started + offset / 32000 - monotonic()))
            await socket.send(audio[offset:offset + frame_bytes])
        for index in range(180):
            await asyncio.sleep(max(0, speech_end + index * 0.064 - monotonic()))
            await socket.send(bytes(frame_bytes))

    upload = asyncio.create_task(stream())
    try:
        async with asyncio.timeout(15):
            async for packet in socket:
                elapsed = max(0, monotonic() - speech_end)
                if isinstance(packet, bytes):
                    row.setdefault("audio", elapsed)
                    continue
                event = json.loads(packet)
                match event.get("type"):
                    case "transcript":
                        row["transcript"] = elapsed
                    case "answer":
                        row["evidence"] = elapsed
                        row["correct"] = matches(event["answer"], row["expected"])
                        row["answer_code"] = event["answer"]["code"]
                    case "turn":
                        if "evidence" in row:
                            return
                    case "ended":
                        return
    except TimeoutError:
        row["error"] = "Turn timed out"
        raise
    finally:
        upload.cancel()
        await asyncio.gather(upload, return_exceptions=True)


async def run(base, mode, clips, repeats, suite, *, admin=False):
    if mode == "Google Live":
        from websockets.legacy.client import connect

    rows = []
    setups = []
    for repeat in range(repeats):
        for language, paths in clips.items():
            batch = [{"language": language, "run": repeat + 1, "case": index + 1, "expected": expected}
                     for index, (_, expected) in enumerate(suite[language])]
            rows.extend(batch)
            try:
                api, cookie = session(base)
                if admin:
                    with api("role/admin", b"{}") as response:
                        response.read()
                if mode == "Google Live":
                    socket_url = base.replace("https://", "wss://", 1).replace("http://", "ws://", 1) + "/api/voice/live"
                    started = monotonic()
                    async with connect(socket_url, origin=base, extra_headers={"Cookie": cookie}, open_timeout=15) as socket:
                        event = json.loads(await asyncio.wait_for(socket.recv(), 18))
                        if event.get("type") != "ready":
                            raise RuntimeError("Live session did not become ready")
                        setups.append({"seconds": monotonic() - started})
                        for clip, row in zip(paths, batch):
                            await live_turn(socket, clip, row)
                else:
                    for clip, row in zip(paths, batch):
                        try:
                            recorded_turn(api, clip, row)
                        except OSError as error:
                            row["error"] = str(error)
            except Exception as error:
                for row in batch:
                    if "audio" not in row:
                        row.setdefault("error", str(error) or type(error).__name__)
            print(f"{mode} · run {repeat + 1} · {language}: {sum(bool(row.get('correct')) for row in batch)}/{len(batch)} correct", flush=True)
    return rows, setups


def timing(rows, event):
    values = sorted(row[event] for row in rows if event in row)
    if not values:
        return None
    return {"median": round(median(values), 3), "p90": round(values[ceil(len(values) * 0.9) - 1], 3), "n": len(values)}


def totals(rows):
    return {"attempts": len(rows), "correct": sum(bool(row.get("correct")) for row in rows),
            "missing_evidence": sum("evidence" not in row for row in rows),
            "missing_audio": sum("audio" not in row for row in rows)}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("url")
    cli.add_argument("mode", choices=["Local Docker", "Google Live", "Google Cloud recording"])
    cli.add_argument("--out", required=True, type=Path)
    cli.add_argument("--repeats", type=int, default=2)
    cli.add_argument("--suite", choices=["household", "mitra"], default="household")
    args = cli.parse_args()
    if args.repeats < 1:
        cli.error("--repeats must be at least 1")
    suite = MITRA if args.suite == "mitra" else {language: list(zip(questions, EXPECTED)) for language, questions in QUESTIONS.items()}
    with TemporaryDirectory(prefix="ghar-voice-fixtures-") as folder:
        rows, setups = asyncio.run(run(args.url.rstrip("/"), args.mode, make_clips(Path(folder), suite), args.repeats,
                                       suite, admin=args.suite == "mitra"))
    summary = {
        "mode": args.mode, "suite": args.suite, "measured_on": datetime.now(timezone(timedelta(hours=5, minutes=30))).date().isoformat(),
        "repeats": args.repeats, **totals(rows), "setup": timing(setups, "seconds"),
        "languages": [{"language": language, **totals([row for row in rows if row["language"] == language])} for language in suite],
        **{event: timing(rows, event) for event in ("transcript", "evidence", "audio")},
    }
    args.out.write_text(json.dumps({"summary": summary, "cases": rows}, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps(summary, indent=2))
    print(Counter(row["error"] for row in rows if "error" in row))


if __name__ == "__main__":
    main()
