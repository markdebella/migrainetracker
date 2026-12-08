/**
 * app.js — Alpine.js global stores, router, domain helpers and boot sequence
 *
 * Boot order:
 *  1. Alpine stores initialized (before Alpine starts)
 *  2. Auth.init() — sets up GIS token client, loads GAPI
 *  3. User clicks Sign In → Auth.signIn() → token received
 *  4. App.onSignedIn() — bootstrap Drive folder, load manifest + settings
 *  5. Router navigates to #dashboard
 */

// ── Stores ────────────────────────────────────────────────────────────────────

document.addEventListener('alpine:init', () => {

  Alpine.store('auth', {
    status: 'signed_out',   // 'signed_out' | 'signing_in' | 'signed_in'
    gapiReady: false,
    user: null,
  });

  Alpine.store('data', {
    manifest: null,         // { version, updatedAt, incidents: [...] }
    settings: null,         // user settings object
    activeIncident: null,   // last saved full incident
    allIncidents: null,     // cached full list (analytics); kept in sync on save/delete
    loading: false,
    loadingMessage: '',
    error: null,
  });

  Alpine.store('ui', {
    activeView: 'dashboard',
    routeParams: {},
    toast: null,            // { message, type: 'success'|'error'|'info' }
    toastTimer: null,
    quickLogOpen: false,
    quickLogMic: false,     // open the sheet already listening
  });

});

// ── Toast helper ──────────────────────────────────────────────────────────────

const Toast = {
  show(message, type = 'info', duration = 3500) {
    const ui = Alpine.store('ui');
    clearTimeout(ui.toastTimer);
    ui.toast = { message, type };
    ui.toastTimer = setTimeout(() => { ui.toast = null; }, duration);
  },
  success(msg) { Toast.show(msg, 'success'); },
  error(msg)   { Toast.show(msg, 'error', 5000); },
  info(msg)    { Toast.show(msg, 'info'); },
};

// ── Router ────────────────────────────────────────────────────────────────────

const Router = {
  /** Navigate to a view, e.g. Router.go('log', { id: 'new' }) */
  go(view, params = {}) {
    const hash = params.id ? `${view}/${params.id}` : view;
    if (window.location.hash.replace('#', '') === hash) {
      // Same route: force a re-render (e.g. "Log" tapped while already logging)
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } else {
      window.location.hash = hash;
    }
    window.scrollTo(0, 0);
  },

  /** Parse the current hash into { view, id } */
  parse() {
    const hash  = window.location.hash.replace('#', '') || 'dashboard';
    const parts = hash.split('/');
    return { view: parts[0], id: parts[1] ?? null };
  },
};

// ── Lists: predefined + user-custom items ─────────────────────────────────────
//
// Custom symptoms/triggers/etc. are persisted to settings.json so they survive
// reloads and appear in every form. IDs already stored in incidents that aren't
// in any list (e.g. from imports) still get a readable label.

