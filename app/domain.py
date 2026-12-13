"""Sample household, voice intent resolution and evidence comparison."""
from datetime import date, datetime, timezone
import re

from . import family

PROVIDER = "Sahyog Electricity · demo biller"
PERIOD = "2026-11"
ACCOUNTS = {
    "old": {"name": "Old flat", "hi": "पुराना फ्लैट", "number": "6300004271"},
    "new": {"name": "New flat", "hi": "नया फ्लैट", "number": "6300008642"},
}
CARDS = {
    "expired": {"id": "expired", "name": "Former employer card", "issuer": "Aangan Health · sample",
                "holder": "Meera Sharma", "member": "DEMO-106", "expires": "2025-12-31"},
    "current": {"id": "current", "name": "Current family card", "issuer": "Aangan Health · sample",
                "holder": "Meera Sharma", "member": "DEMO-203", "expires": "2027-12-31"},
}

def new_household():
    return {
        "person": "son", "scenario": "mismatch", "insurance_shared": False,
        "gap": False, "last_checks": {},
        "notes": {
            "old": {"text": "Before trusting a receipt, match the last four digits and the billing month.",
                    "shared": True, "provider": PROVIDER, "number": ACCOUNTS["old"]["number"]},
            "new": {"text": "Keep the new flat receipt with the electricity statement.",
                    "shared": True, "provider": PROVIDER, "number": ACCOUNTS["new"]["number"]},
        },
    }

def name(account):
    return ACCOUNTS[account]["name"]

def ending(number):
    return "•• " + number[-4:]

def accessible_note(state, account):
    item = state["notes"].get(account)
    if item and utility_visible(state, account):
        return item
    return None

def utility_access(state, key):
    connection = state.get("utility_links", {}).get(key)
    if isinstance(connection, dict):
        return family.asset_access(state, "utility", key, family.default_access())
    return family.asset_access(state, "utility", key,
                               family.default_access(state["notes"].get(key, {}).get("shared", key not in ACCOUNTS)))

def is_asset_manager(state, kind, key):
    return state["person"] in (family.ADMIN, asset_owner(state, kind, key))

def asset_owner(state, kind, key):
    linked = state.get("linked_cards" if kind == "card" else "utility_links", {}).get(key)
    return linked["owner"] if isinstance(linked, dict) else "mother"

def utility_visible(state, key):
    return state["person"] == family.ADMIN or family.can_view(state, asset_owner(state, "utility", key), utility_access(state, key))

def card_records(state):
    return {**CARDS, **state.get("linked_cards", {})}

def card_access(state, key):
    default = family.default_access(key == "expired")
    if key == "current" and state["insurance_shared"]:
        default = {"mode": "selected", "recipients": ["son"]}
    return family.asset_access(state, "card", key, default)

def shared_with_arjun(state):
    return family.can_view({"person": "son"}, "mother", card_access(state, "current"))

def card(state, key):
    item = card_records(state).get(key)
    if item and (state["person"] == family.ADMIN or family.can_view(state, asset_owner(state, "card", key), card_access(state, key))):
        return {**{field: value for field, value in item.items() if field != "owner"},
                "expired": date.fromisoformat(item["expires"]) < date.today()}
    return None

def visible_cards(state):
    return [item for key in card_records(state) if (item := card(state, key))]

def view(state):
    return {
        "person": state["person"], "scenario": state["scenario"], "gap": state["gap"],
        "name": family.NAME, "members": family.roster(state), "joined": state.get("joined", False),
        "insurance_shared": shared_with_arjun(state), "insurance_rechecked": state.get("insurance_rechecked", False),
        "accounts": [{"id": key, "name": item["name"], "ending": ending(item["number"])}
                     for key, item in ACCOUNTS.items()
                     if utility_visible(state, key)],
        "notes": {key: {"text": item["text"], "shared": utility_access(state, key)["mode"] != "private",
                        "access": utility_access(state, key)}
                  for key in ACCOUNTS if (item := accessible_note(state, key))},
        "cards": visible_cards(state),
    }

