import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listModels } from "@/lib/extract";
import type { VisionSettings } from "@/lib/extract";

const buttonWrap = "h-auto min-h-9 whitespace-normal text-left";

export function VisionSettingsPanel({ settings, onChange }: { settings: VisionSettings; onChange: (settings: VisionSettings) => void }) {
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);

  async function check() {
    setBusy(true);
    setError("");
    setChecked(false);
    try {
      const available = await listModels(settings.apiKey);
      setModels(available);
      setChecked(true);
      if (available.length && !available.includes(settings.model)) {
        const preferred = available.find((name) => /flash/i.test(name) && !/lite/i.test(name)) ?? available.find((name) => /flash|pro/i.test(name)) ?? available[0];
        onChange({ ...settings, model: preferred ?? "" });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The key could not be checked.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="vision-settings" className="mb-4 rounded-xl border bg-card p-4 sm:p-5">
      <h2 id="vision-settings" className="text-base font-semibold">Photo reading (optional)</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Reads a result photo with Google Gemini and fills the form for you to check. Leave the key empty to keep working entirely offline.
      </p>
      <p className="mt-2 rounded-md border bg-muted/50 p-3 text-xs">
        <strong className="text-foreground">This sends the photo to Google.</strong> Only the photo you click <em>Read photo</em> on is sent, and only when you click it. Your key is stored in this browser profile and is never sent anywhere except Google. Transcription is frequently wrong on handwriting — every field it fills must be checked against the photo before you mark an entry reviewed.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Google AI Studio API key
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            className="h-auto min-h-9 font-mono"
            value={settings.apiKey}
            onChange={(event) => { onChange({ ...settings, apiKey: event.target.value }); setChecked(false); setError(""); }}
          />
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Model
          {models.length ? (
            <select
              className="h-auto min-h-9 rounded-md border border-control-border bg-transparent px-2 focus-visible:outline-2 focus-visible:outline-offset-2"
              value={settings.model}
              onChange={(event) => onChange({ ...settings, model: event.target.value })}
            >
              {models.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          ) : (
            <Input className="h-auto min-h-9 font-mono" placeholder="Check the key to list models" value={settings.model} onChange={(event) => onChange({ ...settings, model: event.target.value })} />
          )}
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className={buttonWrap} disabled={!settings.apiKey.trim() || busy} onClick={() => void check()}>
          {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
          {busy ? "Checking…" : "Check key and list models"}
        </Button>
        <a className="text-sm underline underline-offset-4" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer noopener">Get a free key</a>
      </div>
      {error && <p role="alert" className="mt-3 rounded-md border bg-card p-3 text-sm">{error}</p>}
      {checked && !error && (
        <p role="status" className="mt-3 flex items-start gap-2 rounded-md border bg-card p-3 text-sm">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Key works. {models.length} model{models.length === 1 ? "" : "s"} available.
        </p>
      )}
    </section>
  );
}