const Lists = {
  // kind → [CONFIG key, settings key, id prefix]
  KINDS: {
    attackTypes:         ['attackTypes',         'customAttackTypes',        'custom_'],
    symptoms:            ['symptoms',            'customSymptoms',           'custom_sym_'],
    premonitorySymptoms: ['premonitorySymptoms', 'customProdromeSymptoms',   'custom_pro_'],
    triggers:            ['triggers',            'customTriggers',           'custom_trig_'],
    affectedActivities:  ['affectedActivities',  'customAffectedActivities', 'custom_act_'],
  },

  slug(label) { return label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); },

  /** Full list of { id, label, custom } for a kind */
  all(kind) {
    const [cfgKey, setKey, prefix] = Lists.KINDS[kind];
    const settings = Alpine.store('data').settings ?? {};
    const base = (CONFIG[cfgKey] ?? []).map(x => ({ ...x, custom: false }));
    const custom = (settings[setKey] ?? []).map(entry => {
      // Older settings store plain strings; newer store { id, label }
      const lbl = typeof entry === 'string' ? entry : entry.label;
      const id  = typeof entry === 'string' ? prefix + Lists.slug(entry) : entry.id;
      return { id, label: lbl, custom: true };
    });
    return [...base, ...custom];
  },

  /** Persist a new custom item and return its id */
  async addCustom(kind, label) {
    label = label.trim();
    if (!label) return null;
    const [, setKey, prefix] = Lists.KINDS[kind];
    const existing = Lists.all(kind).find(x => x.label.toLowerCase() === label.toLowerCase());
    if (existing) return existing.id;
    const settings = Alpine.store('data').settings;
    settings[setKey] = settings[setKey] ?? [];
    // attack types and activities historically use plain strings; keep that shape
    const plain = kind === 'attackTypes' || kind === 'affectedActivities';
    const id = prefix + Lists.slug(label);
    settings[setKey].push(plain ? label : { id, label });
    Drive.saveSettings(settings).catch(() => Toast.error('Could not save custom item.'));
    if (typeof Inbox !== 'undefined') Inbox.invalidateGuide();   // Claude's reference tab lists custom items
    return id;
  },

  /** Label for any id, falling back to a prettified id */
  label(kind, id) {
    const hit = Lists.all(kind).find(x => x.id === id);
    if (hit) return hit.label;
    const s = String(id).replace(/^custom_(sym_|pro_|trig_|act_)?/, '').replace(/_\d{10,}$/, '').replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  },

  labels(kind, ids, sep = ', ') { return (ids ?? []).map(id => Lists.label(kind, id)).join(sep); },

  /** Extra selected ids not present in the list (e.g. from old/imported data) */
  orphans(kind, ids) {
    const known = new Set(Lists.all(kind).map(x => x.id));
    return (ids ?? []).filter(id => !known.has(id)).map(id => ({ id, label: Lists.label(kind, id), custom: true }));
  },

  typeLabel(entryOrIncident) {
    if (!entryOrIncident) return '';
    if (entryOrIncident.customTypeName) return entryOrIncident.customTypeName;
    return Lists.label('attackTypes', entryOrIncident.type ?? 'migraine');
  },

  treatments() {
    return [
      ...CONFIG.medications.map(m => ({ ...m, type: 'medication' })),
      ...CONFIG.nonDrugMethods.map(m => ({ ...m, type: 'non_drug' })),
    ];
  },
};

// ── Incident factory ──────────────────────────────────────────────────────────

const IncidentFactory = {
  blank() {
    return {
      id: Utils.uuid(),
      version: 1,
      zoneSchema: Zones.SCHEMA,
      createdAt: Utils.nowISO(),
      updatedAt: Utils.nowISO(),
      type: 'migraine',
      customTypeName: null,
      startTime: Utils.nowISO(),
      endTime: null,
      isActive: false,
      location: { lat: null, lon: null, accuracy: null },
      painLocations: Zones.emptyLocations(),
      premonitorySymptoms: [],
      symptoms: [],
      triggers: [],
      affectedActivities: [],
      notes: '',
      painLevel: null,       // pain when logged (check-ins track it over time)
      treatments: [],        // treatments recorded on the attack itself
      checkIns: [],
      peakPainLevel: null,
      durationMinutes: null,
    };
  },

  blankCheckIn(timestamp = Utils.nowISO()) {
    return {
      id: Utils.uuid(), timestamp, painLevel: null, symptoms: [], treatments: [],
      painLocations: Zones.emptyLocations(), note: '',
    };
  },

  /** Recompute derived fields (peak pain, duration, zone union). */
  finalize(incident) {
    incident.checkIns = (incident.checkIns ?? []).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
    // Peak = highest of the pain at the start (incident.painLevel) and every check-in
    const levels = incident.checkIns.map(c => c.painLevel).filter(Boolean);
    if (incident.painLevel) levels.push(incident.painLevel);
    incident.peakPainLevel = levels.length ? Math.max(...levels) : (incident.peakPainLevel ?? null);
    incident.durationMinutes = (incident.startTime && incident.endTime)
      ? Utils.durationMinutes(incident.startTime, incident.endTime) : null;
    // Every zone ever reported in a check-in is part of the incident's pain map
    for (const ci of incident.checkIns) Zones.mergeInto(incident.painLocations, ci.painLocations);
    return incident;
  },
};

// ── App bootstrap & domain actions ────────────────────────────────────────────

