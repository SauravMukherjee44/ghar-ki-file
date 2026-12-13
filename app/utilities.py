"""Fixture-backed household utility connections and evidence refreshes."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from . import domain, family, providers

CATALOG = {}
for key in ("lpg", "broadband"):
    provider = providers.BY_ACCOUNT[key]
    CATALOG[key] = {**provider.account("New flat"), "amount": provider.amount,
                    "period": "2026-12", "due": provider.due}
PROPERTIES = {"Old flat", "New flat"}


class ProviderUnavailable(Exception):
    pass


class ConnectionConflict(Exception):
    pass


def connections(state):
    return state.get("utility_links", {})


def linked_accounts(state):
    checks = state.get("last_checks", {})
    statements = state.get("last_statements", {})
    def with_check(account):
        key = account["id"]
        return {**account, "checked_at": checks.get(key), "statement": statements.get(key)}

    electric = [
        with_check({"id": account["id"], "name": "Sahyog Electricity", "kind": "Electricity",
                    "property": account["name"], "ending": account["ending"]})
        for account in domain.view(state)["accounts"]
    ]
    accounts = []
    for key, connection in connections(state).items():
        if not domain.utility_visible(state, key):
            continue
        if isinstance(connection, dict):
            item = providers.BY_ACCOUNT[key].account(connection["property"])
        else:
            item = CATALOG[key]
        accounts.append(with_check(item))
    return electric + accounts


def view(state):
    links = connections(state)
    return {"accounts": linked_accounts(state),
            "cards": domain.visible_cards(state),
            "available": [item for key, item in CATALOG.items() if key not in links]}


def link(state, key):
    if key not in CATALOG:
        raise LookupError("That sample utility cannot be linked.")
    state.setdefault("utility_links", {}).setdefault(key, True)
    return view(state)


def prepare_connection(state, kind, provider_id, reference, property_name):
    provider = providers.DIRECTORY.get(provider_id)
    if not provider or provider.kind != kind:
        raise family.ValidationError("Choose a provider for this card type.")
    if provider.needs_property and property_name not in PROPERTIES:
        raise family.ValidationError("Choose the property for this account.")
    if state["scenario"] == "outage":
        raise ProviderUnavailable("The sample provider is unavailable. Try verifying again after it reconnects.")
    if not provider.verify(reference):
        raise family.ValidationError("That reference did not match this provider. Check it or use the sample reference.")
    if provider.account_id in connections(state) or provider.account_id in domain.card_records(state):
        raise ConnectionConflict("This sample account is already linked to the household.")
    now = datetime.now(timezone.utc)
    account = provider.account(property_name if provider.needs_property else "")
    owner = state["person"]
    identity = uuid4().hex
    state.setdefault("connection_drafts", {})[owner] = {
        "id": identity, "provider": provider.key, "property": account["property"],
        "expires": (now + timedelta(minutes=10)).isoformat(),
    }
    preview = ({"card": provider.insurance(family.members(state)[owner]["name"])}
               if kind == "Health insurance" else {"statement": provider.statement(account)})
    return {"id": identity, "account": account, **preview}


def confirm_connection(state, identity):
    owner = state["person"]
    draft = state.get("connection_drafts", {}).get(owner, {})
    if draft.get("id") != identity or datetime.fromisoformat(draft["expires"]) <= datetime.now(timezone.utc):
        raise ConnectionConflict("This review has expired. Verify the reference again.")
    provider = providers.DIRECTORY[draft["provider"]]
    key = provider.account_id
    if draft.get("confirmed"):
        return {"linked_id": key, **view(state)}
    if key in connections(state) or key in domain.card_records(state):
        raise ConnectionConflict("This sample account is already linked to the household.")
    if state["scenario"] == "outage":
        raise ProviderUnavailable("The sample provider is unavailable. Your review is still open.")
    if provider.kind == "Health insurance":
        card = provider.insurance(family.members(state)[owner]["name"])
        state.setdefault("linked_cards", {})[key] = {**card, "owner": owner}
    else:
        state.setdefault("utility_links", {})[key] = {"owner": owner, "property": draft["property"]}
        record_statement(state, provider, provider.account(draft["property"]))
    draft["confirmed"] = True
    return {"linked_id": key, **view(state)}


def record_statement(state, provider, account):
    key = account["id"]
    checked = datetime.now(timezone.utc).isoformat()
    state.setdefault("last_checks", {})[key] = checked
    statement = provider.statement(account)
    state.setdefault("last_statements", {})[key] = {**statement, "code": "due"}
    return checked, statement


def refresh(state, key, language="en"):
    if key in domain.ACCOUNTS:
        if domain.accessible_note(state, key) is None:
            raise LookupError("That account is not available to this profile.")
        return domain.fetch(state, key, language)
    connection = connections(state).get(key)
    if not connection or not domain.utility_visible(state, key):
        raise LookupError("This account is not linked or shared with your profile.")
    checks = state.setdefault("last_checks", {})
    if state["scenario"] == "outage":
        return domain.result("outage", "Provider unavailable",
                             ["The demo provider did not respond. Current status could not be checked."],
                             "डेमो सेवा अभी उपलब्ध नहीं है। बिल की मौजूदा स्थिति की पुष्टि नहीं हो सकी।",
                             language, checked_at=checks.get(key))
    provider = providers.BY_ACCOUNT[key]
    item = provider.account(connection["property"]) if isinstance(connection, dict) else CATALOG[key]
    checked, statement = record_statement(state, provider, item)
    next_action = "Open this account in Cards & Utilities to assign the next step."
    return domain.result("due", "Statement due" if provider.kind == "Bank card" else "Bill due",
                         [f'{item["name"]} shows ₹{statement["amount"]:,} due on account ending {item["ending"][-4:]}.'],
                         f'{item["kind"]} के डेमो खाते का बिल {statement["amount"]} रुपये बकाया है।',
                         language, checked_at=checked, records=[statement], next_action=next_action)


def handovers(state):
    accounts = {item["id"]: item for item in linked_accounts(state)}
    return [
        {**item, "account": account} if (account := accounts.get(item["account_id"])) else
        {**item, "account": None, "next_step": "", "checked_at": None}
        for item in reversed(list(state.get("utility_handovers", {}).values()))
        if state["person"] in (family.ADMIN, item["from"], item["to"])
    ]


def assign(state, key, next_step, recipient=None):
    account = next((item for item in linked_accounts(state) if item["id"] == key), None)
    if account is None or not account["checked_at"]:
        raise LookupError("Check this linked account before preparing a handover.")
    sender = state["person"]
    recipient = recipient or ("son" if sender == "mother" else "mother")
    if recipient not in family.members(state) or recipient == sender:
        raise family.ValidationError("Choose another family member.")
    if not domain.utility_visible({**state, "person": recipient}, key):
        raise PermissionError("Share this account with the recipient before handing it over.")
    tasks = state.setdefault("utility_handovers", {})
    if len(tasks) >= 30:
        raise PermissionError("This sample household has reached its handover limit.")
    identity = uuid4().hex
    tasks[identity] = {"id": identity, "account_id": key, "from": sender,
                       "to": recipient,
                       "next_step": next_step, "checked_at": account["checked_at"], "acknowledged": False}
    return handovers(state)


def acknowledge(state, identity):
    item = state.get("utility_handovers", {}).get(identity)
    if item is None:
        raise LookupError("That handover is no longer available.")
    if state["person"] != item["to"]:
        raise PermissionError("Only the receiving family member can acknowledge this handover.")
    if not any(account["id"] == item["account_id"] for account in linked_accounts(state)):
        raise PermissionError("This account is no longer available to your profile.")
    item["acknowledged"] = True
    return handovers(state)
