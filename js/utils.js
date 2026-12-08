// Utility helpers

const Utils = {
  /** Generate a UUID v4 using the native browser API */
  uuid() {
    return crypto.randomUUID();
  },

  /** Format a Date or ISO string as "Mon DD, YYYY" */
  formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  },

  /** Format a Date or ISO string as "h:MM AM/PM" */
  formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  },

  /** Format a Date or ISO string for datetime-local input (YYYY-MM-DDTHH:MM) */
  toInputDateTime(iso) {
    if (!iso) {
      const now = new Date();
      iso = now.toISOString();
    }
    const d = new Date(iso);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  /** Convert duration in minutes to human-readable "Xh Ym" */
  formatDuration(minutes) {
    if (!minutes && minutes !== 0) return 'Ongoing';
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}h`;
    return `${h}h ${m}m`;
  },

  /** Calculate duration in minutes between two ISO strings */
  durationMinutes(startIso, endIso) {
    if (!startIso || !endIso) return null;
    return Math.round((new Date(endIso) - new Date(startIso)) / 60000);
  },

  /** Return elapsed time string from startIso until now */
  elapsed(startIso) {
    if (!startIso) return '';
    const diff = Math.floor((Date.now() - new Date(startIso)) / 1000);
    const h = Math.floor(diff / 3600);
    const m = Math.floor((diff % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  },

  /** Return current local ISO string */
  nowISO() {
    return new Date().toISOString();
  },

  /**
   * Debounce a function call.
   * @param {Function} fn
   * @param {number} ms
   */
  debounce(fn, ms) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  },

  /** Deep clone a plain object */
  clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  },

  /** "Today 3:15 PM", "Yesterday 9:02 AM", or "Mar 4 3:15 PM" */
  formatWhen(iso) {
    if (!iso) return '';
    const d = new Date(iso), now = new Date();
    const day = Utils.dayKey(d), today = Utils.dayKey(now);
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const t = Utils.formatTime(iso);
    if (day === today) return `Today ${t}`;
    if (day === Utils.dayKey(y)) return `Yesterday ${t}`;
    const opts = { month: 'short', day: 'numeric' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return `${d.toLocaleDateString('en-US', opts)} ${t}`;
  },

  /** Local calendar day key, YYYY-MM-DD */
  dayKey(d) {
    d = new Date(d);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  },

  /** ISO string with the local UTC offset, e.g. 2026-12-08T14:05:00-08:00 */
  localISO(d = new Date()) {
    const pad = n => String(Math.floor(Math.abs(n))).padStart(2, '0');
    const off = -d.getTimezoneOffset();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
      + `${off >= 0 ? '+' : '-'}${pad(off / 60)}:${pad(off % 60)}`;
  },

  painLabel(n) { return CONFIG.painLabels[n] ?? ''; },

  /** Escape text for safe insertion into HTML strings */
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
};
