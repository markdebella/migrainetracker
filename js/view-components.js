/**
 * view-components.js — Alpine component data functions for all views
 *
 * Views are injected with x-html (scripts inside them never execute), so every
 * component lives here and is referenced by name from each view's x-data.
 */

// ── Shared pain-map behaviour (zones + draggable pins) ───────────────────────

function painMapMixin() {
  return {
    mapView: 'front',
    _dragging: null,
    _lastPinTap: 0,
    _lastPinKey: '',

    /** SVG markup for a view. `locs` is a painLocations object. */
    mapSvg(view, locs, { interactive = false, painLevel = null, labels = true, compact = false } = {}) {
      return Zones.svg(view, {
        selected: locs?.[view]?.regions ?? [],
        interactive, labels, compact,
        color: painLevel ? `var(--pain-${painLevel})` : undefined,
      });
    },

    toggleZone(locs, id) {
      const v = Zones.viewOf(id);
      locs[v] = locs[v] ?? { regions: [], pins: [] };
      const r = locs[v].regions;
      const i = r.indexOf(id);
      i >= 0 ? r.splice(i, 1) : r.push(id);
    },

    /** Delegated click/keyboard handler for a rendered map */
    onMapClick(event, locs, enabled = true) {
      if (!enabled) return;
      const id = event.target.closest?.('[data-zone]')?.dataset.zone;
      if (!id) return;
      if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      this.toggleZone(locs, id);
    },

    zoneIds(locs) { return Zones.selected(locs); },
    zoneLabel(id) { return Zones.label(id); },
    zoneSummary(locs) { return Zones.summary(Zones.selected(locs)); },
    countIn(locs, view) { return locs?.[view]?.regions?.length ?? 0; },
    clearZones(locs) { for (const v of Zones.VIEWS) { if (locs[v]) { locs[v].regions = []; locs[v].pins = []; } } },

    // ── Pins ──
    addPin(locs, view) { (locs[view] = locs[view] ?? { regions: [], pins: [] }).pins.push({ x: 0.5, y: 0.35 }); },

    pinDown(event, locs, view, idx, enabled) {
      if (!enabled) return;
      event.preventDefault(); event.stopPropagation();
      const now = Date.now(), key = `${view}_${idx}`;
      if (this._lastPinKey === key && now - this._lastPinTap < 400) {
        locs[view].pins.splice(idx, 1); this._lastPinKey = ''; return;
      }
      this._lastPinTap = now; this._lastPinKey = key;
      event.currentTarget.setPointerCapture(event.pointerId);
      this._dragging = { locs, view, idx, wrapper: event.currentTarget.closest('.pain-map__canvas') };
    },

    pinMove(event) {
      if (!this._dragging) return;
      event.preventDefault();
      const { locs, view, idx, wrapper } = this._dragging;
      const rect = wrapper.getBoundingClientRect();
      const pin = locs[view]?.pins?.[idx];
      if (!pin) return;
      pin.x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      pin.y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    },

    pinUp() { this._dragging = null; },
  };
}

// ── Dashboard ────────────────────────────────────────────────────────────────

