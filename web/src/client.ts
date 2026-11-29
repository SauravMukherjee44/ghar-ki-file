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
