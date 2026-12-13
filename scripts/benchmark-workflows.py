#!/usr/bin/env python3
"""Check household outcomes with fresh visitor sessions and fictional records."""
import argparse
from http.cookiejar import CookieJar
from io import BytesIO
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener
from zipfile import ZipFile


def visitor(base):
    client = build_opener(HTTPCookieProcessor(CookieJar()))

    def api(path, payload=None, *, status=200):
        data = payload if isinstance(payload, bytes) else None if payload is None else json.dumps(payload).encode()
        media = "application/octet-stream" if isinstance(payload, bytes) else "application/json"
        request = Request(f"{base}/api/{path}", data, headers={"Content-Type": media})
        try:
            with client.open(request, timeout=20) as response:
                assert response.status == status, f"{path}: expected HTTP {status}, got {response.status}"
                return json.load(response)
        except HTTPError as error:
            assert error.code == status, f"{path}: expected HTTP {status}, got {error.code}"
            return None

    api("household")
    return api


def bill(api):
    return api("household/check", {"text": "पुराने फ्लैट का बिजली बिल भर गया है क्या?"})


def wrong_account(api, _other):
    result = bill(api)
    invoice, receipt = result["records"]
    assert result["code"] == "unconfirmed"
    assert invoice["amount"] == receipt["amount"]
    assert invoice["account"] != receipt["account"]


def wrong_period(api, _other):
    api("scenario/wrong_month", {})
    result = bill(api)
    assert result["code"] == "unconfirmed"
    assert result["records"][0]["period"] != result["records"][1]["period"]


def matching_payment(api, _other):
    api("scenario/paid", {})
    result = bill(api)
    assert result["code"] == "paid"
    invoice, receipt = result["records"]
    assert invoice["account"] == receipt["account"] and invoice["period"] == receipt["period"]


def provider_outage(api, _other):
    previous = bill(api)["checked_at"]
    api("scenario/outage", {})
    result = bill(api)
    assert result["code"] == "outage" and result["checked_at"] == previous


def insurance_handover(api, other):
    question = {"text": "Which insurance card should I take to the hospital?"}
    api("cards/current", status=404)
    api("share", {}, status=403)
    assert api("household/check", question)["cards"][0]["id"] == "expired"
    api("gap", {})
    api("role/mother", {})
    api("share", {})
    api("role/son", {})
    after = api("household/check", question)
    assert after["code"] == "card" and after["cards"][0]["id"] == "current"
    assert other()("household/check", question)["cards"][0]["id"] == "expired"


def document_lookup(api, _other):
    result = api("household/check", {"text": "Where are the house papers?"})
    assert result["code"] == "memory"
    assert result["memories"][0]["id"] == "emergency-documents"
    assert "hallway cupboard" in result["memories"][0]["body"].lower()


def private_source(api, other):
    with BytesIO() as buffer:
        with ZipFile(buffer, "w") as archive:
            archive.writestr("_chat.txt", "[12/12/26, 16:32:48] Meera: The technician is coming at 11 am.")
        draft = api("imports/upload?kind=whatsapp&filename=Demo.zip", buffer.getvalue())
    excerpt = draft["excerpts"][0]
    assert excerpt["locator"] == "Chat export · line 1" and "11 am" in excerpt["quote"]
    title = "Benchmark · service visit"
    saved = api("memories", {"title": title, "body": draft["body"], "category": "Home care", "shared": False,
                             "source_selections": [{"draft_id": draft["id"], "excerpt_ids": [excerpt["id"]]}]})
    record = next(entry for entry in saved if entry["title"] == title)
    assert record["sources"][0]["excerpts"][0]["id"] == excerpt["id"]
    assert all(item["id"] != record["id"] for item in other()("memories"))
    api("role/mother", {})
    assert all(item["id"] != record["id"] for item in api("memories"))
    api("reset", {})


def utility_link(api, other):
    draft = api("utilities/connections/verify", {"kind": "Electricity", "provider": "prakash-power",
        "reference": "DEMO-ELEC-6721", "property": "New flat"})
    assert draft["statement"]["amount"] == 1460
    api("utilities/prakash-power/refresh", {}, status=404)
    assert api("utilities/connections/confirm", {"id": draft["id"]})["linked_id"] == "prakash-power"
    assert api("utilities/prakash-power/refresh", {})["records"][0]["amount"] == 1460
    other()("utilities/prakash-power/refresh", {}, status=404)


CHECKS = (
    ("wrong_account", "Wrong-account receipt", wrong_account),
    ("wrong_period", "Wrong billing month", wrong_period),
    ("paid", "Matching payment", matching_payment),
    ("outage", "Provider outage", provider_outage),
    ("insurance", "Insurance handover", insurance_handover),
    ("documents", "Document source lookup", document_lookup),
    ("private_source", "Private WhatsApp import", private_source),
    ("utility_link", "Verified account linking", utility_link),
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    base = args.url.rstrip("/")
    rows = []
    for key, title, check in CHECKS:
        row = {"key": key, "title": title, "passed": False}
        try:
            check(visitor(base), lambda: visitor(base))
            row["passed"] = True
        except (AssertionError, KeyError, IndexError, StopIteration, OSError, ValueError) as error:
            row["error"] = str(error) or type(error).__name__
        rows.append(row)
        print(f"{'PASS' if row['passed'] else 'FAIL'}  {title}", flush=True)
    args.out.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n")
    raise SystemExit(not all(row["passed"] for row in rows))


if __name__ == "__main__":
    main()