function Dashboard() {
  return {
    ...painMapMixin(),
    elapsed: '',
    activeIncident: null,
    ending: false,
    _timer: null,

    get manifest() { return Alpine.store('data').manifest; },
    get activeEntry() { return Manifest.activeEntry(); },
    get recentIncidents() { return (this.manifest?.incidents ?? []).filter(i => !i.isActive).slice(0, 8); },
    get greeting() {
      const h = new Date().getHours();
      return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    },
    get lastCheckIn() { return this.activeIncident?.checkIns?.at(-1) ?? null; },
    get currentPain() { return this.lastCheckIn?.painLevel ?? this.activeIncident?.peakPainLevel ?? null; },
    get currentLocs() {
      const ci = this.lastCheckIn;
      return Zones.selected(ci?.painLocations).length ? ci.painLocations : this.activeIncident?.painLocations;
    },

    get stats() {
      const all = this.manifest?.incidents ?? [];
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const d30 = new Date(now - 30 * 864e5);
      const thisMonth = all.filter(i => new Date(i.startTime) >= monthStart).length;
      const days30 = new Set(all.filter(i => new Date(i.startTime) >= d30).map(i => Utils.dayKey(i.startTime))).size;
      const withPain = all.filter(i => i.peakPainLevel);
      const avgPain = withPain.length ? withPain.reduce((s, i) => s + i.peakPainLevel, 0) / withPain.length : null;
      const withDur = all.filter(i => i.durationMinutes);
      const avgMins = withDur.length ? withDur.reduce((s, i) => s + i.durationMinutes, 0) / withDur.length : null;
      const last = all.find(i => !i.isActive && i.endTime);
      const freeDays = last ? Math.floor((now - new Date(last.endTime)) / 864e5) : null;
      return { thisMonth, days30, avgPain, avgDuration: avgMins ? Utils.formatDuration(Math.round(avgMins)) : null, freeDays };
    },

    async init() {
      this.tick();
      this._timer = setInterval(() => this.tick(), 30000);
      document.addEventListener('view-loaded', () => clearInterval(this._timer), { once: true });
      this.$watch('activeEntry', () => this.loadActive());
      await this.loadActive();
    },

    async loadActive() {
      const a = this.activeEntry;
      if (!a) { this.activeIncident = null; return; }
      if (this.activeIncident?.id === a.id && this.activeIncident.updatedAt === Alpine.store('data').activeIncident?.updatedAt) return;
      const cached = Alpine.store('data').activeIncident;
      if (cached?.id === a.id) { this.activeIncident = cached; return; }
      try { this.activeIncident = await Drive.loadIncident(a.id); } catch { /* banner still works from manifest */ }
    },

    tick() { const a = this.activeEntry; if (a?.startTime) this.elapsed = Utils.elapsed(a.startTime); },

    entryZones(entry) { return entry.zones?.length ? Zones.summary(entry.zones, 3) : ''; },
    typeLabel(e) { return Lists.typeLabel(e); },

    openQuickLog(mic = false) {
      Alpine.store('ui').quickLogMic = mic;
      Alpine.store('ui').quickLogOpen = true;
    },

    async endAttack() {
      if (!this.activeEntry || this.ending) return;
      if (!confirm('End the current attack now?')) return;
      this.ending = true;
      try {
        const incident = this.activeIncident ?? await Drive.loadIncident(this.activeEntry.id);
        await App.endAttack(incident);
        Toast.success('Attack ended. Feel better soon.');
        this.activeIncident = null;
      } catch {
        /* App.saveIncident already toasted */
      } finally { this.ending = false; }
    },
  };
}

// ── Log / View Incident ──────────────────────────────────────────────────────

