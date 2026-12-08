/**
 * inbox.js — Log by messaging Claude
 *
 * The app keeps a Google Sheet named "Migraine Tracker Inbox" in the
 * MigraineTracker/ Drive folder. When you tell Claude (claude.ai, desktop or
 * mobile, with the Google Sheets connector) about an attack, Claude appends a
 * row to the sheet's "Inbox" tab. The next time this app is open it imports
 * every new row — start, check-in, end or past attack — and writes the result
 * back into the row's Status column so both you and Claude can see it.
 *
 * Why a sheet: the app's Google permission (drive.file) only sees files the
 * app created, and Claude's Drive connector can't modify files it didn't
 * create. A Google Sheet the app created can be edited by Claude's Sheets
 * connector and read by the app, so it works as a shared mailbox with no
 * server and no API key.
 *
 * The "How to log" tab is rewritten on every sign-in with the instructions
 * and the current lists of zones, symptoms, triggers, treatments and types
 * (including your custom items), so Claude always has the valid values.
 */

const Inbox = (() => {
  const NAME = 'Migraine Tracker Inbox';
  const TAB = 'Inbox';
  const GUIDE = 'How to log';
  const API = 'https://sheets.googleapis.com/v4/spreadsheets';
  const HEADERS = ['Logged at', 'Action', 'Start', 'End', 'Pain', 'Type', 'Where', 'Symptoms',
                   'Warning signs', 'Triggers', 'Treatments', 'Note', 'Status', 'Imported'];
  const COL = Object.fromEntries(HEADERS.map((h, i) => [h, i]));
  const STATUS_COL = 'M';            // Status, Imported = M:N

  const INSTRUCTION =
    'When I tell you about a migraine or headache — that one started, how it\'s going, that it ended, ' +
    'or one I had earlier — log it for me: find the Google Sheet named "' + NAME + '" in my Google Drive, ' +
    'read its "' + GUIDE + '" tab and follow it: first ask me the follow-up questions it lists for anything I have not told you yet, ' +
    'then append one row to its "' + TAB + '" tab exactly as described, and tell me in one line what you logged.';

  let sheetId = null;
  let syncing = false;
  let guideWritten = false;

  // ── Sheets API helpers (gapi.client is already authorised) ──────────────────

  async function call(method, path, params = {}, body = null) {
    const req = { method, path: API + path, params };
    if (body !== null) { req.headers = { 'Content-Type': 'application/json' }; req.body = JSON.stringify(body); }
    try {
      return (await gapi.client.request(req)).result;
    } catch (e) {
      const msg = e?.result?.error?.message ?? e?.message ?? 'Request failed';
      const err = new Error(msg);
      err.status = e?.status;
      err.disabled = /has not been used|is disabled|SERVICE_DISABLED/i.test(JSON.stringify(e?.result ?? msg));
      throw err;
    }
  }

  const range = r => encodeURIComponent(r);

  // ── Sheet lifecycle ─────────────────────────────────────────────────────────

  async function create() {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sheet = await call('POST', '', {}, {
      properties: { title: NAME, timeZone: tz },
      sheets: [
        { properties: { title: TAB, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: GUIDE } },
      ],
    });
    await Drive.moveIntoFolder(sheet.spreadsheetId);
    Drive.rememberFile(NAME, sheet.spreadsheetId);
    await call('PUT', `/${sheet.spreadsheetId}/values/${range(TAB + '!A1:N1')}`,
      { valueInputOption: 'RAW' }, { values: [HEADERS] });
    return sheet.spreadsheetId;
  }

  async function ensure() {
    if (sheetId) return sheetId;
    sheetId = await Drive.fileIdByName(NAME) ?? await create();
    Alpine.store('inbox').url = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
    return sheetId;
  }

  /** Rewrite the "How to log" tab with instructions + every valid value. */
  async function writeGuide() {
    const rows = [];
    const add = (...r) => rows.push(r);
    add('How Claude logs to this sheet');
    add('Append ONE row to the "' + TAB + '" tab per update from the user (an attack can need several rows over time). Never edit or delete existing rows, and leave Status and Imported blank — the Migraine Tracker app fills them in when it imports the row.');
    add('');
    add('STEP 1 — ASK BEFORE LOGGING. Work out which Action this is, then ask the user for every item in that Action’s list below that they have not already told you.');
    add('Ask all the missing items together in ONE short, kind message (the user may be in pain — keep it brief, numbered, easy to answer in a few words). Say they can answer "skip" for anything.');
    add('Wait for the answer, then log. Ask only once: anything they skip or don’t answer is left blank. If they say "just log it", log what you have.');
    add('', 'start (new attack)', '1) When did it start?  2) Pain level 1–10?  3) Where is the pain — which side, and front/temple/eye/back of head/neck?  4) Type — migraine or something else?  5) Any symptoms (nausea, light or sound sensitivity, aura, dizziness…)?  6) Any warning signs beforehand (yawning, stiff neck, mood change, fatigue…)?  7) Any likely triggers (sleep, stress, skipped meal, alcohol, weather, screens…)?  8) Taken anything for it yet, and has it helped?');
    add('', 'checkin (update)', '1) Pain level now 1–10?  2) Where is it now — has it moved?  3) Taken anything since last time, and did it help?  4) Any new symptoms?');
    add('', 'end (attack over)', '1) When did it end — just now or earlier?  2) What helped most, if anything?  3) Any new triggers or symptoms worth adding?');
    add('', 'past (already over)', '1) When did it start and end?  2) Worst pain 1–10?  3) Where was the pain?  4) Type?  5) Symptoms?  6) Likely triggers?  7) What did you take, and did it help?');
    add('Decide the Action from what the user says: an attack that is happening now is "start" unless they are giving an update on one they already reported (then "checkin"). If unsure whether an attack is already logged, read the latest rows of the Inbox tab, or ask.');
    add('');
    add('STEP 2 — LOG. Use the user’s local time. Write dates as YYYY-MM-DD HH:MM (24-hour). If you don’t know the current time, ask the user in the same message as your questions.');
    add('Leave a cell blank when the user didn’t mention it or skipped it. Lists are comma-separated. Prefer the ids below; plain words also work, and unknown items are added as custom items.');
    add('');
    add('STEP 3 — CONFIRM. Tell the user in one line what was logged. It is imported the next time they open the app; the Status column then says Imported or why it failed.');
    add('');
    add('Column', 'What to write');
    add('Logged at', 'REQUIRED. The current date and time, when the user sent the message.');
    add('Action', 'REQUIRED. start = an attack began and is ongoing · checkin = an update on the ongoing attack · end = the ongoing attack is over · past = a whole attack that already started and ended');
    add('Start', 'start/past: when it began, if the user said (e.g. "an hour ago" → work out the time). Blank = Logged at.');
    add('End', 'end: when it ended, if not just now. past: REQUIRED.');
    add('Pain', 'Pain level 1–10 if the user gave one or described it clearly (mild≈3, moderate≈5, bad≈7, severe≈9).');
    add('Type', 'start/past only: attack type id from the list below (default migraine).');
    add('Where', 'Pain zone ids. Use the PATIENT\'s own left/right. If no side is given, list both sides.');
    add('Symptoms', 'Symptom ids.');
    add('Warning signs', 'Premonitory/prodrome signs before the pain started (start/past).');
    add('Triggers', 'Suspected trigger ids.');
    add('Treatments', 'id:effect pairs, e.g. "sumatriptan_oral:helpful, ice_pack:somewhat_helpful". effect = helpful | somewhat_helpful | unhelpful | unsure, or omit ":effect" if not known yet.');
    add('Note', 'Anything else worth keeping, in the user\'s words.');
    add('');
    add('Example rows (Logged at | Action | Start | End | Pain | Type | Where | Symptoms | Warning signs | Triggers | Treatments | Note)');
    add('2026-03-14 09:40', 'start', '2026-03-14 08:40', '', '7', 'migraine', 'front_eye_left, front_temple_left', 'nausea, photophobia', '', 'sleep_disruption', '', 'Woke up with it');
    add('2026-03-14 11:05', 'checkin', '', '', '4', '', 'front_temple_left', '', '', '', 'sumatriptan_oral:helpful', '');
    add('2026-03-14 14:30', 'end', '', '2026-03-14 14:00', '', '', '', '', '', '', '', 'Gone after a nap');
    add('');

    const section = (title, items) => {
      add(title, 'id', 'meaning');
      for (const x of items) add('', x.id, x.label);
      add('');
    };
    section('PAIN ZONES (Where)', Zones.ALL_IDS.map(id => ({ id, label: Zones.label(id) })));
    section('ATTACK TYPES (Type)', Lists.all('attackTypes'));
    section('SYMPTOMS', Lists.all('symptoms'));
    section('WARNING SIGNS', Lists.all('premonitorySymptoms'));
    section('TRIGGERS', Lists.all('triggers'));
    section('TREATMENTS', Lists.treatments());

    await call('POST', `/${sheetId}/values/${range(GUIDE + '!A:Z')}:clear`, {}, {});
    await call('PUT', `/${sheetId}/values/${range(GUIDE + '!A1')}`, { valueInputOption: 'RAW' }, { values: rows });
    guideWritten = true;
  }

  // ── Turning a row into a Quick result ───────────────────────────────────────

  /** Sheet value → ISO string. Handles date serials (USER_ENTERED) and text. */
  function toISO(v) {
    if (v === '' || v == null) return null;
    if (typeof v === 'number') {
      // Serial days since 1899-12-30, in the sheet's (= the user's) time zone
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5));
      return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes()).toISOString();
    }
    const s = String(v).trim();
    // "YYYY-MM-DD HH:MM" → local time (Safari won't parse the space form)
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::\d{2})?$/);
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : new Date(s);
    if (isNaN(d)) throw new Error(`Couldn't read the time "${s}"`);
    return d.toISOString();
  }

  const split = v => String(v ?? '').split(/[,;|\n]+/).map(x => x.trim()).filter(Boolean);
  const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function find(list, token) {
    const t = norm(token);
    return list.find(x => norm(x.id) === t || norm(x.label) === t)
      ?? (t.length >= 4 ? list.find(x => norm(x.label).startsWith(t) || t.startsWith(norm(x.label))) : null);
  }

  // Everyday words → built-in ids, shared with the in-app Quick log
  const VOCAB = {
    symptoms: Object.entries(QL_SYMPTOMS),
    premonitorySymptoms: Object.entries(QL_PREMONITORY),
    triggers: Object.entries(QL_TRIGGERS),
    attackTypes: QL_TYPES,
  };
  const vocab = (kind, tok) => (VOCAB[kind] ?? []).find(([, re]) => re.test(` ${tok.toLowerCase()} `))?.[0];

  async function ids(kind, value) {
    const out = [];
    for (const tok of split(value)) {
      const hit = find(Lists.all(kind), tok);
      const id = hit ? hit.id : (vocab(kind, tok) ?? await Lists.addCustom(kind, tok));
      if (id && !out.includes(id)) out.push(id);
    }
    return out;
  }

  function zones(value) {
    const all = Zones.ALL_IDS.map(id => ({ id, label: Zones.label(id) }));
    const out = new Set();
    let words = false;
    for (const tok of split(value)) {
      const hit = find(all, tok);
      if (hit) out.add(hit.id); else words = true;
    }
    // Plain descriptions: read the whole cell so a side named once applies throughout
    if (words) for (const z of Zones.fromText(String(value))) out.add(z);
    return [...out];
  }

  const EFFECT = [
    [/somewhat|a little|bit|partly|partial/, 'somewhat_helpful'],
    [/unhelpful|didn.?t|did not|no help|not help|none|no effect|nothing/, 'unhelpful'],
    [/helpful|helped|worked|yes/, 'helpful'],
    [/unsure|not sure|unknown|maybe/, 'unsure'],
  ];

  function treatments(value) {
    const list = Lists.treatments();
    return split(value).map(tok => {
      const [name, eff = ''] = tok.split(/:|\(/).map(x => x.replace(/\)$/, '').trim());
      const vid = QL_TREATMENTS.find(([, re]) => re.test(name.toLowerCase()))?.[0];
      const def = find(list, name) ?? list.find(x => x.id === vid);
      const e = eff.toLowerCase();
      return {
        id: def ? def.id : 'custom_' + Lists.slug(name || 'treatment'),
        name: def ? def.label : name,
        type: def ? def.type : 'custom',
        effectiveness: e ? (EFFECT.find(([re]) => re.test(e))?.[1] ?? null) : null,
      };
    });
  }

  function pain(v) {
    const n = parseInt(String(v ?? '').match(/\d+/)?.[0], 10);
    return n >= 1 && n <= 10 ? n : null;
  }

  async function toResult(row) {
    const cell = h => row[COL[h]] ?? '';
    const action = String(cell('Action')).toLowerCase().trim().replace(/[^a-z]/g, '');
    const intent = { start: 'start', started: 'start', checkin: 'checkin', update: 'checkin',
                     end: 'end', ended: 'end', stop: 'end', past: 'past' }[action];
    if (!intent) throw new Error(`Unknown action "${cell('Action')}"`);

    const r = Quick.emptyResult(intent);
    r.engine = 'chat';
    const logged = toISO(cell('Logged at'));
    r.timestamp = logged;
    r.startTime = toISO(cell('Start')) ?? (intent === 'start' ? logged : null);
    r.endTime = toISO(cell('End')) ?? (intent === 'end' ? logged : null);
    if (intent === 'past' && !r.startTime) throw new Error('A past attack needs a Start time');
    r.painLevel = pain(cell('Pain'));
    r.zones = zones(cell('Where'));
    r.symptoms = await ids('symptoms', cell('Symptoms'));
    r.premonitory = await ids('premonitorySymptoms', cell('Warning signs'));
    r.triggers = await ids('triggers', cell('Triggers'));
    r.treatments = treatments(cell('Treatments'));
    const type = split(cell('Type'))[0];
    if (type) r.type = (await ids('attackTypes', type))[0] ?? null;
    r.note = String(cell('Note')).trim();
    if (!logged) r.timestamp = Utils.nowISO();
    return r;
  }

  // ── Sync ────────────────────────────────────────────────────────────────────

  async function sync({ announce = false } = {}) {
    const store = Alpine.store('inbox');
    if (syncing || !Alpine.store('data').manifest) return;
    syncing = true;
    store.busy = true;
    let imported = 0, failed = 0;
    try {
      await ensure();
      if (!guideWritten) await writeGuide();

      const res = await call('GET', `/${sheetId}/values/${range(TAB + '!A2:N')}`,
        { valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
      const rows = res.values ?? [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!String(row[COL.Action] ?? '').trim() || String(row[COL.Status] ?? '').trim()) continue;
        let status;
        try {
          await Quick.execute(await toResult(row));
          status = 'Imported';
          imported++;
        } catch (e) {
          status = 'Error: ' + (e.message ?? 'could not import');
          failed++;
        }
        await call('PUT', `/${sheetId}/values/${range(`${TAB}!${STATUS_COL}${i + 2}:N${i + 2}`)}`,
          { valueInputOption: 'RAW' }, { values: [[status, Utils.localISO().slice(0, 16).replace('T', ' ')]] });
      }

      store.error = '';
      store.lastSync = new Date().toISOString();
      store.lastResult = imported || failed
        ? `${imported} imported${failed ? `, ${failed} with errors` : ''}`
        : 'Nothing new';

      if (imported) {
        Toast.success(`Imported ${imported} entr${imported === 1 ? 'y' : 'ies'} from Claude.`);
        if (Router.parse().view === 'dashboard') window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
      if (failed) Toast.error(`${failed} Claude entr${failed === 1 ? 'y' : 'ies'} couldn't be imported — see Settings.`);
      if (announce && !imported && !failed) Toast.info('No new entries from Claude.');
    } catch (e) {
      console.warn('Inbox sync failed:', e);
      store.error = e.disabled
        ? 'The Google Sheets API is not enabled for this app\'s Google Cloud project. Enable it (APIs & Services → Library → Google Sheets API), then check again.'
        : 'Could not reach the inbox sheet: ' + e.message;
      if (announce) Toast.error('Could not check the Claude inbox.');
    } finally {
      syncing = false;
      store.busy = false;
    }
  }

  /** Re-check whenever the app comes back to the foreground. */
  function watch() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') sync();
    });
  }

  function reset() { sheetId = null; guideWritten = false; Object.assign(Alpine.store('inbox'), { url: '', lastSync: null, lastResult: '', error: '' }); }

  /** Custom lists changed — refresh Claude's reference tab on next sync. */
  function invalidateGuide() { guideWritten = false; }

  return { NAME, INSTRUCTION, sync, watch, reset, invalidateGuide };
})();

document.addEventListener('alpine:init', () => {
  Alpine.store('inbox', { url: '', busy: false, lastSync: null, lastResult: '', error: '' });
});

Inbox.watch();
