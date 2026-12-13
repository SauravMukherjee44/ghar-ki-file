import type {Bill} from "./evidence";

export const householdName = "Saurav's household";
export type Member = {id: string; name: string; relationship: string; role: "admin" | "member"; status: "active" | "invited"};
export const sampleProfile = (id: string) => ["admin", "mother", "son"].includes(id);
export type Access = {mode: "private" | "selected" | "everyone"; recipients: string[]};
export type SourceKind = "wispr" | "whatsapp" | "document" | "call";
export type SourceLanguage = "original" | "en" | "hi" | "bn" | "ta";
export type SourceExcerpt = {id: string; locator: string; quote: string};
type SourceClaim = {text: string; evidence_ids: string[]};
export type Proof = {kind: SourceKind; source_name: string; title: string; excerpts: SourceExcerpt[]; sample: boolean; claims?: SourceClaim[]};
export type SourceDraft = Proof & {id: string; body: string; category: string; engine: string; note: string; source_title: string;
  claims: SourceClaim[]};
export type SourceSelection = {draft_id: string; excerpt_ids: string[]};

export type Memory = {
  id: string;
  title: string;
  category: string;
  author: string;
  author_name: string;
  shared: boolean;
  access?: Access;
  sources?: Proof[];
  source_selections?: SourceSelection[];
  has_proof?: boolean;
  share_proof?: boolean;
  remove_proof?: boolean;
  body: string;
  hindi?: string;
  updated_at: string | null;
};

export type Preferences = {language: "auto" | "hi" | "en"; live_language?: string; auto_play: boolean};
export type SpokenMemoryDraft = {title: string; body: string};
export type SpokenAssignmentDraft = {recipient: string; title: string; detail: string};
export type VoiceLanguage = {code: string; label: string};
export const categories = ["Bills", "Documents", "Health & insurance", "Home care", "Routines", "Contacts"] as const;
export const INSURANCE_QUESTION = "Which insurance card should I take to the hospital?";

export function archiveHref(category: string, recordId?: string) {
  return "#memories/" + encodeURIComponent(category) + (recordId ? "/" + encodeURIComponent(recordId) : "");
}

export async function api<T>(path: string, data?: object | Blob): Promise<T> {
  const response = await fetch("/api/" + path, data === undefined ? undefined : {
    method: "POST",
    headers: {"Content-Type": data instanceof Blob ? data.type || "application/octet-stream" : "application/json"},
    body: data instanceof Blob ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const message = typeof error.detail === "string" ? error.detail : "This request failed. Please try again.";
    const seconds = Number(response.headers.get("Retry-After"));
    if (response.status === 429 && seconds > 0) {
      const unit = seconds < 60 ? "second" : seconds < 3600 ? "minute" : "hour";
      const wait = Math.ceil(seconds / (unit === "second" ? 1 : unit === "minute" ? 60 : 3600));
      throw new Error(`${message} Try again in about ${wait} ${unit}${wait === 1 ? "" : "s"}.`);
    }
    throw new Error(message);
  }
  return response.json();
}
export type UtilityKind = "Electricity" | "LPG" | "Broadband" | "Bank card";
export type UtilityAccount = {
  id: string;
  name: string;
  kind: UtilityKind;
  property: string;
  ending: string;
  checked_at?: string | null;
  statement?: (Bill & {code: string}) | null;
};
export type Overview = {accounts: UtilityAccount[]; open_handovers: number; open_responsibilities: number};