function LogIncident() {
  return {
    ...painMapMixin(),
    incident: null,
    isNew: true,
    isEditing: false,
    loading: true,
    saving: false,
    locationLoading: false,
    customInputs: { attackTypes: '', premonitorySymptoms: '', symptoms: '', triggers: '', affectedActivities: '' },
    customTreatment: '',
    _snapshot: null,
    medications: CONFIG.medications,
    nonDrug: CONFIG.nonDrugMethods,

    sections: [
      { kind: 'symptoms',            field: 'symptoms',            title: 'Symptoms',                 placeholder: 'Add a symptom…' },
      { kind: 'premonitorySymptoms', field: 'premonitorySymptoms', title: 'Warning signs (before)',   placeholder: 'Add a warning sign…' },
      { kind: 'triggers',            field: 'triggers',            title: 'Possible triggers',        placeholder: 'Add a trigger…' },
      { kind: 'affectedActivities',  field: 'affectedActivities',  title: 'Impact on your day',       placeholder: 'Add an activity…' },
    ],

    /** Items to show for a section: full list when editing, only selected when viewing */
    items(kind, field) {
      const sel = this.incident?.[field] ?? [];
      const all = [...Lists.all(kind), ...Lists.orphans(kind, sel)];
      return this.isEditing ? all : all.filter(x => sel.includes(x.id));
    },
    get types() { return [...Lists.all('attackTypes'), ...Lists.orphans('attackTypes', this.incident ? [this.incident.type] : [])]; },

    get title() { return this.isNew ? 'Log an attack' : this.isEditing ? 'Edit attack' : Lists.typeLabel(this.incident); },
    get statusLine() {
      const i = this.incident; if (!i) return '';
      if (i.isActive) return `Ongoing · ${Utils.elapsed(i.startTime)}`;
      return [Utils.formatWhen(i.startTime), i.durationMinutes != null ? Utils.formatDuration(i.durationMinutes) : null].filter(Boolean).join(' · ');
    },
    get painColor() { return this.incident?.peakPainLevel ? `var(--pain-${this.incident.peakPainLevel})` : 'var(--text-muted)'; },
    /** Check-ins that recorded zones — the "how the pain moved" timeline */
    get zoneTimeline() { return (this.incident?.checkIns ?? []).filter(ci => Zones.selected(ci.painLocations).length); },

    async init() {
      const id = Alpine.store('ui').routeParams?.id;
      this.isNew = !id || id === 'new';
      this.isEditing = this.isNew;
      if (this.isNew) {
        this.incident = IncidentFactory.blank();
        this.loading = false;
        return;
      }
      try {
        this.incident = await Drive.loadIncident(id);
        this.incident.painLocations = this.incident.painLocations ?? Zones.emptyLocations();
        for (const f of ['symptoms', 'premonitorySymptoms', 'triggers', 'affectedActivities', 'checkIns', 'treatments']) this.incident[f] = this.incident[f] ?? [];
        if (this.incident.painLevel === undefined) this.incident.painLevel = null;
      } catch {
        Toast.error('Could not load incident.');
        Router.go('dashboard');
      } finally {
        this.loading = false;
      }
    },

    toInput(iso) { return Utils.toInputDateTime(iso); },
    toggle(arr, id) { if (!this.isEditing) return; const i = arr.indexOf(id); i >= 0 ? arr.splice(i, 1) : arr.push(id); },
    setType(id) { if (!this.isEditing) return; this.incident.type = id; this.incident.customTypeName = null; },

    // Pain level + treatments on the attack itself (check-ins add more over time)
    setPain(n) { if (this.isEditing) this.incident.painLevel = this.incident.painLevel === n ? null : n; },
    treatmentAdded(id) { return (this.incident?.treatments ?? []).some(t => t.id === id); },
    toggleTreatment(id, name, type) {
      if (!this.isEditing) return;
      const list = this.incident.treatments;
      const i = list.findIndex(t => t.id === id);
      if (i >= 0) list.splice(i, 1); else list.push({ id, name, type, effectiveness: null });
    },
    addCustomTreatment() {
      const name = this.customTreatment.trim();
      if (!name) return;
      const id = 'custom_' + Lists.slug(name);
      if (!this.treatmentAdded(id)) this.incident.treatments.push({ id, name, type: 'custom', effectiveness: null });
      this.customTreatment = '';
    },

    async addCustom(kind, field) {
      const label = this.customInputs[kind];
      if (!label?.trim()) return;
      const id = await Lists.addCustom(kind, label);
      if (kind === 'attackTypes') this.setType(id);
      else if (!this.incident[field].includes(id)) this.incident[field].push(id);
      this.customInputs[kind] = '';
    },

    startEdit() { this._snapshot = Utils.clone(this.incident); this.isEditing = true; },
    cancelEdit() {
      AutoSave.cancel();
      if (this._snapshot) this.incident = Utils.clone(this._snapshot);
      this._snapshot = null;
      this.isEditing = false;
    },
    autoSave() { if (!this.isNew && this.isEditing) AutoSave.queue(this.incident); },

    captureLocation() {
      if (!navigator.geolocation) { Toast.info('Geolocation not supported.'); return; }
      this.locationLoading = true;
      navigator.geolocation.getCurrentPosition(
        pos => { this.incident.location = { lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy }; this.locationLoading = false; },
        () => { Toast.error('Could not get location.'); this.locationLoading = false; },
      );
    },

    validTimes() {
      if (this.incident.endTime && new Date(this.incident.endTime) < new Date(this.incident.startTime)) {
        Toast.error('End time is before the start time.'); return false;
      }
      return true;
    },

    async startAttack() {
      if (!this.validTimes()) return;
      this.saving = true;
      try {
        await App.startAttack(this.incident);
        Toast.success('Attack started. Check in whenever things change.');
        Router.go('dashboard');
      } catch (e) {
        if (e?.message?.startsWith('An attack')) Toast.error(e.message);
      } finally { this.saving = false; }
    },

    async savePast() {
      if (!this.incident.endTime) { Toast.error('Add an end time, or start it as an ongoing attack.'); return; }
      if (!this.validTimes()) return;
      this.saving = true;
      try { await App.saveIncident(this.incident, { close: true, silent: true }); Toast.success('Saved.'); Router.go('dashboard'); }
      catch { /* toasted */ } finally { this.saving = false; }
    },

    async saveChanges() {
      if (!this.validTimes()) return;
      this.saving = true;
      try {
        if (this.incident.endTime && this.incident.isActive) this.incident.isActive = false;
        await App.saveIncident(this.incident, { silent: true });
        this._snapshot = null;
        this.isEditing = false;
        Toast.success('Changes saved.');
      } catch { /* toasted */ } finally { this.saving = false; }
    },

    async endNow() {
      this.saving = true;
      try { await App.endAttack(this.incident); Toast.success('Attack ended.'); }
      catch { /* toasted */ } finally { this.saving = false; }
    },

    async removeCheckIn(idx) {
      if (!confirm('Delete this check-in?')) return;
      this.incident.checkIns.splice(idx, 1);
      this.incident.peakPainLevel = null;
      try { await App.saveIncident(this.incident, { silent: true }); Toast.success('Check-in deleted.'); }
      catch { /* toasted */ }
    },

    async confirmDelete() {
      if (!confirm('Delete this attack and all its check-ins? This cannot be undone.')) return;
      await App.deleteIncident(this.incident.id);
    },

    treatmentLine(ci) { return (ci.treatments ?? []).map(t => t.effectiveness ? `${t.name} (${effectivenessLabel(t.effectiveness).toLowerCase()})` : t.name).join(', '); },
    symptomLine(ci) { return Lists.labels('symptoms', ci.symptoms); },
  };
}

