"""Household membership, invitations and record access."""
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import re
from uuid import uuid4

NAME = "Saurav's household"
COOKIE = "ghar_family_access"
ADMIN = "admin"
DEMO_MEMBERS = {
    ADMIN: {"name": "Saurav", "relationship": "Household admin", "role": "admin"},
    "mother": {"name": "Meera", "relationship": "Mother", "role": "member"},
    "son": {"name": "Arjun", "relationship": "Son", "role": "member"},
}
CODE = re.compile(r"([a-f0-9]{32})\.([a-f0-9]{32})")


class ValidationError(ValueError):
    pass


def digest(value):
    return sha256(value.encode()).hexdigest()


def members(state):
    return {**DEMO_MEMBERS, **state.get("family_members", {})}


def roster(state):
    return [{"id": key, "name": item["name"], "relationship": item["relationship"], "role": item["role"],
             "status": "invited" if key not in DEMO_MEMBERS and not item.get("credential") else "active"}
            for key, item in members(state).items()]


def require_admin(state):
    if state["person"] != ADMIN:
        raise PermissionError("Switch to the household admin to make this change.")


def add(state, name, relationship):
    require_admin(state)
    entries = state.setdefault("family_members", {})
    if len(entries) >= 20:
        raise ValidationError("This sample household can hold up to 20 invited members.")
    key = uuid4().hex
    entries[key] = {"name": name, "relationship": relationship, "role": "member"}
    return key


def issue_invite(store, session, key):
    alias = digest("family:" + session)[:32]
    secret = uuid4().hex

    def issue(state):
        require_admin(state)
        member = state.get("family_members", {}).get(key)
        if not member:
            raise LookupError("That invited member does not exist.")
        member.update(invitation=digest(secret),
                      invite_expires=(datetime.now(timezone.utc) + timedelta(days=7)).isoformat())

    store.apply(session, issue)
    store.apply("family-" + alias, lambda pointer: pointer.update(household=session))
    return alias + "." + secret


def locate(store, code):
    match = CODE.fullmatch(code)
    if match:
        alias, secret = match.groups()
        pointer = store.read("family-" + alias)
        if pointer and pointer.get("household"):
            return pointer["household"], alias, digest(secret)
    raise PermissionError("This family link is invalid or has expired.")


def accept(store, code):
    household, alias, invite = locate(store, code)
    secret = uuid4().hex

    def claim(state):
        for member in state.get("family_members", {}).values():
            if (member.get("invitation") == invite
                    and datetime.fromisoformat(member["invite_expires"]) > datetime.now(timezone.utc)):
                member["credential"] = digest(secret)
                del member["invitation"], member["invite_expires"]
                return
        raise PermissionError("This invitation has expired or has already been used.")

    store.apply(household, claim)
    return alias + "." + secret


def apply(store, visitor, credential, operation):
    if not credential:
        return store.apply(visitor, operation)
    household, _, token = locate(store, credential)

    def as_member(state):
        key = next((key for key, member in state.get("family_members", {}).items()
                    if member.get("credential") == token), None)
        if not key:
            raise PermissionError("This family access has ended. Leave this browser session to continue.")
        previous = state["person"]
        state.update(person=key, joined=True)
        try:
            return operation(state)
        finally:
            state["person"] = previous
            state.pop("joined", None)

    return store.apply(household, as_member)


def policy(state, owner, mode, recipients):
    selected = list(dict.fromkeys(recipients)) if mode == "selected" else []
    if mode == "selected" and (not selected or owner in selected or any(key not in members(state) for key in selected)):
        raise ValidationError("Choose one or more other family members.")
    return {"mode": mode, "recipients": selected}


def can_view(state, owner, access):
    return (state["person"] == owner or access["mode"] == "everyone"
            or state["person"] in access["recipients"])


def default_access(shared=False):
    return {"mode": "everyone" if shared else "private", "recipients": []}


def asset_access(state, kind, key, default):
    return state.get("asset_access", {}).get(kind + ":" + key, default)


def responsibilities(state):
    person = state["person"]
    return [task for task in reversed(list(state.get("family_tasks", {}).values()))
            if person in (ADMIN, task["from"], task["to"])]


def assign(state, recipient, title, detail):
    require_admin(state)
    if recipient not in members(state):
        raise ValidationError("Choose a member of this household.")
    tasks = state.setdefault("family_tasks", {})
    if len(tasks) >= 60:
        raise ValidationError("This sample household has reached its responsibility limit.")
    identity = uuid4().hex
    tasks[identity] = {"id": identity, "from": state["person"], "to": recipient,
                       "title": title, "detail": detail, "completed": False}
    return responsibilities(state)


def complete(state, identity):
    task = state.get("family_tasks", {}).get(identity)
    if not task or state["person"] != task["to"]:
        raise PermissionError("Only the assigned family member can complete this responsibility.")
    task["completed"] = True
    return responsibilities(state)
