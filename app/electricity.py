"""Stateful electricity handover. Each turn resolves intent before calling record tools."""

from datetime import datetime, timedelta, timezone
import re
from uuid import uuid4

from . import domain

PROPERTY_WORDS = {
    "old": r"पुरान|पुराण|ओल्ड|\b(?:old|previous|pur+a+n\w*|puraan\w*)\b",
    "new": r"नया|नये|नए|न्यू|\b(?:new|nay[ae]|current flat)\b",
}
BILL_WORDS = r"electric|\bbills?\b|\bbijli\b|\bpaid\b|payment|receipt|\bbil\b|बिजली|बिल|बील|भिल|रसीद|भुगतान|बकाया|भर"
FOLLOWUP_WORDS = r"receipt|रसीद|why|क्यों|दिखा|show|account|खाता|due|बकाया|कब|when|फिर|again"
DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
CONTEXT_TTL = timedelta(minutes=10)


def property_matches(text):
    digits = text.translate(DIGITS)
    return [
        key for key, pattern in PROPERTY_WORDS.items()
        if re.search(pattern, text.casefold())
        or re.search(rf"(?<!\d){account_last_four(key)}(?!\d)", digits)
    ]


def account_last_four(account):
    return domain.ACCOUNTS[account]["number"][-4:]


def active_context(state):
    context = state.get("electricity_contexts", {}).get(state["person"], state.get("electricity_context"))
    if context and context["role"] == state["person"]:
        age = datetime.now(timezone.utc) - datetime.fromisoformat(context["at"])
        if age <= CONTEXT_TTL:
            return context
    return {}


def recognition_language(state):
    context = active_context(state)
    if context.get("kind") == "choose_flat" and context.get("language") == "hi":
        return "hi"
    return "auto"


def select_context(state, **fields):
    state.setdefault("electricity_contexts", {})[state["person"]] = {
        "role": state["person"], "at": datetime.now(timezone.utc).isoformat(), **fields,
    }


def clear_intent(state):
    state.pop("electricity_context", None)
    state.get("electricity_contexts", {}).pop(state["person"], None)


def clear_context(state):
    clear_intent(state)
    replies = state.get("electricity_replies", {})
    for key in [key for key, reply in replies.items() if reply["role"] == state["person"]]:
        del replies[key]


def clear_replies(state):
    state.pop("electricity_replies", None)


def speakable(state, response):
    # Only application-authored replies can be sent to hosted synthesis.
    replies = state.setdefault("electricity_replies", {})
    while len(replies) >= 5:
        del replies[next(iter(replies))]
    reply_id = uuid4().hex
    replies[reply_id] = {
        "text": response["speech"], "language": response["language"], "role": state["person"],
        "at": datetime.now(timezone.utc).isoformat(),
    }
    return {**response, "reply_id": reply_id}


def get_reply(state, reply_id):
    reply = state.get("electricity_replies", {}).get(reply_id)
    if reply and reply["role"] == state["person"]:
        if datetime.now(timezone.utc) - datetime.fromisoformat(reply["at"]) <= CONTEXT_TTL:
            return reply
    return None


def clarify(language):
    return domain.result("clarify", "Which flat?", [
        "Do you mean the old flat or the new flat?"],
        "किस फ्लैट का बिल देखूँ, पुराना या नया?", language, choices=["old", "new"])


def check(state, transcript):
    context = active_context(state)
    query = transcript.casefold()
    language = "hi" if domain.is_hindi(query) else context.get("language", "en")
    matches = property_matches(query)
    pending = context.get("kind") == "choose_flat"
    previous = context.get("account") if context.get("kind") == "checked" else None
    bill = bool(re.search(BILL_WORDS, query))
    if len(matches) > 1 or (bill and not matches and not previous):
        select_context(state, kind="choose_flat", language=language)
        return speakable(state, clarify(language))
    if len(matches) == 1 and (pending or previous or bill):
        account = matches[0]
    elif previous and (bill or re.search(FOLLOWUP_WORDS, query)):
        account = previous
    elif pending:
        return speakable(state, clarify(language))
    else:
        return speakable(state, domain.result("retry", "Ask about an electricity bill", [
            "Try asking whether the old flat’s electricity bill was paid."],
            "आप पूछ सकते हैं, पुराने फ्लैट का बिजली बिल भर गया क्या?", language))

    answer = domain.fetch(state, account, language)
    select_context(state, kind="checked", account=account, language=language)
    checked = answer["code"] not in {"unshared", "outage"}
    steps = [
        {"label": "Find the linked electricity account", "state": "done" if answer["code"] != "unshared" else "blocked"},
        {"label": "Check the demo biller", "state": "done" if checked else ("blocked" if answer["code"] == "outage" else "waiting")},
        {"label": "Compare the account and billing month", "state": "done" if checked else "waiting"},
    ]
    next_actions = {
        "paid": "Keep this receipt with the bill for the same month.",
        "unshared": "Ask Meera to share the instruction linked to this account.",
        "outage": "Try the check again when the biller is back.",
        "unconfirmed": "Find the receipt for the same account and month, then check again.",
    }
    return speakable(state, {
        **answer, "account": account, "steps": steps, "next_action": next_actions[answer["code"]],
        "property": domain.name(account) if answer["code"] != "unshared" else None,
    })


def start_draft(state, transcript):
    if state["person"] != "mother":
        raise PermissionError("Switch to Meera to leave an instruction.")
    transcript = transcript.strip()
    matches = property_matches(transcript)
    account = matches[0] if len(matches) == 1 else None
    language = "hi" if domain.is_hindi(transcript) else "en"
    draft = {"id": uuid4().hex, "text": transcript, "account": account}
    select_context(state, kind="draft", draft=draft, language=language)
    if account is None:
        response = domain.result("draft", "Which account should this instruction use?", [
            "Choose the old flat or the new flat, then review before saving."],
            "यह तरीका किस खाते के लिए है, पुराना फ्लैट या नया फ्लैट?", language)
    else:
        spoken_property = domain.ACCOUNTS[account]["hi"]
        response = domain.result("draft", "Review the instruction", [
            f"I found the {domain.name(account).lower()}. Check the linked account and choose who can see this."],
            f"मुझे {spoken_property} मिला। सेव करने से पहले खाता और शेयर करने का विकल्प देख लें।", language)
    return speakable(state, {**response, "draft": draft})


def save_draft(state, draft_id, account, text, shared, access=None):
    context = active_context(state)
    if context.get("saved_draft_id") == draft_id:
        return domain.view(state)
    if context.get("kind") != "draft" or context["draft"]["id"] != draft_id:
        raise ValueError("This draft changed or expired. Prepare it again before saving.")
    domain.note(state, account, text, shared, access)
    select_context(state, kind="saved", saved_draft_id=draft_id, language=context["language"])
    return domain.view(state)