function effectivenessLabel(e) {
  return { helpful: 'Helped', somewhat_helpful: 'Somewhat', unhelpful: "Didn't help", unsure: 'Unsure' }[e] ?? e;
}

// ── Check-in ─────────────────────────────────────────────────────────────────

function CheckIn() {
  return {
    ...painMapMixin(),
    incident: null,
    loading: true,
    saving: false,
    endAfter: false,
    customTreatment: '',
    checkIn: IncidentFactory.blankCheckIn(),

    get symptomItems() { return Lists.all('symptoms'); },
    get medications() { return CONFIG.medications; },
    get nonDrug() { return CONFIG.nonDrugMethods; },
    get previous() { return this.incident?.checkIns?.at(-1) ?? null; },

    async init() {
      const id = Alpine.store('ui').routeParams?.id;
      if (!id) { Router.go('dashboard'); return; }
      try {
        this.incident = await Drive.loadIncident(id);
        // Carry forward the last check-in's symptoms and pain zones as a starting point
        const last = this.previous;
        if (last?.symptoms) this.checkIn.symptoms = [...last.symptoms];
        const seed = Zones.selected(last?.painLocations).length ? last.painLocations : this.incident.painLocations;
        this.checkIn.painLocations = Zones.migrateLocations(Utils.clone(seed ?? {}), Zones.SCHEMA);
        for (const v of Zones.VIEWS) this.checkIn.painLocations[v].pins = [];
        if (this.checkIn.painLocations.back.regions.length && !this.checkIn.painLocations.front.regions.length) this.mapView = 'back';
      } catch {
        Toast.error('Could not load incident.');
        Router.go('dashboard');
      } finally {
        this.loading = false;
      }
    },

    toInput(iso) { return Utils.toInputDateTime(iso); },
    toggleSymptom(id) { const a = this.checkIn.symptoms; const i = a.indexOf(id); i >= 0 ? a.splice(i, 1) : a.push(id); },
    treatmentAdded(id) { return this.checkIn.treatments.some(t => t.id === id); },
    toggleTreatment(id, name, type) {
      const i = this.checkIn.treatments.findIndex(t => t.id === id);
      if (i >= 0) this.checkIn.treatments.splice(i, 1);
      else this.checkIn.treatments.push({ id, name, type, effectiveness: null });
    },
    addCustomTreatment() {
      const name = this.customTreatment.trim();
      if (!name) return;
      this.checkIn.treatments.push({ id: 'custom_' + Lists.slug(name), name, type: 'custom', effectiveness: null });
      this.customTreatment = '';
    },
    goBack() { const id = Alpine.store('ui').routeParams?.id; id ? Router.go('log', { id }) : Router.go('dashboard'); },

    async submit() {
      if (!this.checkIn.painLevel && !this.endAfter) return;
      this.saving = true;
      try {
        // Symptoms reported at any check-in also belong to the incident
        this.incident.symptoms = [...new Set([...(this.incident.symptoms ?? []), ...this.checkIn.symptoms])];
        this.incident.checkIns = this.incident.checkIns ?? [];
        this.incident.checkIns.push(this.checkIn);
        if (this.endAfter) {
          await App.endAttack(this.incident, this.incident.isActive ? null : this.incident.endTime);
          Toast.success('Check-in saved and attack ended.');
        } else {
          await App.saveIncident(this.incident, { silent: true });
          Toast.success('Check-in saved.');
        }
        Router.go('log', { id: this.incident.id });
      } catch {
        this.incident.checkIns.pop();
      } finally {
        this.saving = false;
      }
    },
  };
}

