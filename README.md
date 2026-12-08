# Migraine Tracker

A personal migraine tracking web app hosted on GitHub Pages. All health data is stored in your own Google Drive — nothing is ever sent to any server.

## Features

### Log by messaging Claude
- Tell Claude (claude.ai, desktop or mobile) things like *"migraine started an hour ago, pain 7, behind my left eye"*, *"pain's down to 4, the ice pack helped"* or *"it's over"*, and it lands in the tracker. No API key and no server.
- How it works: the app keeps a Google Sheet, **Migraine Tracker Inbox**, in `MigraineTracker/`. Claude appends a row to its **Inbox** tab using the Google Sheets connector; the app imports new rows on sign-in and whenever it comes back to the foreground, then writes `Imported` or the error into the row's Status column.
  - Before logging, Claude asks in one short message for anything you left out. For a new attack: start time, pain level, where it hurts, type, symptoms, warning signs, likely triggers, and what you've taken. Check-ins, endings and past attacks have shorter lists. Answer "skip" for anything, or "just log it".
  - A shared sheet is needed because the app's `drive.file` permission only sees files the app created, and Claude's Drive connector can't modify files it didn't create.
  - The **How to log** tab is rewritten on every sign-in with the instructions and every valid id (zones, types, symptoms, warning signs, triggers, treatments, including custom items). Plain words work too and are mapped to built-in items or added as custom items.
- Setup (Settings → *Log by messaging Claude*):
  1. Connect Google Drive and Google Sheets in Claude (Settings → Connectors).
  2. Copy the instruction shown in Settings into Claude's custom instructions or a Claude Project.
  3. Enable the **Google Sheets API** in the app's Google Cloud project (see Setup below).
- Entries are imported when the app is next opened, so the app doesn't need to be running when you message Claude. A failed row can be fixed in the sheet and retried by clearing its Status.

### Speak or type in the app
- A **Quick log** sheet (top bar, mobile button, or the dashboard bar) accepts speech (browser speech recognition) or typed text in the same style, understood entirely on your device.
- Everything is shown on a **review screen** (intent, pain, times, zones, symptoms, treatments) before it is saved.

### Dashboard
- Active-attack card with elapsed time, current pain, current zones, and Check in / End actions
- Stats: attacks this month, headache days in the last 30, average pain, average duration, headache-free days
- Recent attacks list with pain colors and zone summaries

### Incident logging
- **Attack types**: Migraine, Thunderclap, Thunderclap Precursor, Tension, Cluster, Sinus, Cervicogenic, Hemiplegic, Vestibular, plus custom types
- **Time range**: editable start/end for retroactive entry; leave end blank for an ongoing attack
- **Pain level and treatments** on the attack itself (with effectiveness); peak pain is the highest of this and every check-in
- **Pain map**: front and back head diagrams whose zones were re-traced from the artwork so outlines line up with the drawing
  - Front: forehead, temple, eye, cheek, jaw (each left/right), nose, mouth, neck. Back: crown, occipital (base of skull), neck (each left/right)
  - Anatomical naming: on the front view the viewer's right is the patient's **left**
  - Keyboard accessible; draggable precise pins (double-tap to remove)
  - Older data is migrated automatically on load (`zoneSchema: 2`); retired side-view data is preserved
- **How it moved**: each check-in records its own zones, and the log view shows a timeline of where the pain was over the attack
- Warning signs, symptoms, triggers, affected activities (predefined + custom, add inline), notes, optional GPS