def note(state, account, transcript, shared, access=None):
    if state["person"] != "mother":
        raise PermissionError("Switch to Meera to change the instruction.")
    state["notes"][account] = {
        "text": transcript.strip(), "shared": shared,
        "provider": PROVIDER, "number": ACCOUNTS[account]["number"],
    }
    state.setdefault("asset_access", {})["utility:" + account] = access or family.default_access(shared)

def result(code, title, lines, hi, language, **details):
    return {
        "code": code, "title": title, "lines": lines, "speech": hi if language == "hi" else " ".join(lines),
        "language": language, **details,
    }

def is_hindi(text):
    return bool(re.search(r"[\u0900-\u097f]|\b(?:purane|puraane|purana|puraana|naya|naye|bijli|bhara|gaya|maa|wala|waala|kya|kauns[ai]|kaun|kahaan|kahan|kaha|mujhe)\b", text.lower()))


def insurance_answer(state, language):
    steps = [
        {"label": "Find cards available to this profile", "state": "done"},
        {"label": "Check the card’s expiry date", "state": "done"},
    ]
    current = card(state, "current")
    if current and not current["expired"]:
        if state["person"] == "son":
            state["insurance_rechecked"] = True
        steps.append({"label": "Show the current card", "state": "done"})
        return result("card", "Current family card available", [
            "Take the current Aangan Health family card from this file for the sample hospital visit.",
        ], "अस्पताल जाते समय फ़ाइल में दिख रहा आँगन हेल्थ का मौजूदा परिवार बीमा कार्ड ले जाएँ।",
            language, cards=[current], steps=steps)

    linked = [item for item in visible_cards(state) if item["id"] not in CARDS and not item["expired"]]
    if linked:
        steps.append({"label": "Show in-date linked insurance", "state": "done"})
        return result("card", "Linked insurance card available", [
            "Check the linked card below and confirm the hospital accepts its coverage before you go.",
        ], "नीचे जुड़ा हुआ बीमा कार्ड देखें और अस्पताल से कवरेज की पुष्टि करें।",
            language, cards=linked, steps=steps)

    previous = card(state, "expired")
    steps.append({"label": "Find a valid replacement", "state": "blocked"})
    if current:
        return result("expired", "The family card has expired", [
            "There is no in-date card in this file. Confirm the replacement with the family or insurer.",
        ], "परिवार बीमा कार्ड की अवधि खत्म हो गई है। नए कार्ड के लिए परिवार या बीमा कंपनी से पूछें।",
            language, cards=[current], steps=steps)
    if previous is None:
        return result("unshared", "No insurance card shared", [
            "Ask the household admin to give your profile access to an insurance card.",
        ], "बीमा कार्ड के लिए परिवार के एडमिन से पूछें।", language, steps=steps)
    return result("expired", "The shared card has expired", [
        "The former employer card has expired. Ask Meera to share the current family card.",
    ], "पुरानी कंपनी के कार्ड की अवधि खत्म हो गई है। मीरा से मौजूदा परिवार बीमा कार्ड साझा करने को कहें।",
        language, cards=[previous], steps=steps)

def ask(state, transcript, followup=False):
    query = transcript.casefold()
    language = "hi" if is_hindi(query) else "en"
    old = bool(re.search(r"पुरान|पुराण|\b(?:old|previous|pur+a+n\w*)\b", query))
    new = bool(re.search(r"न[यए]|\b(?:new|current flat|nay[ae])\b", query))
    if re.search(r"insurance|hospital|इंश्योर|इन्श्योर|बीमा|अस्पताल|हॉस्पिटल|\bcard\b|कार्ड", query):
        return insurance_answer(state, language)
    bill = re.search(r"electric|bill|बिजली|बिल|बील|bijli|रसीद|receipt|paid|भर|payment|भुगतान", query)
    if bill or (followup and (old or new)):
        if old == new:
            return result("clarify", "Which flat?", [
                "Do you mean the old flat or the new flat?"],
                "आप पुराने फ्लैट की बात कर रहे हैं या नए फ्लैट की?", language)
        return fetch(state, "old" if old else "new", language)
    return result("retry", "Try a household question", [
        "Ask about the electricity bill or which insurance card is shared."],
        "बिजली बिल या साझा किए गए बीमा कार्ड के बारे में पूछें।", language)

