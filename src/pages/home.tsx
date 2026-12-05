import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { AlertTriangle, Download, FileImage, FolderOpen, ImagePlus, Inbox, Loader2, Plus, ScanText, Search, Settings2, Trash2, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LiveStatus } from "@/components/live-status";
import { VisionSettingsPanel } from "@/components/vision-settings";
import { useConfirm } from "@/hooks/use-confirm";
import {
  applyChanges, blankStation, candidateRows, countFields, decodeRecords, downloadResults, emptyResults,
  exportable, hasIdentity, id, possibleDuplicate, reviewIssues, storageKey, textFields, writeChanges,
} from "@/lib/results-data";
import { extractFromPhoto, loadSettings, saveSettings } from "@/lib/extract";
import type { VisionSettings } from "@/lib/extract";
import type { Candidate, Change, CountField, Results, ReviewStatus, Station, TextField } from "@/lib/results-data";

const geography: [TextField, string][] = [["station", "Polling station"], ["centre", "Polling centre"], ["constituency", "Constituency"], ["region", "Region"], ["date", "Election date"]];
const counts: [CountField, string][] = [["cast", "Ballots cast"], ["valid", "Valid votes"], ["invalid", "Invalid votes"], ["registered", "Registered voters"], ["turnout", "Reported turnout (%)"]];
const tones: Record<ReviewStatus | "Duplicate", string> = {
  Draft: "bg-muted text-foreground",
  Flagged: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  Duplicate: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  Reviewed: "bg-emerald-100 text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100",
};
const unableToRead = "Saved records couldn’t be loaded. Existing browser data hasn’t been replaced.";
const unableToSave = "Changes couldn’t be saved in this browser. Keep this page open to avoid losing them.";
const uploadTypes = "image/jpeg,image/png,image/webp";
const fileLimit = 24;
const buttonWrap = "h-auto min-h-9 whitespace-normal text-left";
const panelHeading = "border-b px-4 py-3.5 text-base font-semibold sm:px-5";
type Photos = Record<string, File>;

function restore(): { data: Results; warning: string } {
  try { return { data: decodeRecords(window.localStorage.getItem(storageKey)), warning: "" }; }
  catch { return { data: emptyResults, warning: unableToRead }; }
}

function Evidence({ photo, onDisplayed }: { photo?: File; onDisplayed: (photo: File | null) => void }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    if (!photo) return;
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === "string") setImage(reader.result); };
    reader.onerror = () => setFailed(true);
    reader.readAsDataURL(photo);
    return () => { if (reader.readyState === FileReader.LOADING) reader.abort(); };
  }, [photo]);
  if (!photo) return (
    <figure className="grid min-h-64 place-items-center gap-3 p-5 text-center sm:min-h-80">
      <div>
        <svg className="mx-auto mb-5 w-36 max-w-full text-muted-foreground" viewBox="0 0 180 190" fill="none" role="img" aria-labelledby="sheet-title sheet-desc">
          <title id="sheet-title">Polling station tally sheet</title><desc id="sheet-desc">An unfilled schematic with a station header, candidate rows and a total line. It is not a result photo.</desc>
          <path d="M45 5h64l31 31v146H39V5h6Z" stroke="currentColor" strokeWidth="2" />
          <path d="M109 5v32h31M54 51h69M54 64h49M54 78h60M54 94h71v47H54zM54 110h71M54 125h71M101 94v47M54 157h71M103 168h21" stroke="currentColor" strokeWidth="2" />
          <path d="M28 20H13v23M152 20h15v23M28 175H13v-23M152 175h15v-23" stroke="currentColor" strokeWidth="2" />
        </svg>
        <figcaption className="text-sm font-medium">No result photo attached</figcaption>
      </div>
    </figure>
  );
  return <div className="min-w-0 p-3 sm:p-4">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 break-all text-sm font-medium">{photo.name}</p>
      {image && !failed && <Button type="button" variant="outline" className={buttonWrap} onClick={() => setZoom((current) => current === 200 ? 100 : current + 50)}><ZoomIn aria-hidden="true" />Zoom: {zoom}%</Button>}
    </div>
    {failed ? <p role="alert" className="rounded-md border bg-card p-4 text-sm">This image could not be displayed. Attach a readable JPEG, PNG or WebP photo.</p> : image ? (
      <div role="region" aria-label="Result photo preview" tabIndex={0} className="max-h-[65vh] overflow-auto rounded-md border bg-card focus-visible:outline-2 focus-visible:outline-offset-2">
        <img src={image} alt={`Original polling station result photo: ${photo.name}`} onLoad={() => onDisplayed(photo)} onError={() => { setFailed(true); onDisplayed(null); }} className="block max-w-none" style={{ width: `${zoom}%` }} />
      </div>
    ) : <p className="p-4 text-sm" role="status">Opening photo…</p>}
  </div>;
}

