// A model ID typed by hand (#1644, docs/assistant/model-config.md "Typing a model ID"): the hub's proto.ValidModelID, the
// rule the hub, the manager and the node hold every model to, so the page says why before the hub refuses. A letter or
// digit first (or `~` and then one: a gateway's "latest" alias), then only letters, digits and `. _ - / : @ [ ]`, at
// most 256 bytes. The apps' twin is apple/Shared/ModelID.swift; both are tested on the server's cases.

/** proto.MaxModelIDLen, in UTF-8 bytes (what the hub counts). */
export const MAX_MODEL_ID_LEN = 256;

/** The hub takes a typed ID where its lists lack it: an older one dropped an unlisted pick for the Persona chat's next
 *  message without a word, so that menu offers "Other model…" only with it. */
export const TYPED_MODELS_FEATURE = "typed_models";

/** Why an ID breaks the rule: the first thing wrong, read left to right. */
export type ModelIdProblem =
  | { kind: "empty" }
  | { kind: "start" }
  | { kind: "space" }
  | { kind: "control" }
  | { kind: "character"; char: string }
  | { kind: "too_long" };

const alnum = (c: number) => (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39);
const PUNCTUATION = new Set([..."._-/:@[]"].map((c) => c.charCodeAt(0)));

/** What is wrong with `id` as it is (nothing trimmed); null: the hub takes it. Bytes, as the hub counts them. */
export function modelIdProblem(id: string): ModelIdProblem | null {
  const bytes = new TextEncoder().encode(id);
  if (!bytes.length) return { kind: "empty" };
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (alnum(c)) continue;
    if (i === 0 && c === 0x7e && bytes.length > 1 && alnum(bytes[1])) continue; // ~ and then a letter or digit
    if (i > 0 && PUNCTUATION.has(c)) continue;
    if (c === 0x20 || c === 0x09) return { kind: "space" };
    if (c < 0x20 || c === 0x7f) return { kind: "control" };
    if (i === 0) return { kind: "start" };
    // every byte before it is ASCII, so it starts the i-th character
    return { kind: "character", char: [...id.slice(i)][0] ?? "" };
  }
  return bytes.length > MAX_MODEL_ID_LEN ? { kind: "too_long" } : null;
}

export const validModelId = (id: string) => modelIdProblem(id) === null;

/** What a field holds as an ID: the spaces and line breaks around it dropped (a pasted ID often ends in one). */
export const cleanModelId = (text: string) => text.trim();

export interface ModelIdSuggestionCandidate {
  id: string;
  name?: string;
}

const hyphenateSlugKey = (text: string) =>
  text.trim().toLowerCase().split(/\s+/).filter(Boolean).join("-");

/** Suggests a valid model ID when `raw` looks like a display name or has outer whitespace (e.g. "GPT-6.2 Sol" -> "gpt-6.2-sol"). */
export function suggestModelId(raw: string, models: ReadonlyArray<ModelIdSuggestionCandidate> = []): string | null {
  if (!raw || validModelId(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  for (const m of models) {
    const id = m.id?.trim();
    if (!id || !validModelId(id)) continue;
    const name = m.name?.trim();
    if (id.toLowerCase() === lower || (name && name.toLowerCase() === lower)) return id;
  }
  const key = hyphenateSlugKey(trimmed);
  if (key) {
    for (const m of models) {
      const id = m.id?.trim();
      if (!id || !validModelId(id)) continue;
      const name = m.name?.trim();
      if (id.toLowerCase() === key || (name && hyphenateSlugKey(name) === key)) return id;
    }
  }
  if (validModelId(trimmed)) return trimmed;
  return key && key !== trimmed && validModelId(key) ? key : null;
}
