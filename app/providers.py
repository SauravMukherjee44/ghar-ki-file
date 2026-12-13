"""Read-only sample provider connector. The workspace stores only a provider account ID."""

from dataclasses import dataclass


@dataclass(frozen=True)
class SampleProvider:
    key: str
    name: str
    kind: str
    reference_label: str
    account_id: str
    reference: str
    amount: int = 0
    due: str = ""
    expires: str = ""

    @property
    def needs_property(self):
        return self.kind in {"Electricity", "LPG", "Broadband"}

    def listing(self):
        return {"id": self.key, "name": self.name, "kind": self.kind, "reference_label": self.reference_label,
                "sample_reference": self.reference, "needs_property": self.needs_property}

    def verify(self, reference):
        return self.reference == reference.strip().upper()

    def account(self, property_name):
        return {"id": self.account_id, "provider": self.key, "name": self.name, "kind": self.kind,
                "property": property_name, "ending": "•• " + self.reference[-4:]}

    def statement(self, account):
        return {"source": f"{self.name} · demo provider", "kind": "Fetched statement" if self.kind == "Bank card" else "Fetched bill",
                "account": account["ending"], "property": account["property"] or self.name, "period": "2026-12",
                "amount": self.amount, "status": "Due", "due": self.due}

    def insurance(self, holder):
        return {"id": self.account_id, "name": "Health insurance card", "issuer": self.name + " · sample",
                "holder": holder, "member": "•• " + self.reference[-4:], "expires": self.expires}


SAMPLES = (
    SampleProvider("sahyog", "Sahyog Electricity", "Electricity", "Consumer number",
                   "sahyog-annex", "DEMO-ELEC-2709", 1240, "2026-12-24"),
    SampleProvider("prakash-power", "Prakash Power", "Electricity", "Service account number",
                   "prakash-power", "DEMO-ELEC-6721", 1460, "2026-12-27"),
    SampleProvider("neelkanth-gas", "Neelkanth Gas", "LPG", "LPG consumer ID",
                   "lpg", "DEMO-LPG-3158", 803, "2026-12-19"),
    SampleProvider("nagar-broadband", "Nagar Broadband", "Broadband", "Subscriber ID",
                   "broadband", "DEMO-NET-6194", 649, "2026-12-16"),
    SampleProvider("setu-fiber", "Setu Fiber", "Broadband", "Connection ID",
                   "setu-fiber", "DEMO-NET-7235", 799, "2026-12-28"),
    SampleProvider("janani-health", "Janani Health", "Health insurance", "Member ID",
                   "janani-health", "DEMO-HEALTH-1042", expires="2028-11-30"),
    SampleProvider("aarohan-health", "Aarohan Health", "Health insurance", "Policy member ID",
                   "aarohan-health", "DEMO-HEALTH-8190", expires="2028-06-30"),
    SampleProvider("nilaya-bank", "Nilaya Bank", "Bank card", "Sample account reference",
                   "nilaya-bank", "DEMO-BANK-7016", 2350, "2026-12-26"),
    SampleProvider("sutradhar-bank", "Sutradhar Bank", "Bank card", "Sample account reference",
                   "sutradhar-bank", "DEMO-BANK-8413", 980, "2026-12-29"),
)
DIRECTORY = {provider.key: provider for provider in SAMPLES}
BY_ACCOUNT = {provider.account_id: provider for provider in SAMPLES}
