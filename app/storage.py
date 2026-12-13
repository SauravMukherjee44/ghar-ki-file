"""Atomic changes to an isolated demo household, in SQLite or Firestore."""
from copy import deepcopy
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sqlite3
from threading import Lock
from time import time

from .domain import new_household
from .limits import active, reserve_walkthrough


WISPR_SESSIONS = "ghar_ki_file_wispr_sessions"


def wispr_expiry(data):
    entries = list(data.get("connections", {}).values())
    if pending := data.get("pending"):
        entries.append(pending)
    return max((entry["expires"] for entry in entries), default=0)


class SQLiteStore:
    def __init__(self, path):
        self.path = Path(path)
        self.wispr_lock = Lock()
        self.wispr_sessions = {}
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self.path) as connection:
            connection.execute("CREATE TABLE IF NOT EXISTS households (id TEXT PRIMARY KEY, data TEXT NOT NULL)")
            connection.execute(
                "CREATE TABLE IF NOT EXISTS walkthrough_usage ("
                "id TEXT PRIMARY KEY, until REAL NOT NULL, data TEXT NOT NULL)"
            )
            connection.execute("CREATE INDEX IF NOT EXISTS walkthrough_expiry ON walkthrough_usage (until)")
            connection.execute("CREATE TABLE IF NOT EXISTS walkthrough_starts (id INTEGER PRIMARY KEY, data TEXT NOT NULL)")

    def reserve(self, session, voice, limits, now):
        with sqlite3.connect(self.path, timeout=10) as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute("SELECT data FROM walkthrough_usage WHERE id = ?", (session,)).fetchone()
            usage = json.loads(row[0]) if row else None
            starts = None
            if not active(usage, now):
                history = connection.execute("SELECT data FROM walkthrough_starts WHERE id = 1").fetchone()
                starts = json.loads(history[0]) if history else []
            usage, starts = reserve_walkthrough(usage, starts, now, voice, limits)
            if starts is not None:
                connection.execute("DELETE FROM walkthrough_usage WHERE until <= ?", (now,))
                connection.execute(
                    "INSERT INTO walkthrough_starts VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
                    (json.dumps(starts),),
                )
            connection.execute(
                "INSERT INTO walkthrough_usage VALUES (?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET until=excluded.until, data=excluded.data",
                (session, usage["until"], json.dumps(usage)),
            )

    def read(self, identity):
        with sqlite3.connect(self.path) as connection:
            row = connection.execute("SELECT data FROM households WHERE id = ?", (identity,)).fetchone()
            return json.loads(row[0]) if row else None

    def apply_wispr(self, session, operation):
        with self.wispr_lock:
            now = time()
            for expired in [key for key, data in self.wispr_sessions.items() if wispr_expiry(data) <= now]:
                del self.wispr_sessions[expired]
            data = deepcopy(self.wispr_sessions.get(session, {}))
            output = operation(data)
            if wispr_expiry(data) > now:
                self.wispr_sessions[session] = data
            else:
                self.wispr_sessions.pop(session, None)
            return output

    def apply(self, session, operation):
        with sqlite3.connect(self.path, timeout=10) as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute("SELECT data FROM households WHERE id = ?", (session,)).fetchone()
            state = json.loads(row[0]) if row else new_household()
            output = operation(state)
            if row is None or json.loads(row[0]) != state:
                connection.execute(
                    "INSERT INTO households VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
                    (session, json.dumps(state, ensure_ascii=False)),
                )
            return output


class FirestoreStore:
    def __init__(self):
        from google.cloud import firestore

        self.firestore = firestore
        self.client = firestore.Client(database=os.getenv("FIRESTORE_DATABASE", "(default)"))
        self.collection = self.client.collection("ghar_ki_file_demos")
        self.usage = self.client.collection("ghar_ki_file_limits")
        self.wispr_sessions = self.client.collection(WISPR_SESSIONS)

    def reserve(self, session, voice, limits, now):
        document = self.usage.document(session)
        global_window = self.usage.document("global")

        @self.firestore.transactional
        def update(transaction):
            usage = document.get(transaction=transaction, retry=None, timeout=5).to_dict()
            starts = None
            if not active(usage, now):
                history = global_window.get(transaction=transaction, retry=None, timeout=5).to_dict() or {}
                starts = history.get("starts", [])
            usage, starts = reserve_walkthrough(usage, starts, now, voice, limits)
            if starts is not None:
                transaction.set(global_window, {"starts": starts})
            transaction.set(document, usage)

        update(self.client.transaction(max_attempts=3))

    def read(self, identity):
        return self.collection.document(identity).get().to_dict()

    def apply_wispr(self, session, operation):
        document = self.wispr_sessions.document(session)

        @self.firestore.transactional
        def update(transaction):
            snapshot = document.get(transaction=transaction)
            data = (snapshot.to_dict() or {}).get("data", {})
            before = deepcopy(data)
            output = operation(data)
            expires = wispr_expiry(data)
            if not expires and snapshot.exists:
                transaction.delete(document)
            elif expires and data != before:
                transaction.set(document, {"data": data, "expires_at": datetime.fromtimestamp(expires, timezone.utc)})
            return output

        return update(self.client.transaction())

    def apply(self, session, operation):
        document = self.collection.document(session)

        @self.firestore.transactional
        def update(transaction):
            snapshot = document.get(transaction=transaction)
            state = snapshot.to_dict() if snapshot.exists else new_household()
            before = json.dumps(state)
            output = operation(state)
            if not snapshot.exists or json.dumps(state) != before:
                transaction.set(document, state)
            return output

        return update(self.client.transaction())


def create_store():
    if os.getenv("GHAR_STORAGE") == "firestore":
        return FirestoreStore()
    return SQLiteStore(os.getenv("GHAR_DB", "./data/ghar.sqlite"))
