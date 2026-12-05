import * as XLSX from "xlsx";

export const textFields = ["station", "centre", "constituency", "region", "date", "agents", "notes"] as const;
export const countFields = ["cast", "valid", "invalid", "registered", "turnout"] as const;
export type TextField = typeof textFields[number];
export type CountField = typeof countFields[number];
export type ReviewStatus = "Draft" | "Flagged" | "Reviewed";
export type Station = Record<TextField | CountField, string> & { id: string; status: ReviewStatus };
export type Candidate = { id: string; stationId: string; name: string; votes: string };
export type Results = { stations: Station[]; candidates: Candidate[] };
export type Change = { type: "save"; station: Station; candidates: Candidate[] } | { type: "delete"; id: string };
export const storageKey = "eom-photo-analyzer:records";
export const emptyResults: Results = { stations: [], candidates: [] };
export const blankStation = (id: string): Station => ({ id, station: "", centre: "", constituency: "", region: "", date: "", agents: "", notes: "", cast: "", valid: "", invalid: "", registered: "", turnout: "", status: "Draft" });
export function id() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function strings<T extends string>(value: Record<string, unknown>, keys: readonly T[]): value is Record<T, string> & Record<string, unknown> {
  return keys.every((key) => typeof value[key] === "string");
}
function stationRow(value: unknown): value is Station {
  return object(value) && strings(value, ["id", ...textFields, ...countFields]) && Boolean(value.id) &&
    (value.status === "Draft" || value.status === "Flagged" || value.status === "Reviewed");
}
function candidateRow(value: unknown): value is Candidate {
  return object(value) && strings(value, ["id", "stationId", "name", "votes"]) && Boolean(value.id);
}
export function decodeRecords(raw: string | null): Results {
  if (raw === null) return emptyResults;
  const payload: unknown = JSON.parse(raw);
  if (!object(payload) || (payload.version !== undefined && payload.version !== 1)) throw Error("Invalid record format");
  const { stations, candidates } = payload;
  if (!Array.isArray(stations) || !stations.every(stationRow) || !Array.isArray(candidates) || !candidates.every(candidateRow)) throw Error("Invalid record rows");
  const stationIds = new Set(stations.map((row) => row.id));
  if (stationIds.size !== stations.length || new Set(candidates.map((row) => row.id)).size !== candidates.length || candidates.some((row) => !stationIds.has(row.stationId))) throw Error("Invalid record identities");
  return { stations, candidates };
}
export function applyChanges(base: Results, changes: Change[]): Results {
  return changes.reduce<Results>((data, change) => {
    const key = change.type === "save" ? change.station.id : change.id;
    if (change.type === "delete") return { stations: data.stations.filter((s) => s.id !== key), candidates: data.candidates.filter((c) => c.stationId !== key) };
    return {
      stations: data.stations.some((s) => s.id === key) ? data.stations.map((s) => s.id === key ? change.station : s) : [...data.stations, change.station],
      candidates: [...data.candidates.filter((c) => c.stationId !== key), ...change.candidates],
    };
  }, base);
}
export function writeChanges(storage: Storage, changes: Change[]): Results {
  const next = applyChanges(decodeRecords(storage.getItem(storageKey)), changes);
  storage.setItem(storageKey, JSON.stringify({ version: 1, ...next }));
  return next;
}

const normalized = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const wholeCount = (value: string) => /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value));
const turnoutValue = (value: string) => /^\d+(\.\d+)?$/.test(value.trim()) && Number(value) <= 100;
const has = (value: string) => Boolean(value.trim());
export function possibleDuplicate(row: Station, stations: Station[]) {
  const fields = ["station", "region", "constituency", "date"] as const;
  return fields.every((key) => has(row[key])) && stations.some((other) => other.id !== row.id &&
    fields.every((key) => normalized(row[key]) === normalized(other[key])) &&
    (!has(row.centre) || !has(other.centre) || normalized(row.centre) === normalized(other.centre)));
}
export const hasIdentity = (row: Station) => [row.station, row.date, row.region, row.constituency].every(has);
export const candidateRows = (rows: Candidate[]) => rows.filter((r) => has(r.name) || has(r.votes));
export function reviewIssues(row: Station, rows: Candidate[], stations: Station[]) {
  const issues: string[] = [];
  const candidates = candidateRows(rows);
  const requiredCounts = [row.cast, row.valid, row.invalid];
  if (!requiredCounts.every(has)) issues.push("Enter ballots cast, valid votes and invalid votes before marking reviewed.");
  const counts = [...requiredCounts, row.registered, ...candidates.map((c) => c.votes)].filter(has);
  if (counts.some((value) => !wholeCount(value))) issues.push("Vote and voter counts must be nonnegative whole numbers.");
  if (requiredCounts.every(wholeCount) && Number(row.valid) + Number(row.invalid) !== Number(row.cast)) issues.push("Valid plus invalid votes do not equal ballots cast.");
  if (wholeCount(row.registered) && wholeCount(row.cast) && Number(row.cast) > Number(row.registered)) issues.push("Ballots cast exceed registered voters.");
  if (has(row.turnout) && !turnoutValue(row.turnout)) issues.push("Turnout must be a number from 0 to 100.");
  if (candidates.some((c) => !has(c.name) || !has(c.votes))) issues.push("Each candidate row needs a name and vote count.");
  if (new Set(candidates.map((c) => normalized(c.name))).size < candidates.length) issues.push("Candidate names repeat in this entry.");
  if (candidates.length && candidates.every((c) => wholeCount(c.votes)) && wholeCount(row.valid) &&
      candidates.reduce((sum, c) => sum + Number(c.votes), 0) !== Number(row.valid)) issues.push("Candidate votes do not add up to valid votes.");
  if (possibleDuplicate(row, stations)) issues.push("Possible duplicate: a matching station, date and location is already in the queue.");
  return issues;
}
export function exportable(data: Results) {
  return data.stations.filter((s) => s.status === "Reviewed" && hasIdentity(s) && !reviewIssues(s, data.candidates.filter((c) => c.stationId === s.id), data.stations).length);
}
export function makeWorkbook(data: Results) {
  const stations = exportable(data);
  const keys = new Set(stations.map((s) => s.id));
  const wb = XLSX.utils.book_new();
  const stationSheet = XLSX.utils.aoa_to_sheet([
    ["Record ID", "Region", "Constituency", "Polling centre", "Polling station", "Election date", "Ballots cast", "Valid votes", "Invalid votes", "Registered voters", "Reported turnout (%)", "Review status"],
    ...stations.map((s) => [s.id, s.region, s.constituency, s.centre, s.station, s.date, Number(s.cast), Number(s.valid), Number(s.invalid), has(s.registered) ? Number(s.registered) : null, has(s.turnout) ? Number(s.turnout) : null, s.status]),
  ]);
  stationSheet["!cols"] = [30, 22, 24, 24, 24, 16, 14, 14, 14, 20, 24, 16].map((wch) => ({ wch }));
  const candidateSheet = XLSX.utils.aoa_to_sheet([
    ["Record ID", "Candidate", "Votes"],
    ...data.candidates.filter((c) => keys.has(c.stationId)).map((c) => [c.stationId, c.name, Number(c.votes)]),
  ]);
  candidateSheet["!cols"] = [30, 28, 14].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, stationSheet, "Station results");
  XLSX.utils.book_append_sheet(wb, candidateSheet, "Candidate votes");
  return wb;
}
export function downloadResults(data: Results) {
  XLSX.writeFile(makeWorkbook(data), "polling-station-review.xlsx", { bookType: "xlsx" });
}
