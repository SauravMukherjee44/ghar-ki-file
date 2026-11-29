"""Atomic changes to an isolated demo household, in SQLite or Firestore."""
import json
import os
from pathlib import Path
import sqlite3

from .domain import new_household


class SQLiteStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with sqlite3.connect(self.path) as connection:
            connection.execute("CREATE TABLE IF NOT EXISTS households (id TEXT PRIMARY KEY, data TEXT NOT NULL)")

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