// ── Analytics ────────────────────────────────────────────────────────────────

function Analytics() {
  return {
    tab: 'map',
    range: 'all',          // 'all' | '365' | '90' | '30'
    loading: false,
    progress: '',
    allIncidents: null,
    selectedIncidentId: '',
    noCheckIns: false,
    calendarSVG: '',
    treatmentStats: [],
    _charts: {},

    get manifest() { return Alpine.store('data').manifest ?? { incidents: [] }; },
    get incidents() {
      const all = this.allIncidents ?? [];
      if (this.range === 'all') return all;
      const since = Date.now() - (+this.range) * 864e5;
      return all.filter(i => new Date(i.startTime) >= since);
    },

    // ── Pain map aggregate ──
    get zoneHeat() {
      const heat = {};
      for (const inc of this.incidents) for (const id of new Set(Zones.selected(inc.painLocations))) heat[id] = (heat[id] ?? 0) + 1;
      return heat;
    },
    get zoneRanking() {
      const n = this.incidents.length || 1;
      return Object.entries(this.zoneHeat).sort((a, b) => b[1] - a[1])
        .map(([id, c]) => ({ id, label: Zones.label(id), count: c, pct: Math.round(100 * c / n) }));
    },
    get sideSplit() {
      let left = 0, right = 0, both = 0, mapped = 0;
      for (const inc of this.incidents) {
        const ids = Zones.selected(inc.painLocations);
        if (!ids.length) continue;
        mapped++;
        const l = ids.some(i => Zones.META[i].side === 'left');
        const r = ids.some(i => Zones.META[i].side === 'right');
        if (l && r) both++; else if (l) left++; else if (r) right++;
      }
      return { left, right, both, mapped };
    },
    heatSvg(view) { return Zones.svg(view, { heat: this.zoneHeat }); },

    async init() {
      this.$watch('tab', () => this.render());
      this.$watch('range', () => this.render());
      this.loading = true;
      try {
        this.allIncidents = await App.loadAllForAnalytics((d, t) => { this.progress = `${d} of ${t}`; });
      } catch {
        Toast.error('Could not load history.');
        this.allIncidents = [];
      }
      this.loading = false;
      this.render();
    },

    async render() {
      await this.$nextTick();
      ['pain-time', 'triggers', 'trends'].forEach(k => this.destroyChart(k));
      if (this.tab === 'calendar')   this.drawCalendar();
      if (this.tab === 'triggers')   this.drawTriggers();
      if (this.tab === 'treatments') this.computeTreatments();
      if (this.tab === 'trends')     this.drawTrends();
      if (this.tab === 'incident' && this.selectedIncidentId) this.drawPainOverTime();
    },

    async drawPainOverTime() {
      await this.$nextTick();
      this.destroyChart('pain-time');
      if (!this.selectedIncidentId) return;
      let incident = this.allIncidents?.find(i => i.id === this.selectedIncidentId);
      if (!incident) { try { incident = await Drive.loadIncident(this.selectedIncidentId); } catch { return; } }
      const hasCheckInPain = (incident.checkIns ?? []).some(c => c.painLevel);
      const hasIncidentPain = !!incident.painLevel;
      this.noCheckIns = !hasCheckInPain && !hasIncidentPain;
      if (this.noCheckIns) return;
      await this.$nextTick();
      const canvas = document.getElementById('chart-pain-time');
      if (canvas) this._charts['pain-time'] = Charts.painOverTime(canvas, incident);
    },

    drawCalendar() {
      const peak = {};
      for (const inc of (this.allIncidents ?? [])) {
        if (!inc.startTime) continue;
        const start = new Date(inc.startTime);
        const end = inc.endTime ? new Date(inc.endTime) : (inc.isActive ? new Date() : start);
        // Mark every calendar day the attack touched (multi-day attacks count each day)
        for (let d = new Date(start.getFullYear(), start.getMonth(), start.getDate()); d <= end; d.setDate(d.getDate() + 1)) {
          const k = Utils.dayKey(d);
          peak[k] = Math.max(peak[k] ?? 0, inc.peakPainLevel ?? 1);
        }
      }
      const cell = 11, gap = 3, padLeft = 28, padTop = 18, weeks = 53;
      const width = weeks * (cell + gap) + padLeft, height = 7 * (cell + gap) + padTop;
      const today = new Date(); today.setHours(23, 59, 59);
      const start = new Date(today);
      start.setDate(start.getDate() - (weeks * 7 - 1) - start.getDay() + (6 - today.getDay()));
      start.setHours(0, 0, 0, 0);
      const cells = [], months = {};
      const cur = new Date(start);
      for (let w = 0; w < weeks; w++) {
        for (let d = 0; d < 7; d++) {
          const key = Utils.dayKey(cur);
          const p = peak[key];
          const x = w * (cell + gap) + padLeft, y = d * (cell + gap) + padTop;
          const future = cur > today;
          const fill = future ? 'transparent' : p ? `var(--pain-${p})` : 'var(--bg-elevated)';
          const label = cur.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
          cells.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}"${future ? ' stroke="var(--border)" stroke-width="0.6"' : ''}><title>${label}${p ? ` — headache (peak ${p})` : ''}</title></rect>`);
          if (d === 0 && cur.getDate() <= 7) months[x] = cur.toLocaleDateString('en-US', { month: 'short' });
          cur.setDate(cur.getDate() + 1);
        }
      }
      const dayLabels = ['', 'Mon', '', 'Wed', '', 'Fri', ''].map((l, i) => l ? `<text x="0" y="${i * (cell + gap) + padTop + cell - 2}" font-size="9" fill="var(--text-muted)">${l}</text>` : '').join('');
      const monthLabels = Object.entries(months).map(([x, l]) => `<text x="${x}" y="11" font-size="9" fill="var(--text-muted)">${l}</text>`).join('');
      const days = Object.keys(peak).filter(k => new Date(k) >= new Date(Date.now() - 365 * 864e5)).length;
      this.calendarDays = days;
      this.calendarSVG = `<svg viewBox="0 0 ${width} ${height}" style="width:100%;min-width:560px">${monthLabels}${dayLabels}${cells.join('')}</svg>`;
    },
    calendarDays: 0,

    get triggerDataAvailable() { return this.incidents.some(i => i.triggers?.length); },

    drawTriggers() {
      if (!this.triggerDataAvailable) return;
      const canvas = document.getElementById('chart-triggers');
      if (canvas) this._charts['triggers'] = Charts.triggers(canvas, this.incidents);
    },

    computeTreatments() {
      const tally = {};
      for (const inc of this.incidents) {
        // Treatments recorded on the attack itself and on each check-in
        for (const list of [inc.treatments, ...(inc.checkIns ?? []).map(ci => ci.treatments)]) {
          for (const t of (list ?? [])) {
            if (!t.effectiveness || t.effectiveness === 'unsure') continue;
            const k = t.id ?? t.name;
            if (!tally[k]) tally[k] = { name: t.name, helpful: 0, somewhat: 0, total: 0 };
            tally[k].total++;
            if (t.effectiveness === 'helpful') tally[k].helpful++;
            if (t.effectiveness === 'somewhat_helpful') tally[k].somewhat++;
          }
        }
      }
      this.treatmentStats = Object.values(tally)
        .map(t => ({ ...t, helpfulPct: Math.round(((t.helpful + t.somewhat * 0.5) / t.total) * 100) }))
        .sort((a, b) => b.helpfulPct - a.helpfulPct || b.total - a.total);
    },

    async drawTrends() {
      if (this.incidents.length < 2) return;
      await new Promise(r => setTimeout(r, 30));
      const canvas = document.getElementById('chart-trends');
      if (canvas) this._charts['trends'] = Charts.trends(canvas, this.incidents);
    },

    destroyChart(key) { if (this._charts[key]) { this._charts[key].destroy(); delete this._charts[key]; } },
    incidentOption(e) { return `${Utils.formatDate(e.startTime)} · ${Lists.typeLabel(e)} · pain ${e.peakPainLevel ?? '?'}`; },
  };
}

