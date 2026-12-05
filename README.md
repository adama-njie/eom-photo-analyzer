# Polling Station Results Review

This is an independent, browser-local copy for manually transcribing and reviewing polling station result photos. No sign-in, account, hosted app connection, or network access is needed at runtime. The archive contains no photos or existing records.

## Use it online

The app is deployed as a static site and runs entirely in your browser. Open the
published URL in current Microsoft Edge, Google Chrome or Safari. There is no
sign-in and no server-side storage: photos, drafts and saved records never leave
your device.

Saved records are tied to that browser profile **and** that exact URL. Use the
same browser and URL each time, and export to Excel regularly — clearing site
data or switching browsers or devices loses the records. The local copy below and
the online copy keep separate records; neither syncs to the other.

## Reading photos automatically (optional)

The app can send a result photo to Google Gemini and fill the form from it, so you
check and correct values instead of typing every one. This is **off until you add a
key**, and the app works fully without it.

1. Get a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. In the app, click **Settings**, paste the key, then **Check key and list models**.
   The app lists the models your key can actually use and picks a sensible default;
   change it from the dropdown if you want.
3. Open an entry with a photo and click **Read photo**.

Fields it filled are **highlighted amber and are unconfirmed**. Editing a field clears
its highlight. The existing review checks still apply, so an entry whose valid and
invalid votes do not add up to ballots cast, or whose candidate votes do not sum to the
valid total, cannot be marked reviewed — these catch many misreads automatically.

**Transcription of handwriting is frequently wrong.** Treat every filled value as a
suggestion to verify against the photo, never as a result. The **I compared this entry
with the original photo** checkbox is cleared whenever anything changes, so each entry
is confirmed by you before it can be exported.

### What this sends, and where

Only the photo you press **Read photo** on is sent, only at that moment, and only to
`generativelanguage.googleapis.com`. Nothing else leaves your device: records, drafts,
notes and polling-agent names are never transmitted. Your API key is kept in this
browser profile and is sent only to Google.

Both the local server and the hosted build set a Content Security Policy that permits
connections to Google's API endpoint and nothing else, so the page cannot contact any
other host even if its code were tampered with.

Usage counts against your Google account's quota. Check your current free-tier limits at
[ai.google.dev/gemini-api/docs/rate-limits](https://ai.google.dev/gemini-api/docs/rate-limits).

## Run it locally instead

### Windows: extract into your existing folder

Open PowerShell. Replace `$folder` and `$zip` with the actual paths. Extract **the archive contents** into `eom-photo-analyzer` (the ZIP has no enclosing folder). If files with these names are already there, back them up and resolve any conflicts before proceeding.

```powershell
$zip = "$HOME\Downloads\eom-photo-analyzer.zip"
$folder = "C:\path\to\eom-photo-analyzer"
Expand-Archive -LiteralPath $zip -DestinationPath $folder
Set-Location -LiteralPath $folder
```

## Run the included build (no npm install)

With Node.js 22.12 or newer installed, run `node .\serve.mjs` in that PowerShell window. Open **http://127.0.0.1:4173/** in current Microsoft Edge or Google Chrome. Leave PowerShell open while working; press **Ctrl+C** to stop the server. Open the URL, not `dist\index.html` directly. The server binds only to this computer. If port 4173 is busy, stop the process using it before starting the app.

## Edit or rebuild the source

The React/TypeScript source is in `src\`; the prebuilt copy is in `dist\`. Running the commands below for the first time needs access to the public npm registry. Using `npm.cmd` works in PowerShell without changing the script execution policy.

```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd run dev
```

The development server uses the same **http://127.0.0.1:4173/** address; stop the prebuilt server before starting it. To replace the bundled build, stop the development server, run `npm.cmd run build`, then restart `node .\serve.mjs`.

## Review and export

1. Use **Add photos** for individual files, **Choose folder** for a local folder, or **New entry** to start manually. Supported photos: JPEG, PNG or WebP, up to 12 MB each and 24 open at once. Select an entry from the queue to view its original photo; you can zoom or attach/replace a photo.
2. Enter the station details, counts and any candidate votes by hand. This copy does not do OCR. Save drafts or flag unclear entries with **Save for later**.
3. Clear review warnings, compare with the displayed photo, check **I compared this entry with the original photo**, and choose **Save as reviewed**. Review requires station, region, constituency and date, along with consistent counts; possible duplicates block review.
4. **Export Excel** downloads `polling-station-review.xlsx` with **Station results** and **Candidate votes** sheets. Only eligible reviewed entries are included; photos, names of polling agents, and notes are excluded.

### What stays local

The archive and the app do not transfer existing records from any hosted copy. Saved records are tied to this browser profile and this exact address: use the same browser profile and URL each time. Anyone using that profile can see them; private browsing, clearing site data, or changing the address may remove or hide them. Photos and unsaved edits are session-only and are lost on page reload or close. Keep the originals so you can reattach them. Export work regularly; Excel is not a complete app backup and there is no import or sync.
