import type { CountField, TextField } from "@/lib/results-data";

export const settingsKey = "eom-photo-analyzer:vision";
const endpoint = "https://generativelanguage.googleapis.com/v1beta";

export type VisionSettings = { apiKey: string; model: string };
export type ExtractedCandidate = { name: string; votes: string };
export type Extraction = Partial<Record<TextField | CountField, string>> & { candidates: ExtractedCandidate[] };

export const blankSettings: VisionSettings = { apiKey: "", model: "" };

export function loadSettings(storage: Storage): VisionSettings {
  try {
    const raw = storage.getItem(settingsKey);
    if (raw === null) return blankSettings;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return blankSettings;
    const { apiKey, model } = value as Record<string, unknown>;
    return { apiKey: typeof apiKey === "string" ? apiKey : "", model: typeof model === "string" ? model : "" };
  } catch {
    return blankSettings;
  }
}

export function saveSettings(storage: Storage, settings: VisionSettings) {
  storage.setItem(settingsKey, JSON.stringify(settings));
}

/** Reads the API error body Google returns so the user sees the real reason, not "request failed". */
async function describeFailure(response: Response) {
  let detail = "";
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null) {
      const error = (body as Record<string, unknown>).error;
      if (typeof error === "object" && error !== null) {
        const message = (error as Record<string, unknown>).message;
        if (typeof message === "string") detail = message;
      }
    }
  } catch { /* non-JSON error body */ }
  if (response.status === 400 && /API key not valid/i.test(detail)) return "That API key was rejected. Check it in Google AI Studio and paste it again.";
  if (response.status === 403) return detail || "The key is not permitted to use this model.";
  if (response.status === 404) return `This model is not available to your key. Pick another model in Settings.${detail ? ` (${detail})` : ""}`;
  if (response.status === 429) return "Rate limit or daily free-tier quota reached. Wait and try again, or enter counts by hand.";
  if (response.status >= 500) return "Google's API is unavailable right now. Try again shortly.";
  return detail || `The request failed (HTTP ${response.status}).`;
}

