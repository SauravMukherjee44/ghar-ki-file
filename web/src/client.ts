export type Memory = {
  id: string;
  title: string;
  category: string;
  author: "mother" | "son";
  author_name: string;
  shared: boolean;
  body: string;
  hindi?: string;
  updated_at: string | null;
};

export type Preferences = {language: "auto" | "hi" | "en"; auto_play: boolean};
export const categories = ["Bills", "Documents", "Health & insurance", "Home care", "Routines", "Contacts"] as const;
export const INSURANCE_QUESTION = "Which insurance card should I take to the hospital?";

export function archiveHref(category: string, recordId?: string) {
  return "#memories/" + encodeURIComponent(category) + (recordId ? "/" + encodeURIComponent(recordId) : "");
}

export async function api<T>(path: string, data?: object | Blob): Promise<T> {
  const response = await fetch("/api/" + path, data === undefined ? undefined : {
    method: "POST",
    headers: {"Content-Type": data instanceof Blob ? "audio/wav" : "application/json"},
    body: data instanceof Blob ? data : JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : "This request failed. Please try again.");
  }
  return response.json();
}