### Check-ins
- Pain level (1–10), "Where does it hurt now?" map pre-filled from the previous check-in
- Symptoms, treatments with effectiveness (Helped / A little / Didn't help / Unsure), note
- Optional "end the attack after this check-in"

### Analytics
- Date range filter (30 days, 90 days, year, all)
- **Pain map**: heatmap of how often each zone hurts, zone ranking, left/right split
- **Calendar**: headache days colored by peak pain, multi-day attacks cover every day
- **Trends**: pain & duration per attack with crosshair tooltip (click to open)
- **Triggers** and **Treatments** (effectiveness score, "a little" counts half)
- **Single attack**: pain over time

### Export / import
- **CSV** for your doctor: readable labels, pain locations, "Pain Location Over Time", spreadsheet-formula-safe
- **JSON** full backup; import accepts a backup or a plain array of incidents and merges into your data

### Settings
- Claude inbox: copyable instruction, check now, link to the sheet, last import result
- Custom items for every list (types, warning signs, symptoms, triggers, activities, treatments)
- Check-in reminder notifications
- Sign out (clears in-memory data and caches)

---

## Setup

### 1. Google Cloud Console

1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a new project.
2. Enable the **Google Drive API** and the **Google Sheets API** under _APIs & Services > Library_ (Sheets is used for the Claude inbox).
3. Under _APIs & Services > Credentials_, click **Create Credentials > OAuth 2.0 Client ID**.
   - Application type: **Web application**
   - Authorized JavaScript origins:
     - `https://YOUR_GITHUB_USERNAME.github.io`
     - `http://localhost:8080` (optional, for local dev)
4. Configure the **OAuth consent screen**:
   - User type: External
   - Add your email as a Test user
   - Scopes: `https://www.googleapis.com/auth/drive.file`
5. Copy your **Client ID** (format: `XXXXXXX.apps.googleusercontent.com`).

### 2. Configure the app

Edit `config.js` and replace the placeholder:

```js
const CONFIG = {
  clientId: 'YOUR_CLIENT_ID.apps.googleusercontent.com',
  // ...
};
```

### 3. GitHub Pages

1. Push this repository to GitHub.
2. Go to _Settings > Pages_ > source: `main` branch, root directory.
3. App will be live at `https://YOUR_USERNAME.github.io/migrainetracker/`.

### 4. First sign-in

On first sign-in the app automatically:
- Creates `MigraineTracker/` in your Google Drive
- Creates `manifest.json` and `settings.json`
- Creates the **Migraine Tracker Inbox** Google Sheet used for logging through Claude

Use the Import History feature in Settings to upload existing incident data from a JSON file.

---

## Local development

No build step required. Serve with any static HTTP server:

```bash
# Python 3
python -m http.server 8080
```

Open `http://localhost:8080`. Add this origin to your Cloud Console authorized JavaScript origins.

---

## File structure

```
migrainetracker/
├── index.html              # Single-page shell; Alpine mounts here
├── config.js               # OAuth client ID, version, predefined lists
├── favicon.svg             # Brain + lightning bolt favicon
├── privacy.html            # Privacy policy (required for Google OAuth)
├── .nojekyll               # Prevents GitHub Pages Jekyll processing
│
├── css/
│   └── main.css            # Theme, layout and all component styles
│
├── js/
│   ├── app.js              # Alpine stores, router, Lists, IncidentFactory, App actions, AutoSave
│   ├── auth.js             # Google Identity Services + One Tap sign-in
│   ├── drive.js            # Drive API: folder bootstrap, cached file IDs, CRUD, parallel loads
│   ├── manifest.js         # Manifest read/write helpers
│   ├── seed.js             # Default settings factory
│   ├── notifications.js    # Browser Notification API scheduler
│   ├── charts.js           # Chart.js factories (crosshair plugin, trends)
│   ├── export-csv.js       # CSV export generator
│   ├── utils.js            # Date formatting, UUID, helpers
│   ├── zones.js            # Traced head zones, labels, SVG renderer, migration, text → zones
│   ├── quicklog.js         # In-app speak/type logging: on-device parser, speech, review sheet
│   ├── inbox.js            # Claude inbox: Google Sheet that Claude appends to; imports rows
│   └── view-components.js  # Alpine component functions for all views
│
├── views/                  # Loaded via fetch() + x-html by the router (no inline scripts)
│   ├── dashboard.html
│   ├── log.html            # Incident view/edit, pain map, "How it moved"
│   ├── check-in.html
│   ├── analytics.html
│   └── settings.html
│
└── img/
    ├── head-front.png      # Front head diagram (470x740, transparent bg)
    └── head-back.png       # Back head diagram (470x740, transparent bg)
```

---

## Data structure

All data lives in `MigraineTracker/` in your Google Drive:

```
MigraineTracker/
├── manifest.json           # Lightweight index of all incidents
├── settings.json           # App preferences and custom lists
├── incident-{uuid}.json    # One file per incident (full detail)
├── Migraine Tracker Inbox  # Google Sheet: entries logged by messaging Claude
```

You can view, download, or delete these files from Google Drive at any time.

---

## Privacy

See [privacy.html](privacy.html). Your data lives only in your Google Drive. The app never sends data anywhere else. Optional: browser speech recognition may process audio with your browser vendor, and messages you send Claude are handled by Anthropic under your Claude account.

---

## Tech stack

- [Alpine.js v3](https://alpinejs.dev/) — reactivity, no build step
- [Chart.js v4](https://www.chartjs.org/) — analytics charts with custom crosshair plugin
- [Google Identity Services](https://developers.google.com/identity) — OAuth + One Tap
- [Google Drive API v3](https://developers.google.com/drive/api) — data storage
- Web Speech API — optional voice input
- [Google Sheets API v4](https://developers.google.com/sheets/api) — the Claude inbox sheet
- Pure CSS dark theme; head zones are SVG paths traced from the diagram artwork