def fetch(state, account, language):
    linked = accessible_note(state, account)
    if not linked:
        return result("unshared", "Account needed", ["Ask Meera to share this electricity account."],
                      "मीरा से इस बिजली खाते को साझा करने के लिए कहें।", language)
    previous = state["last_checks"].get(account)
    if state["scenario"] == "outage":
        return result("outage", "Payment unconfirmed", [
            "The demo biller is unavailable. The current payment status could not be verified."],
            "डेमो बिलर उपलब्ध नहीं है। अभी भुगतान की पुष्टि नहीं हो सकी।", language,
            instruction=linked["text"], checked_at=previous)
    checked_at = datetime.now(timezone.utc).isoformat()
    state["last_checks"][account] = checked_at
    receipt_account = "old" if state["scenario"] in {"paid", "wrong_month"} else "new"
    receipt_number = ACCOUNTS[receipt_account]["number"]
    receipt_period = "2026-10" if state["scenario"] == "wrong_month" else PERIOD
    receipt_visible = accessible_note(state, receipt_account) is not None
    bill_paid = account == "new" or state["scenario"] == "paid"
    match = linked["provider"] == PROVIDER and linked["number"] == receipt_number and PERIOD == receipt_period
    verified = bill_paid and match and receipt_visible

    statement = {"source": PROVIDER, "kind": "Fetched bill", "account": ending(linked["number"]),
                 "property": name(account), "period": PERIOD, "amount": 1240,
                 "status": "Paid" if bill_paid else "Due", "due": "2026-12-04"}
    status = "paid" if verified else "unconfirmed"
    state.setdefault("last_statements", {})[account] = {**statement, "code": status}
    records = [statement]
    if receipt_visible:
        records.append({"source": "Shared family file", "kind": "Saved receipt",
                        "account": ending(receipt_number), "property": name(receipt_account),
                        "period": receipt_period, "amount": 1240, "status": "Receipt"})
    if verified:
        lines = [f"The demo biller shows {name(account).lower()} paid. The receipt matches the account and month."]
        hi = "डेमो बिलर में भुगतान दर्ज है। रसीद का खाता और महीना, दोनों मेल खाते हैं।"
    elif receipt_visible and receipt_number != linked["number"]:
        basis = "records ₹1,240 due" if not bill_paid else "shows a payment"
        lines = [f"The demo biller {basis} for the {name(account).lower()}.",
                 f"The ₹1,240 receipt belongs to the {name(receipt_account).lower()}. Payment is unconfirmed."]
        hi_status = "बारह सौ चालीस रुपये बकाया दिख रहे हैं" if not bill_paid else "भुगतान दर्ज दिख रहा है"
        hi_receipt = "नए फ्लैट" if receipt_account == "new" else "पुराने फ्लैट"
        hi = f"डेमो बिलर में {hi_status}। रसीद {hi_receipt} की है। अभी भुगतान की पुष्टि नहीं हो सकी।"
    elif receipt_visible and receipt_period != PERIOD:
        lines = ["The receipt is for a different billing month. Payment is unconfirmed."]
        hi = "रसीद एक अलग महीने की है। अभी भुगतान की पुष्टि नहीं हो सकी।"
    else:
        lines = ["There is no matching shared receipt. Payment is unconfirmed."]
        hi = "साझा फ़ाइल में मेल खाती रसीद नहीं मिली। अभी भुगतान की पुष्टि नहीं हो सकी।"
    return result(status, "Payment verified" if verified else "Payment unconfirmed",
                  lines, hi, language, instruction=linked["text"], checked_at=checked_at, records=records)