/** Lists the models this key can actually call, so model IDs never have to be hardcoded. */
export async function listModels(apiKey: string): Promise<string[]> {
  const response = await fetch(`${endpoint}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
  if (!response.ok) throw Error(await describeFailure(response));
  const body: unknown = await response.json();
  const models = typeof body === "object" && body !== null ? (body as Record<string, unknown>).models : undefined;
  if (!Array.isArray(models)) return [];
  return models
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
    .filter((entry) => {
      const methods = entry.supportedGenerationMethods;
      return !Array.isArray(methods) || methods.includes("generateContent");
    })
    .map((entry) => (typeof entry.name === "string" ? entry.name.replace(/^models\//, "") : ""))
    .filter((name) => Boolean(name) && !/embedding|aqa|imagen|veo|tts/i.test(name))
    .sort();
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      if (comma === -1) reject(Error("The photo could not be read."));
      else resolve(result.slice(comma + 1));
    };
    reader.onerror = () => reject(Error("The photo could not be read."));
    reader.readAsDataURL(file);
  });
}

const instruction = `You are transcribing a photographed polling station result form from The Gambia's Independent Electoral Commission.

Read ONLY what is written on the form. Transcribe handwritten values exactly as they appear. Do not calculate, infer, correct or complete any value. If a value is missing, illegible, crossed out or you are unsure, return an empty string for it — an empty field is always better than a guess.

Return a JSON object with exactly these keys:
- "station": the polling station name (POLLING STATION NAME).
- "centre": the polling centre, if the form names one separately from the station. Otherwise "".
- "constituency": the CONSTITUENCY.
- "region": the ADMINISTRATIVE AREA or region.
- "date": the election date in strict YYYY-MM-DD format. The form may print it as text such as "5TH DECEMBER 2026".
- "cast": total ballots cast. This is usually the ballot tokens issued/used, or total votes counted.
- "valid": total valid votes counted.
- "invalid": total invalid/rejected votes. If the form says "NIL" or "NONE", return "0".
- "registered": registered voters, if shown. Otherwise "".
- "turnout": reported turnout percentage, only if the form states one. Otherwise "".
- "candidates": an array of objects, one per candidate row, each {"name": string, "votes": string}, in the order printed on the form. Include every candidate listed, even those with zero votes.

All counts must be plain digits with no spaces, commas or other characters. Return only the JSON object.`;

const schema = {
  type: "object",
  properties: {
    station: { type: "string" }, centre: { type: "string" }, constituency: { type: "string" },
    region: { type: "string" }, date: { type: "string" }, cast: { type: "string" },
    valid: { type: "string" }, invalid: { type: "string" }, registered: { type: "string" },
    turnout: { type: "string" },
    candidates: { type: "array", items: { type: "object", properties: { name: { type: "string" }, votes: { type: "string" } }, required: ["name", "votes"] } },
  },
  required: ["station", "centre", "constituency", "region", "date", "cast", "valid", "invalid", "registered", "turnout", "candidates"],
};

function requestBody(base64: string, mimeType: string, withSchema: boolean) {
  return {
    contents: [{ role: "user", parts: [{ text: instruction }, { inline_data: { mime_type: mimeType, data: base64 } }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      ...(withSchema ? { responseSchema: schema } : {}),
    },
  };
}

function textFromResponse(body: unknown): string {
  if (typeof body !== "object" || body === null) return "";
  const candidates = (body as Record<string, unknown>).candidates;
  if (!Array.isArray(candidates) || !candidates.length) return "";
  const first = candidates[0];
  if (typeof first !== "object" || first === null) return "";
  const content = (first as Record<string, unknown>).content;
  if (typeof content !== "object" || content === null) return "";
  const parts = (content as Record<string, unknown>).parts;
  if (!Array.isArray(parts)) return "";
  return parts.map((part) => (typeof part === "object" && part !== null && typeof (part as Record<string, unknown>).text === "string" ? (part as Record<string, unknown>).text as string : "")).join("");
}

const digits = (value: unknown) => (typeof value === "string" ? value.replace(/[^\d]/g, "") : "");
const text = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
const decimal = (value: unknown) => {
  const match = typeof value === "string" ? value.replace(/[^\d.]/g, "").match(/^\d+(\.\d+)?/) : null;
  return match ? match[0] : "";
};
const isoDate = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : "");

function normalize(parsed: unknown): Extraction {
  const row = typeof parsed === "object" && parsed !== null ? parsed as Record<string, unknown> : {};
  const rawCandidates = Array.isArray(row.candidates) ? row.candidates : [];
  return {
    station: text(row.station), centre: text(row.centre), constituency: text(row.constituency),
    region: text(row.region), date: isoDate(row.date),
    cast: digits(row.cast), valid: digits(row.valid), invalid: digits(row.invalid),
    registered: digits(row.registered), turnout: decimal(row.turnout),
    candidates: rawCandidates
      .map((entry) => {
        const candidate = typeof entry === "object" && entry !== null ? entry as Record<string, unknown> : {};
        return { name: text(candidate.name), votes: digits(candidate.votes) };
      })
      .filter((candidate) => candidate.name || candidate.votes),
  };
}

/** Sends one photo to Gemini and returns the transcribed fields. Every value still needs human confirmation. */
export async function extractFromPhoto(file: File, { apiKey, model }: VisionSettings): Promise<Extraction> {
  if (!apiKey) throw Error("Add a Google AI Studio API key in Settings first.");
  if (!model) throw Error("Choose a model in Settings first.");
  const base64 = await toBase64(file);
  const url = `${endpoint}/models/${encodeURIComponent(model)}:generateContent`;
  const headers = { "content-type": "application/json", "x-goog-api-key": apiKey };

  let response = await fetch(url, { method: "POST", headers, body: JSON.stringify(requestBody(base64, file.type, true)) });
  // Older and newer API revisions disagree on responseSchema; retry with the prompt alone.
  if (response.status === 400) {
    response = await fetch(url, { method: "POST", headers, body: JSON.stringify(requestBody(base64, file.type, false)) });
  }
  if (!response.ok) throw Error(await describeFailure(response));

  const raw = textFromResponse(await response.json()).trim();
  if (!raw) throw Error("The model returned nothing to transcribe. Try a sharper or better-lit photo.");
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let parsed: unknown;
  try { parsed = JSON.parse(cleaned); }
  catch { throw Error("The model's reply could not be read as results. Try again, or enter the counts by hand."); }
  return normalize(parsed);
}
