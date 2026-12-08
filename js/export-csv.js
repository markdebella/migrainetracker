/**
 * export-csv.js — Doctor-readable CSV export
 *
 * Generates a CSV entirely in the browser and triggers a download.
 * One row per incident. Multi-value fields joined with " | ".
 * Check-ins are summarized (not expanded to separate rows).
 */

const ExportCSV = {

  /** Convert a list of IDs to human labels (built-in and custom items) */
  _labels(kind, ids) { return Lists.labels(kind, ids, ' | '); },

  /** Collect all treatments from incident-level + check-ins */
  _allTreatments(incident) {
    const treatments = [];
    for (const t of (incident.treatments ?? [])) treatments.push(t);
    for (const ci of (incident.checkIns ?? [])) {
      for (const t of (ci.treatments ?? [])) treatments.push(t);
    }
    return treatments;
  },

  /** Summarize treatments for the CSV */
  _treatmentSummary(incident) {
    const all = {};
    for (const t of ExportCSV._allTreatments(incident)) {
      if (!all[t.id]) all[t.id] = { name: t.name, ratings: [] };
      if (t.effectiveness) all[t.id].ratings.push(t.effectiveness);
    }
    return Object.values(all)
      .map(({ name, ratings }) => {
        if (!ratings.length) return name;
        const rating = ratings[ratings.length - 1]; // most recent rating
        const label = { helpful:'(helped)', somewhat_helpful:'(somewhat)', unhelpful:'(no help)', unsure:'(unsure)' }[rating] ?? '';
        return `${name} ${label}`.trim();
      })
      .join(' | ');
  },

  /** Find the most helpful treatment across incident + check-ins */
  _mostHelpful(incident) {
    const helpers = [];
    for (const t of ExportCSV._allTreatments(incident)) {
      if (t.effectiveness === 'helpful') helpers.push(t.name);
    }
    return [...new Set(helpers)].join(' | ');
  },

  /** Escape a value for CSV */
  _cell(value) {
    if (value == null) return '';
    let s = String(value);
    // Neutralise spreadsheet formula injection from free-text fields
    if (/^[=+\-@\t]/.test(s) && isNaN(+s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  },

  /** Build a CSV row array and stringify */
  _row(cells) {
    return cells.map(ExportCSV._cell).join(',');
  },

  /**
   * Generate and download a CSV for all incidents.
   * @param {Array} incidents  — full incident objects
   */
  download(incidents) {
    const HEADERS = [
      'Date',
      'Start Time',
      'End Time',
      'Duration',
      'Type',
      'Peak Pain (1–10)',
      'Pain Locations',
      'Pain Location Over Time',
      'Warning Signs (Before Attack)',
      'Symptoms',
      'Triggers',
      'Affected Activities',
      'Treatments (with Effectiveness)',
      'Most Helpful Treatment',
      'Notes',
      'Check-in Count',
    ];

    const rows = [ExportCSV._row(HEADERS)];

    const sorted = [...incidents].sort((a, b) => new Date(a.startTime) - new Date(b.startTime));

    for (const inc of sorted) {
      // Pain location: readable zone names (patient's left/right)
      const allRegions = Zones.selected(inc.painLocations).map(Zones.label);
      const pinCount = Zones.VIEWS.reduce((n, v) => n + (inc.painLocations?.[v]?.pins?.length ?? 0), 0);
      if (pinCount > 0) allRegions.push(`${pinCount} precise pin${pinCount !== 1 ? 's' : ''}`);
      // How the location changed across check-ins
      const movement = (inc.checkIns ?? [])
        .filter(ci => Zones.selected(ci.painLocations).length)
        .map(ci => `${Utils.formatTime(ci.timestamp)}: ${Zones.summary(Zones.selected(ci.painLocations), 99)}`)
        .join(' → ');
      const type = Lists.typeLabel(inc);

      rows.push(ExportCSV._row([
        inc.startTime ? new Date(inc.startTime).toLocaleDateString('en-US') : '',
        inc.startTime ? new Date(inc.startTime).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' }) : '',
        inc.endTime   ? new Date(inc.endTime).toLocaleString('en-US', { month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit' }) : '',
        inc.durationMinutes ? Utils.formatDuration(inc.durationMinutes) : (inc.isActive ? 'Ongoing' : ''),
        type,
        inc.peakPainLevel ?? '',
        allRegions.join(' | '),
        movement,
        ExportCSV._labels('premonitorySymptoms', inc.premonitorySymptoms),
        ExportCSV._labels('symptoms',            inc.symptoms),
        ExportCSV._labels('triggers',            inc.triggers),
        ExportCSV._labels('affectedActivities',  inc.affectedActivities),
        ExportCSV._treatmentSummary(inc),
        ExportCSV._mostHelpful(inc),
        inc.notes ?? '',
        (inc.checkIns?.length ?? 0).toString(),
      ]));
    }

    const csv  = rows.join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `headache-log-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },
};