const App = {
  /** Called by auth.js after a token is successfully received */
  async onSignedIn() {
    const data = Alpine.store('data');
    if (data.manifest) return;               // token refresh, already booted
    data.loading = true;
    data.loadingMessage = 'Connecting to your Drive…';

    try {
      await Drive.bootstrapFolder();

      data.loadingMessage = 'Loading your history…';
      const [manifest, settings] = await Promise.all([Drive.loadManifest(), Drive.loadSettings()]);

      if (manifest) {
        Manifest.sortNewest(manifest);
        data.manifest = manifest;
      } else {
        const emptyManifest = { version: 1, updatedAt: Utils.nowISO(), incidents: [] };
        await Drive.saveManifest(emptyManifest);
        data.manifest = emptyManifest;
        Toast.success('Welcome! Start logging your first headache.');
      }

      if (settings) {
        data.settings = { ...DefaultSettings.get(), ...settings };
      } else {
        const defaults = DefaultSettings.get();
        await Drive.saveSettings(defaults);
        data.settings = defaults;
      }

      Notifications.init();
      if (!window.location.hash) Router.go('dashboard');
      else window.dispatchEvent(new HashChangeEvent('hashchange'));
      Inbox.sync();   // import anything logged by messaging Claude (runs in the background)
    } catch (err) {
      console.error('Bootstrap error:', err);
      Toast.error('Could not connect to Google Drive. Please try again.');
      Alpine.store('auth').status = 'signed_out';
    } finally {
      data.loading = false;
      data.loadingMessage = '';
    }
  },

  /** Save an incident, update manifest + caches. Throws on failure (after toasting). */
  async saveIncident(incident, opts = {}) {
    const { silent = false, close = false } = opts;
    const data = Alpine.store('data');
    AutoSave.cancel();

    if (close) {
      incident.endTime  = incident.endTime || Utils.nowISO();
      incident.isActive = false;
    }
    IncidentFactory.finalize(incident);
    incident.zoneSchema = Zones.SCHEMA;

    try {
      await Drive.saveIncident(incident);
      await Manifest.upsert(incident);
      data.activeIncident = incident;
      App._cacheIncident(incident);
      if (!silent) Toast.success(close ? 'Attack ended.' : 'Saved.');
      return incident;
    } catch (err) {
      console.error('Save error:', err);
      Toast.error('Could not save. Check your connection.');
      throw err;
    }
  },

  _cacheIncident(incident) {
    const data = Alpine.store('data');
    if (!data.allIncidents) return;
    const copy = Utils.clone(incident);
    const i = data.allIncidents.findIndex(x => x.id === incident.id);
    if (i >= 0) data.allIncidents.splice(i, 1, copy); else data.allIncidents.push(copy);
  },

  /** Delete an incident and remove it from the manifest */
  async deleteIncident(id) {
    try {
      await Drive.deleteIncident(id);
      await Manifest.remove(id);
      const data = Alpine.store('data');
      if (data.allIncidents) data.allIncidents = data.allIncidents.filter(i => i.id !== id);
      if (!Manifest.activeEntry()) Notifications.stop();
      Toast.success('Incident deleted.');
      Router.go('dashboard');
    } catch (err) {
      console.error('Delete error:', err);
      Toast.error('Could not delete. Check your connection.');
    }
  },

  /** Begin an ongoing attack. Returns the saved incident. */
  async startAttack(incident) {
    const active = Manifest.activeEntry();
    if (active && active.id !== incident.id) {
      throw new Error('An attack is already active. End it before starting another.');
    }
    incident.isActive = true;
    incident.endTime  = null;
    await App.saveIncident(incident, { silent: true });
    Notifications.startPrompt();
    return incident;
  },

  /** Append a check-in to an incident and save. */
  async addCheckIn(incident, checkIn) {
    incident.checkIns = incident.checkIns ?? [];
    incident.checkIns.push(checkIn);
    return App.saveIncident(incident, { silent: true });
  },

  /** End the active attack (optionally at a specific time). */
  async endAttack(incident, endTime = null) {
    incident.endTime = endTime || Utils.nowISO();
    await App.saveIncident(incident, { close: true, silent: true });
    Notifications.stop();
    return incident;
  },

  async loadActiveIncident() {
    const active = Manifest.activeEntry();
    return active ? Drive.loadIncident(active.id) : null;
  },

  /** Load full analytics data (all incidents) */
  async loadAllForAnalytics(onProgress) {
    const data = Alpine.store('data');
    if (data.allIncidents) return data.allIncidents;
    const all = await Drive.loadAllIncidents(data.manifest, onProgress);
    data.allIncidents = all;
    return all;
  },
};

// ── Autosave helper (existing incidents only) ─────────────────────────────────

const AutoSave = {
  _timer: null,

  /** Save to Drive after 20s of inactivity. */
  queue(incident) {
    clearTimeout(AutoSave._timer);
    AutoSave._timer = setTimeout(async () => {
      try {
        await Drive.saveIncident(incident);
        await Manifest.upsert(incident);
      } catch (e) {
        console.warn('Autosave failed:', e);
      }
    }, 20000);
  },

  cancel() { clearTimeout(AutoSave._timer); AutoSave._timer = null; },
};

// ── Boot ──────────────────────────────────────────────────────────────────────

window.addEventListener('load', () => {
  Auth.init();
});