// ── Settings ─────────────────────────────────────────────────────────────────

function Settings() {
  return {
    exporting: false,
    importing: false,
    importProgress: 0,
    importStatus: '',
    importError: '',
    newItem: { attackTypes: '', symptoms: '', triggers: '', affectedActivities: '', premonitorySymptoms: '' },
    notifPermission: 'default',
    copied: false,

    customKinds: [
      ['attackTypes', 'customAttackTypes', 'Attack types'],
      ['symptoms', 'customSymptoms', 'Symptoms'],
      ['premonitorySymptoms', 'customProdromeSymptoms', 'Warning signs'],
      ['triggers', 'customTriggers', 'Triggers'],
      ['affectedActivities', 'customAffectedActivities', 'Affected activities'],
    ],

    get settings() { return Alpine.store('data').settings ?? {}; },
    get incidentCount() { return Alpine.store('data').manifest?.incidents?.length ?? 0; },
    get speechSupported() { return Speech.supported(); },

    init() {
      this.notifPermission = Notifications.permission();
      const s = Alpine.store('data').settings;
      if (s) {
        s.notifications = s.notifications ?? { enabled: false, intervalMinutes: 120 };
        for (const [, key] of this.customKinds) s[key] = s[key] ?? [];
      }
    },

    customLabel(entry) { return typeof entry === 'string' ? entry : entry.label; },

    async addItem(kind) {
      const label = this.newItem[kind].trim();
      if (!label) return;
      await Lists.addCustom(kind, label);
      this.newItem[kind] = '';
    },

    removeItem(key, idx) { this.settings[key].splice(idx, 1); this.save(); Inbox.invalidateGuide(); },

    async save() {
      try {
        await Drive.saveSettings(this.settings);
        if (this.settings.notifications?.enabled && Manifest.activeEntry()) Notifications.start(this.settings.notifications.intervalMinutes);
        else Notifications.stop();
      } catch { Toast.error('Could not save settings.'); }
    },

    async requestNotifPermission() {
      const granted = await Notifications.requestPermission();
      this.notifPermission = Notifications.permission();
      if (granted) { Toast.success('Notifications enabled.'); this.settings.notifications.enabled = true; this.save(); }
      else Toast.info('Notification permission denied. Check browser settings.');
    },

    // ── Logging by messaging Claude ──
    get inbox() { return Alpine.store('inbox'); },
    get claudeInstruction() { return Inbox.INSTRUCTION; },
    async checkInbox() { await Inbox.sync({ announce: true }); },
    async copyInstruction() {
      try {
        await navigator.clipboard.writeText(Inbox.INSTRUCTION);
        this.copied = true; setTimeout(() => this.copied = false, 2000);
      } catch { Toast.info('Select the text and copy it manually.'); }
    },

    // ── Import / export ──
    async startImport(event) {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      this.importError = '';
      let incidents;
      try {
        const parsed = JSON.parse(await file.text());
        // Accept a bare array or this app's own JSON backup ({ incidents, settings })
        incidents = Array.isArray(parsed) ? parsed : parsed.incidents;
        if (!Array.isArray(incidents)) throw new Error('Expected a list of incidents.');
        if (incidents.some(i => !i.id || !i.startTime)) throw new Error('Every incident needs an id and startTime.');
      } catch (e) {
        this.importError = 'Invalid file: ' + e.message;
        return;
      }
      const existing = new Set((Alpine.store('data').manifest?.incidents ?? []).map(i => i.id));
      const dupes = incidents.filter(i => existing.has(i.id)).length;
      if (!confirm(`Import ${incidents.length} incidents${dupes ? ` (${dupes} already exist and will be overwritten)` : ''}?`)) return;

      this.importing = true;
      this.importProgress = 0;
      try {
        incidents = incidents.map(i => IncidentFactory.finalize(Zones.migrateIncident(i)));
        await Drive.batchWriteIncidents(incidents, (done, total) => {
          this.importProgress = Math.round((done / total) * 100);
          this.importStatus = `Uploading ${done} of ${total}…`;
        });
        const manifest = Alpine.store('data').manifest;
        const byId = new Map(manifest.incidents.map(e => [e.id, e]));
        for (const inc of incidents) byId.set(inc.id, Manifest.entryFrom(inc));
        manifest.incidents = [...byId.values()];
        Manifest.sortNewest(manifest);
        await Drive.saveManifest(manifest);
        Alpine.store('data').manifest = { ...manifest };
        Alpine.store('data').allIncidents = null;
        Toast.success(`Imported ${incidents.length} incidents.`);
      } catch (e) {
        console.error('Import failed:', e);
        this.importError = 'Upload failed — check your connection and try again.';
        Toast.error('Import failed.');
      } finally {
        this.importing = false;
        this.importStatus = '';
      }
    },

    async exportCSV() {
      this.exporting = true;
      try { ExportCSV.download(await App.loadAllForAnalytics()); Toast.success('CSV downloaded.'); }
      catch { Toast.error('Export failed.'); }
      finally { this.exporting = false; }
    },

    async exportJSON() {
      this.exporting = true;
      try {
        const incidents = await App.loadAllForAnalytics();
        const blob = new Blob([JSON.stringify({ incidents, settings: this.settings }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: `headache-backup-${Utils.dayKey(new Date())}.json` });
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
        Toast.success('JSON downloaded.');
      } catch { Toast.error('Export failed.'); }
      finally { this.exporting = false; }
    },

    signOut() {
      if (!confirm('Sign out? Your data remains safely in your Google Drive.')) return;
      Auth.signOut();
    },
  };
}