export function HomePage() {
  const [stored, setStored] = useState(restore);
  const pending = useRef<Change[]>([]);
  const [active, setActive] = useState<Station | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [photos, setPhotos] = useState<Photos>({});
  const [photoVersion, setPhotoVersion] = useState(0);
  const [displayedPhoto, setDisplayedPhoto] = useState<File | null>(null);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [feedback, setFeedback] = useState("");
  const [dirty, setDirty] = useState(false);
  const [compared, setCompared] = useState(false);
  const [unclear, setUnclear] = useState(false);
  const [settings, setSettings] = useState<VisionSettings>(() => loadSettings(window.localStorage));
  const [showSettings, setShowSettings] = useState(false);
  const [reading, setReading] = useState(false);
  const [autofilled, setAutofilled] = useState<Set<string>>(new Set());
  const actionCount = useRef(0);
  const upload = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const attach = useRef<HTMLInputElement>(null);
  const newEntry = useRef<HTMLButtonElement>(null);
  const stationInput = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const data = stored.data;
  const photo = active ? photos[active.id] : undefined;
  const exportRows = exportable(data).length;
  const issues = active ? reviewIssues(active, candidates, data.stations) : [];
  const canSave = Boolean(active && (photo || active.station.trim()));
  const photoReady = Boolean(photo && photo === displayedPhoto);
  const canReview = Boolean(active && hasIdentity(active) && photoReady && compared && !unclear && issues.length === 0);

  useEffect(() => {
    folder.current?.setAttribute("webkitdirectory", "");
    function sync(event: StorageEvent) {
      if (event.key !== null && event.key !== storageKey) return;
      const state = restore();
      if (state.warning) setStored((old) => ({ ...old, warning: state.warning }));
      else setStored({ data: applyChanges(state.data, pending.current), warning: pending.current.length ? unableToSave : "" });
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function announce(text: string) {
    actionCount.current += 1;
    setFeedback(`${text} Action ${actionCount.current}.`);
  }
  function commit(change: Change) {
    const changes = [...pending.current, change];
    try {
      const next = writeChanges(window.localStorage, changes);
      pending.current = [];
      setStored({ data: next, warning: "" });
      return true;
    } catch {
      pending.current = changes;
      setStored((current) => ({ data: applyChanges(current.data, [change]), warning: current.warning.startsWith(unableToRead) ? `${unableToRead} ${unableToSave}` : unableToSave }));
      setMessage("");
      return false;
    }
  }
  function openEntry(row: Station) {
    setActive(row);
    setCandidates(data.candidates.filter((c) => c.stationId === row.id));
    setDirty(false);
    setCompared(false);
    setUnclear(row.status === "Flagged");
    setAutofilled(new Set());
    setMessage("");
    requestAnimationFrame(() => stationInput.current?.focus());
  }
  async function selectEntry(row: Station) {
    if (active?.id === row.id) { stationInput.current?.focus(); return; }
    if (dirty && !await confirm({ title: "Discard unsaved edits?", description: "The last saved entry will remain unchanged.", confirmLabel: "Discard edits", destructive: true })) return;
    openEntry(row);
  }
  function pickImages(event: ChangeEvent<HTMLInputElement>, addToEntry = false) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    const available = fileLimit - Object.keys(photos).length + (addToEntry && photo ? 1 : 0);
    const accepted = files.filter((file) => uploadTypes.split(",").includes(file.type) && file.size > 0 && file.size <= 12 * 1024 * 1024).slice(0, Math.max(0, available));
    if (!accepted.length) {
      setMessage(available <= 0 ? "The session limit is 24 photos. Remove a photo before adding another." : "Choose a JPEG, PNG or WebP photo no larger than 12 MB.");
      return;
    }
    const additions = Object.fromEntries(accepted.map((file) => [addToEntry && active ? active.id : id(), file]));
    setPhotos((previous) => ({ ...previous, ...additions }));
    if (addToEntry) {
      setPhotoVersion((value) => value + 1);
      setDisplayedPhoto(null);
      setCompared(false);
    }
    else if (!active) {
      const first = Object.keys(additions)[0];
      if (first) openEntry(blankStation(first));
    }
    const skipped = files.length - accepted.length;
    const count = accepted.length;
    const text = `${count} ${count === 1 ? "photo added" : "photos added"}.${skipped ? ` ${skipped} skipped (format, size or session limit).` : ""}`;
    setMessage(text);
    announce(text);
  }
  function field(key: TextField | CountField, value: string) {
    setActive((previous) => previous ? { ...previous, [key]: value } : null);
    setAutofilled((previous) => { if (!previous.has(key)) return previous; const next = new Set(previous); next.delete(key); return next; });
    setCompared(false);
    setDirty(true);
  }
  function updateCandidates(update: (rows: Candidate[]) => Candidate[]) {
    setCandidates(update);
    setCompared(false);
    setDirty(true);
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !canSave) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const wantsReview = submitter?.getAttribute("value") === "review";
    if (wantsReview && !canReview) return;
    const status: ReviewStatus = wantsReview ? "Reviewed" : unclear || (hasIdentity(active) && issues.some((issue) => !issue.startsWith("Enter ballots"))) ? "Flagged" : "Draft";
    const station = { ...active, status };
    const rows = candidateRows(candidates).map((row) => ({ ...row, name: row.name.trim(), votes: row.votes.trim() }));
    if (wantsReview) requestAnimationFrame(() => stationInput.current?.focus());
    const saved = commit({ type: "save", station, candidates: rows });
    setActive(station);
    setDirty(false);
    setCompared(false);
    if (saved) {
      setMessage(`Saved as ${status.toLowerCase()}.`);
      announce(`Saved as ${status.toLowerCase()}.`);
    }
  }
  async function remove() {
    if (!active) return;
    const saved = data.stations.some((row) => row.id === active.id);
    const key = active.id;
    if (!await confirm({ title: saved ? "Delete this entry?" : "Remove this item?", description: "This removes the entry and any attached photo from this app.", confirmLabel: saved ? "Delete entry" : "Remove item", destructive: true })) return;
    const ok = !saved || commit({ type: "delete", id: key });
    setPhotos((previous) => Object.fromEntries(Object.entries(previous).filter(([photoId]) => photoId !== key)));
    setActive(null);
    setDirty(false);
    setMessage(ok ? (saved ? "Entry deleted." : "Item removed.") : "");
    if (ok) announce(saved ? "Entry deleted." : "Item removed.");
    requestAnimationFrame(() => newEntry.current?.focus());
  }
  function changeSettings(next: VisionSettings) {
    setSettings(next);
    try { saveSettings(window.localStorage, next); } catch { setMessage("Settings couldn’t be saved in this browser."); }
  }
  async function readPhoto() {
    if (!active || !photo || reading) return;
    setReading(true);
    setMessage("");
    try {
      const result = await extractFromPhoto(photo, settings);
      const keys = [...textFields, ...countFields] as (TextField | CountField)[];
      const filled = keys.filter((key) => Boolean(result[key]));
      setActive((previous) => previous ? { ...previous, ...Object.fromEntries(filled.map((key) => [key, result[key] as string])) } : previous);
      if (result.candidates.length) setCandidates(result.candidates.map((row) => ({ id: id(), stationId: active.id, name: row.name, votes: row.votes })));
      setAutofilled(new Set<string>(filled));
      setCompared(false);
      setDirty(true);
      const count = filled.length + result.candidates.length;
      const text = count
        ? `Read ${filled.length} field${filled.length === 1 ? "" : "s"} and ${result.candidates.length} candidate row${result.candidates.length === 1 ? "" : "s"} from the photo. Check every value against the photo before marking reviewed.`
        : "Nothing could be read from this photo. Enter the counts by hand.";
      setMessage(text);
      announce(text);
    } catch (failure) {
      const text = failure instanceof Error ? failure.message : "The photo could not be read.";
      setMessage(text);
      announce(text);
    } finally {
      setReading(false);
    }
  }
  function exportFile() {
    if (!exportRows) return;
    try { downloadResults(data); setMessage("Excel download requested."); announce("Excel download requested."); }
    catch { setMessage("The Excel file couldn’t be generated. Try exporting again."); }
  }

  const records = [...data.stations, ...Object.keys(photos).filter((key) => !data.stations.some((row) => row.id === key)).map(blankStation)];
  const visible = records.filter((row) => [row.station, row.centre, row.region, row.constituency, row.date, row.status, photos[row.id]?.name].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const status = active?.status;
  const described = "review-rules";
  return (
    <div className="mx-auto w-full max-w-[100rem] px-3 pb-10 pt-5 sm:px-8 sm:pt-7">
      <LiveStatus>{feedback}</LiveStatus>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">Results review desk</h1><p className="mt-1 text-sm text-muted-foreground">Unofficial observer records. Excel includes reviewed entries only.</p></div>
        <Button type="button" className={buttonWrap} variant="outline" disabled={!exportRows} onClick={exportFile}><Download aria-hidden="true" />Export Excel ({exportRows})</Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="file" ref={upload} hidden aria-label="Choose photo files" multiple accept={uploadTypes} onChange={pickImages} />
        <input type="file" ref={folder} hidden aria-label="Choose local photo folder" multiple onChange={pickImages} />
        <input type="file" ref={attach} hidden aria-label="Choose an original photo" accept={uploadTypes} onChange={(event) => pickImages(event, true)} />
        <Button type="button" onClick={() => upload.current?.click()} className={buttonWrap}><ImagePlus aria-hidden="true" />Add photos</Button>
        <Button type="button" onClick={() => folder.current?.click()} variant="outline" className={buttonWrap}><FolderOpen aria-hidden="true" />Choose folder</Button>
        <Button ref={newEntry} type="button" onClick={() => void selectEntry(blankStation(id()))} variant="outline" className={buttonWrap}><Plus aria-hidden="true" />New entry</Button>
        <Button type="button" onClick={() => setShowSettings((open) => !open)} variant="ghost" className={buttonWrap} aria-expanded={showSettings} aria-controls="vision-settings-panel"><Settings2 aria-hidden="true" />Settings</Button>
      </div>
      {showSettings && <div id="vision-settings-panel"><VisionSettingsPanel settings={settings} onChange={changeSettings} /></div>}
      <p className="mb-4 text-xs text-muted-foreground"><strong className="text-foreground">Stored in this browser.</strong> Entries aren’t shared or synced across devices. Anyone using this browser profile can see them, and clearing browser data removes them. Photos stay open only for this session; keep the originals.</p>
      {stored.warning && <p role="alert" className="mb-4 flex items-start gap-2 rounded-md border bg-card p-3 text-sm"><AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{stored.warning}</p>}
      {message && <p className="mb-4 rounded-md border bg-card px-3 py-2 text-sm" data-feedback="action">{message}</p>}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(11rem,0.65fr)_minmax(0,1.15fr)_minmax(20rem,1.2fr)] xl:gap-4">
        <section aria-labelledby="queue" className="min-w-0 rounded-xl border bg-card">
          <h2 id="queue" className={panelHeading}>Station queue <span className="ml-1 font-mono text-xs text-muted-foreground">{records.length}</span></h2>
          {records.length ? <>
            <div className="p-3"><label htmlFor="station-search" className="mb-1 flex items-center gap-1.5 text-xs font-medium"><Search aria-hidden="true" size={14} />Find entries</label><Input id="station-search" type="search" className="h-auto min-h-9" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            {visible.length ? <ul className="divide-y border-t">{visible.map((row) => {
              const label = row.station || photos[row.id]?.name || "Untitled entry";
              const badge = possibleDuplicate(row, data.stations) ? "Duplicate" : row.status;
              return <li key={row.id}>
                <button type="button" aria-current={active?.id === row.id ? "true" : undefined} onClick={() => void selectEntry(row)} className="flex w-full flex-col items-start gap-1.5 border-l-3 border-transparent px-3 py-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-3px] aria-current:border-primary aria-current:bg-muted">
                  <span className="w-full break-words text-sm font-semibold">{label}</span>
                  {(row.constituency || row.region) && <span className="w-full break-words text-xs text-muted-foreground">{[row.constituency, row.region].filter(Boolean).join(" · ")}</span>}
                  <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${tones[badge]}`}>{badge === "Duplicate" ? "Possible duplicate" : badge}</span>
                </button>
              </li>;
            })}</ul> : <div className="p-4 text-sm"><Search aria-hidden="true" className="mb-2 size-5" /><p>No matching entries.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => setSearch("")}>Clear search</Button></div>}
          </> : <div className="space-y-2 p-4 text-sm"><Inbox aria-hidden="true" className="size-5" /><p>No stations in the queue.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => void selectEntry(blankStation(id()))}>Create an entry</Button></div>}
        </section>
        <section aria-labelledby="evidence" className="min-w-0 rounded-xl border bg-muted/50">
          <h2 id="evidence" className={panelHeading}>Original photo</h2>
          <Evidence key={`${active?.id ?? "empty"}:${photoVersion}`} photo={photo} onDisplayed={setDisplayedPhoto} />
          <div className="flex flex-wrap gap-2 border-t px-4 py-3">
            <Button type="button" className={buttonWrap} variant="outline" onClick={() => (active ? attach : upload).current?.click()}><FileImage aria-hidden="true" />{active ? (photo ? "Replace photo" : "Attach photo") : "Choose a photo"}</Button>
            {settings.apiKey.trim() && settings.model.trim() && <Button type="button" className={buttonWrap} disabled={!photo || reading} onClick={() => void readPhoto()}>{reading ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ScanText aria-hidden="true" />}{reading ? "Reading photo…" : "Read photo"}</Button>}
          </div>
        </section>
        <section aria-labelledby="entry" className="min-w-0 rounded-xl border bg-card">
          <h2 id="entry" className={`${panelHeading} flex flex-wrap items-center gap-2`}>Station entry {status && <span className={`rounded-sm px-2 py-0.5 text-xs font-medium ${tones[status]}`}>{status}</span>}</h2>
          {!active ? <div className="space-y-2 p-5 text-sm"><FileImage aria-hidden="true" className="size-5" /><p>No entry open.</p><Button type="button" variant="link" className="h-auto px-0" onClick={() => upload.current?.click()}>Add a photo to review</Button></div> : (
            <form className="space-y-4 p-4 sm:p-5" onSubmit={save}>
              <fieldset className="grid min-w-0 gap-2.5 min-[380px]:grid-cols-2">
                <legend className="mb-2 text-sm font-semibold">Station details</legend>
                {geography.map(([key, label]) => <label key={key} className="grid min-w-0 gap-1 text-sm font-medium">{label}<Input ref={key === "station" ? stationInput : undefined} className={`h-auto min-h-9${autofilled.has(key) ? " border-amber-500 bg-amber-50 dark:bg-amber-950/40" : ""}`} type={key === "date" ? "date" : "text"} aria-describedby={described} value={active[key]} onChange={(event) => field(key, event.target.value)} /></label>)}
              </fieldset>
              <fieldset className="grid min-w-0 gap-2.5 border-t pt-2 min-[380px]:grid-cols-2">
                <legend className="pr-2 text-sm font-semibold">Reported counts</legend>
                {counts.map(([key, label]) => <label key={key} className="grid min-w-0 gap-1 text-sm font-medium">{label}<Input inputMode={key === "turnout" ? "decimal" : "numeric"} className={`h-auto min-h-9${autofilled.has(key) ? " border-amber-500 bg-amber-50 dark:bg-amber-950/40" : ""}`} aria-describedby={described} value={active[key]} onChange={(event) => field(key, event.target.value)} /></label>)}
              </fieldset>
              <fieldset className="min-w-0 space-y-2 border-t pt-2">
                <legend className="pr-2 text-sm font-semibold">Candidate votes</legend>
                {candidates.map((candidate, index) => <div key={candidate.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)_auto] items-end gap-1.5">
                  <label className="grid min-w-0 gap-1 text-xs font-medium">Candidate {index + 1}<Input className="h-auto min-h-9 px-2" value={candidate.name} onChange={(event) => updateCandidates((rows) => rows.map((row) => row.id === candidate.id ? { ...row, name: event.target.value } : row))} /></label>
                  <label className="grid min-w-0 gap-1 text-xs font-medium">Votes <span className="sr-only">for candidate {index + 1}</span><Input className="h-auto min-h-9 px-2" inputMode="numeric" value={candidate.votes} onChange={(event) => updateCandidates((rows) => rows.map((row) => row.id === candidate.id ? { ...row, votes: event.target.value } : row))} /></label>
                  <Button type="button" size="icon" variant="outline" aria-label={`Remove candidate row ${index + 1}`} onClick={() => { updateCandidates((rows) => rows.filter((row) => row.id !== candidate.id)); document.getElementById("add-candidate")?.focus(); }}><Trash2 aria-hidden="true" /></Button>
                </div>)}
                <Button id="add-candidate" type="button" variant="outline" className={buttonWrap} onClick={() => updateCandidates((rows) => [...rows, { id: id(), stationId: active.id, name: "", votes: "" }])}><Plus aria-hidden="true" />Add candidate</Button>
              </fieldset>
              <fieldset className="min-w-0 space-y-2 border-t pt-2">
                <legend className="pr-2 text-sm font-semibold">Details excluded from Excel</legend>
                <label className="grid gap-1 text-sm font-medium">Polling-agent names<Input className="h-auto min-h-9" value={active.agents} onChange={(event) => field("agents", event.target.value)} /></label>
                <label className="grid gap-1 text-sm font-medium">Review notes<textarea className="min-h-16 w-full rounded-md border border-control-border bg-transparent p-2 focus-visible:outline-2 focus-visible:outline-offset-2" value={active.notes} onChange={(event) => field("notes", event.target.value)} /></label>
              </fieldset>
              <div id={described} className="space-y-2 rounded-md border bg-muted/50 p-3 text-sm">
                {autofilled.size > 0 && <p className="font-medium">Highlighted fields were read from the photo by Gemini and are unconfirmed. Check each one against the photo; editing a field clears its highlight.</p>}
                {!canSave && <p>Add a photo or enter a polling station to save.</p>}
                {!hasIdentity(active) && <p>Review requires a station, constituency, region and date.</p>}
                {!photo && <p>Attach the original photo before marking reviewed.</p>}
                {issues.length > 0 && <ul className="list-disc space-y-1 pl-4">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2" checked={unclear} onChange={(event) => { setUnclear(event.target.checked); setDirty(true); }} />Flag unclear or conflicting information</label>
                <label className="flex items-start gap-2"><input type="checkbox" className="mt-1 size-4 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2" checked={compared} disabled={!photoReady} onChange={(event) => setCompared(event.target.checked)} />I compared this entry with the original photo</label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" variant="outline" className={buttonWrap} disabled={!canSave}>Save for later</Button>
                <Button type="submit" value="review" className={buttonWrap} disabled={!canReview}>Save as reviewed</Button>
                <Button type="button" variant="ghost" className={buttonWrap} onClick={() => void remove()}><Trash2 aria-hidden="true" />{data.stations.some((row) => row.id === active.id) ? "Delete entry" : "Remove item"}</Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
