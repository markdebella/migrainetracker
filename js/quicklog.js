/**
 * quicklog.js — Speak or type to log an attack, a check-in, or the end of an attack
 *
 *   "Migraine started an hour ago, pain 7, behind my left eye and left temple, nauseous"
 *   "Check in: pain down to 4, took sumatriptan and it helped"
 *   "It's over" / "Headache ended at 3pm"
 *   "Had a tension headache yesterday from 2pm to 6pm, both temples"
 *
 * LocalParser is rule-based and runs entirely in the browser. Its structured
 * result is reviewed and edited by the user before anything is saved.
 * Entries sent by messaging Claude arrive through inbox.js and reuse Quick.execute().
 */

// ── Vocabulary ────────────────────────────────────────────────────────────────

const QL_WORDNUM = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const QL_NUM = '(10|[0-9]|zero|one|two|three|four|five|six|seven|eight|nine|ten)';

const QL_SYMPTOMS = {
  photophobia:  /light[- ]?sensitiv|sensitiv\w* to (the )?light|photophob|light (hurts|bothers)|bright lights? (hurt|bother)/,
  phonophobia:  /sound[- ]?sensitiv|noise[- ]?sensitiv|sensitiv\w* to (sound|noise)|phonophob|(sound|noise)s? (hurt|bother)/,
  neck_pain:    /neck (pain|hurts|ache|is sore)|sore neck|stiff neck/,
  nausea:       /nause|queasy|sick to my stomach|feel(ing)? sick/,
  vomiting:     /vomit|threw up|throwing up|puk(e|ed|ing)/,
  throbbing:    /throb|pound|pulsing|pulsat/,
  worse_moving: /worse (when|with|if) (i )?(mov|walk|bend)|movement makes|moving makes/,
  brain_fog:    /brain ?fog|foggy|confus|can'?t think|hard to think|can'?t concentrate/,
  tinnitus:     /ringing|tinnitus/,
  aura_visual:  /visual aura|\baura\b|zig ?zag|sparkl|blind spot|flashing lights|seeing spots/,
  aura_sensory: /sensory aura/,
  numbness:     /numb|pins and needles|tingl(e|ing|y) (in|on) (my )?(face|arm|hand|fingers|lip)/,
  dizziness:    /dizz|vertigo|light[- ]?headed|room (is )?spinning/,
  fatigue:      /exhaust|fatigue|so tired|really tired|wiped out|drained/,
};

const QL_PREMONITORY = {
  yawning:                  /yawn/,
  mood_changes:             /irritab|moody|mood (swing|change)|cranky/,
  food_cravings:            /crav/,
  muscle_stiffness:         /muscle stiff|stiff (muscles|shoulders)/,
  tingling_neck:            /tingl\w* (in |on )?(my )?neck/,
  tingling_head:            /tingl\w* (in |on )?(my )?(head|scalp)/,
  neck_stiffness:           /stiff neck|neck (was |is |felt )?stiff/,
  prodrome_fatigue:         /tired|fatigue|exhaust/,
  prodrome_light_sensitive: /light[- ]?sensitiv|sensitiv\w* to light/,
  prodrome_headache:        /dull headache|mild headache/,
};

const QL_TRIGGERS = {
  rebound:          /rebound|medication overuse/,
  sleep_disruption: /(bad|poor|little|no|interrupted|broken|terrible|not enough) sleep|slept (badly|poorly|terribly)|didn'?t sleep|insomnia|woke up (a lot|several times|in the night)/,
  posture:          /posture|hunch|slouch/,
  stress:           /stress|anxious|anxiety|overwhelm/,
  dehydration:      /dehydrat|didn'?t drink (enough )?water|not enough water/,
  weather:          /weather|storm|barometric|pressure (change|drop)|front coming/,
  alcohol:          /alcohol|wine|beer|hangover|cocktail|drinking last night/,
  caffeine:         /caffeine withdrawal|(too much|no|missed|skipped|didn'?t have( my)?) (coffee|caffeine)/,
  skipped_meals:    /skipped (a |my )?(meal|breakfast|lunch|dinner)|didn'?t eat|hadn'?t eaten|fasting/,
  bright_light:     /bright (light|sun)|glare|sunlight/,
  strong_smells:    /smell|perfume|odou?r|fumes|cologne/,
  screen_time:      /screen|computer|monitor|on my phone/,
  hormonal:         /hormon|period|menstrua|my cycle/,
  exertion:         /exercis|workout|work out|exertion|gym|lifting|\bran\b|running/,
  neck_pain_trig:   /(from|because of|after) (my )?neck/,
};

const QL_TREATMENTS = [
  ['sumatriptan_inj',  /(sumatriptan|suma|imitrex)\w*.{0,20}(inject|shot|pen)|(inject|shot|pen).{0,20}(sumatriptan|suma|imitrex)/],
  ['sumatriptan_oral', /sumatriptan|\bsuma\b|imitrex/],
  ['topiramate',       /topiramate|topamax/],
  ['aspirin',          /aspirin|excedrin|bayer/],
  ['ibuprofen',        /ibuprofen|advil|motrin/],
  ['acetaminophen',    /acetaminophen|tylenol|paracetamol/],
  ['rizatriptan',      /rizatriptan|maxalt/],
  ['naratriptan',      /naratriptan|amerge/],
  ['ergotamine',       /ergotamine|cafergot|dhe\b/],
  ['marijuana',        /marijuana|cannabis|weed|edible|\bthc\b|\bcbd\b/],
  ['caffeine_med',     /caffeine pill/],
  ['ice_packs',        /ice ?pack|\bice\b/],
  ['hot_shower',       /hot shower|shower/],
  ['dark_room',        /dark room|lay in the dark|lying in the dark/],
  ['sleep',            /\bnap(ped)?\b|slept it off|went to (bed|sleep)|sleeping/],
  ['cold_compress',    /cold compress|cold cloth|cold towel/],
  ['massage',          /massag/],
  ['meditation',       /meditat|breathing exercise/],
  ['fresh_air',        /fresh air|went outside|walk outside/],
  ['caffeine_drink',   /coffee|espresso|caffeinated|energy drink|\bcoke\b|\btea\b/],
  ['lying_flat',       /lay down|lying down|laid down|lie down|lying flat/],
];

const QL_TYPES = [
  ['thunderclap_precursor', /thunderclap precursor|pre[- ]?thunderclap/],
  ['thunderclap',  /thunderclap/],
  ['cluster',      /cluster/],
  ['tension',      /tension/],
  ['sinus',        /sinus headache/],
  ['cervicogenic', /cervicogenic/],
  ['hemiplegic',   /hemiplegic/],
  ['vestibular',   /vestibular/],
  ['migraine',     /migraine/],
];

// ── Local (on-device) parser ─────────────────────────────────────────────────

const LocalParser = {
  num(w) { return w == null ? null : (QL_WORDNUM[w] ?? parseInt(w, 10)); },

  painLevel(t) {
    const pats = [
      new RegExp(`\\b${QL_NUM}\\s*(?:/|out of|on a scale of)\\s*(?:10|ten)\\b`),
      new RegExp(`\\b(?:pain|level|severity|intensity)(?: level)?(?:\\s+(?:is|was|at|of|now|right now|about|around|down to|up to|dropped to|went to|is at|is now|of a|of an|a|an)|:|,)*\\s+${QL_NUM}\\b(?!\\s*(?:am|pm|a\\.m|p\\.m|:|o'?clock|minutes?|mins?|hours?|hrs?))`),
      new RegExp(`\\b(?:it'?s|its|i'?m|at|down to|up to|now)\\s+(?:at\\s+)?(?:a|an)\\s+${QL_NUM}\\b(?!\\s*(?:am|pm|:|o'?clock|minutes?|hours?))`),
      new RegExp(`\\b(?:a|an)\\s+${QL_NUM}\\s+(?:pain|headache|migraine)\\b`),
      // A bare number set off by punctuation: "migraine right now, 6, left eye"
      new RegExp(`(?:^|[,;:])\\s*${QL_NUM}\\s*(?=[,;.]|\\s*$)`),
    ];
    for (const re of pats) {
      const m = t.match(re);
      if (m) { const n = this.num(m[1]); if (n >= 1 && n <= 10) return n; }
    }
    if (/\b(worst|unbearable|excruciating|10 ?out)\b/.test(t)) return 10;
    if (/\bsevere\b/.test(t)) return 8;
    if (/\bmoderate\b/.test(t)) return 5;
    if (/\bmild\b/.test(t)) return 3;
    return null;
  },

  /** Parse a clock time like "3pm", "3:30 pm", "15:30", "noon" relative to `base` day */
  clock(str, base, preferPast = true) {
    str = str.trim();
    let h, m = 0;
    if (/noon/.test(str)) h = 12;
    else if (/midnight/.test(str)) h = 0;
    else {
      const mm = str.match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/);
      if (!mm) return null;
      h = +mm[1]; m = +(mm[2] ?? 0);
      const ap = mm[3]?.[0];
      if (ap === 'p' && h < 12) h += 12;
      if (ap === 'a' && h === 12) h = 0;
      if (!ap && h <= 12 && preferPast) {
        // No am/pm: choose the most recent past occurrence of h or h+12
        const d1 = new Date(base); d1.setHours(h, m, 0, 0);
        const d2 = new Date(base); d2.setHours(h === 12 ? 12 : h + 12, m, 0, 0);
        const now = new Date();
        const cands = [d1, d2].filter(d => d <= now);
        if (cands.length) return cands.sort((a, b) => b - a)[0];
      }
    }
    if (h > 23 || m > 59) return null;
    const d = new Date(base); d.setHours(h, m, 0, 0);
    return d;
  },

  /** Extract { start, end, at } Date objects from relative/absolute phrases */
  times(t) {
    const now = new Date();
    const base = new Date(now);
    if (/\byesterday\b/.test(t)) base.setDate(base.getDate() - 1);
    const lastNight = new Date(now); lastNight.setDate(lastNight.getDate() - 1);
    const TIME = '(\\d{1,2}(?::\\d{2})?\\s*(?:a\\.?m\\.?|p\\.?m\\.?)?|noon|midnight)';
    const res = {};

    const range = t.match(new RegExp(`\\bfrom\\s+(?:about\\s+|around\\s+)?${TIME}\\s+(?:to|until|till|through)\\s+(?:about\\s+|around\\s+)?${TIME}`));
    if (range) {
      res.start = this.clock(range[1], base);
      res.end = this.clock(range[2], base, false);
      if (res.start && res.end && res.end < res.start) {
        // Ended after midnight / or start was the previous evening
        if (res.end > now || /\byesterday\b|\blast night\b/.test(t)) res.end.setDate(res.end.getDate() + 1);
        else res.start.setDate(res.start.getDate() - 1);
      }
    }

    const ago = t.match(new RegExp(`\\b(${QL_NUM.slice(1, -1)}|\\d+(?:\\.\\d+)?|an?|half an?|a couple(?: of)?|a few)\\s*(minutes?|mins?|hours?|hrs?|h)\\s+ago\\b`));
    if (ago) {
      const q = { a: 1, an: 1, 'half a': 0.5, 'half an': 0.5, 'a couple': 2, 'a couple of': 2, 'a few': 3 }[ago[1]] ?? this.num(ago[1]) ?? parseFloat(ago[1]);
      const ms = /^h/.test(ago[2]) ? q * 3600e3 : q * 60e3;
      res.at = new Date(now - ms);
    }

    if (!res.at) {
      const at = t.match(new RegExp(`\\b(?:at|around|about|since|by|@)\\s+(?:about\\s+|around\\s+)?${TIME}(?!\\s*(?:/|out of|minutes?|mins?|hours?))`));
      if (at && (/[ap]\.?m|:|noon|midnight/.test(at[1]) || /\b(since|started|began|ended|stopped|at around|around)\b/.test(t))) {
        res.at = this.clock(at[1], base);
      }
    }
    if (!res.at && !res.start) {
      const parts = [
        [/\bthis morning\b|\bwoke up with\b/, 7], [/\bthis afternoon\b/, 14],
        [/\bthis evening\b|\btonight\b/, 19], [/\b(started|began|since|from|came on|hit me|kicked in|got it|had it) last night\b/, 22],
      ];
      for (const [re, h] of parts) {
        if (re.test(t)) { const d = new Date(h === 22 ? lastNight : base); d.setHours(h, 0, 0, 0); if (d <= now) res.at = d; break; }
      }
    }

    const lasted = t.match(new RegExp(`\\blasted\\s+(?:about\\s+|around\\s+)?(${QL_NUM.slice(1, -1)}|\\d+(?:\\.\\d+)?|an?)\\s*(hours?|hrs?|minutes?|mins?)`));
    if (lasted) {
      const q = { a: 1, an: 1 }[lasted[1]] ?? this.num(lasted[1]) ?? parseFloat(lasted[1]);
      res.durationMs = (/^h/.test(lasted[2]) ? 3600e3 : 60e3) * q;
    }
    return res;
  },

  matchMap(t, map) { return Object.entries(map).filter(([, re]) => re.test(t)).map(([id]) => id); },

  treatments(t) {
    const out = [];
    const clauses = t.split(/[,.;]|\bthen\b|\bbut\b/);
    const effOf = s =>
      /\b(didn'?t|did not|doesn'?t|not|no|isn'?t|wasn'?t)\b.{0,15}\b(help|work)/.test(s) ? 'unhelpful'
      : /\b(a little|a bit|somewhat|kind of|sort of|slightly|partially|some)\b.{0,15}\b(help|work|better)/.test(s)
        || /\b(help|work)\w*\s+(a little|a bit|somewhat|slightly|some|partially)\b/.test(s)
        || /\btook the edge off\b/.test(s) ? 'somewhat_helpful'
      : /\b(helped|helping|working|worked|better|relief|knocked it out|fixed it)\b/.test(s) ? 'helpful'
      : null;
    const all = Lists.treatments();
    for (const clause of clauses) {
      for (const [id, re] of QL_TREATMENTS) {
        if (!re.test(clause) || out.some(x => x.id === id)) continue;
        if (id === 'sumatriptan_oral' && out.some(x => x.id === 'sumatriptan_inj')) continue;
        const def = all.find(x => x.id === id);
        out.push({ id, name: def.label, type: def.type, effectiveness: effOf(clause) });
      }
    }
    // Single treatment + effectiveness phrased in a separate clause ("took advil. it helped")
    if (out.length === 1 && !out[0].effectiveness) out[0].effectiveness = effOf(t);
    return out;
  },

  intent(t, hasActive, times) {
    const endWords = /\b(end(ed|ing|s)?|over|gone|finished|stopp?ed|done|resolved|went away|broke|subsided|cleared|it'?s passed|passed|session end)\b/;
    const startWords = /\b(start(ed|ing|s)?|began|begin(ning|s)?|new (attack|migraine|headache)|coming on|kicked in|hit me|i'?ve got|i got|i have|having|woke up with|log (a|an)|another (migraine|headache))\b/;
    const checkWords = /\b(check[- ]?in|update|still|currently|right now|now at|now|down to|up to|took|tried)\b/;
    const isEnd = endWords.test(t) && !/\b(not|isn'?t|hasn'?t|won'?t) (\w+ )?(over|gone|ending|finished|done)\b/.test(t);
    const hasRange = !!(times.start && times.end) || !!times.durationMs;
    if (hasActive) {
      if (isEnd) return 'end';
      return 'checkin';
    }
    if (hasRange || (isEnd && (startWords.test(t) || /\b(yesterday|last night|earlier|had)\b/.test(t)))) return 'past';
    if (isEnd) return 'end';          // will warn: no active attack
    if (checkWords.test(t) && !startWords.test(t) && /\bcheck[- ]?in\b/.test(t)) return 'checkin';
    return 'start';
  },

  parse(text, ctx) {
    const t = ' ' + text.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ') + ' ';
    const times = this.times(t);
    const intent = this.intent(t, ctx.hasActive, times);
    const hasPremonitoryCue = /\b(before|earlier|leading up|warning|prodrome|beforehand|first)\b/.test(t);

    let type = null;
    for (const [id, re] of QL_TYPES) if (re.test(t)) { type = id; break; }

    const r = Quick.emptyResult(intent);
    r.painLevel = this.painLevel(t);
    r.type = type;
    r.zones = Zones.fromText(t);
    r.symptoms = this.matchMap(t, QL_SYMPTOMS);
    r.triggers = this.matchMap(t, QL_TRIGGERS);
    r.premonitory = hasPremonitoryCue ? this.matchMap(t, QL_PREMONITORY) : [];
    // A prodrome symptom shouldn't also be counted as a current symptom
    if (r.premonitory.includes('prodrome_fatigue')) r.symptoms = r.symptoms.filter(s => s !== 'fatigue');
    r.treatments = this.treatments(t);
    r.note = text.trim();

    if (intent === 'past') {
      r.startTime = times.start ?? times.at ?? null;
      r.endTime = times.end ?? (r.startTime && times.durationMs ? new Date(+r.startTime + times.durationMs) : null);
      if (!r.startTime && r.endTime && times.durationMs) r.startTime = new Date(+r.endTime - times.durationMs);
    } else if (intent === 'start') {
      r.startTime = times.start ?? times.at ?? null;
    } else if (intent === 'end') {
      r.endTime = times.end ?? times.at ?? null;
    } else {
      r.timestamp = times.at ?? null;
    }
    for (const k of ['startTime', 'endTime', 'timestamp']) if (r[k] instanceof Date) r[k] = r[k].toISOString();
    r.engine = 'local';
    return r;
  },
};

// ── Shared: result shape + executor ──────────────────────────────────────────

const Quick = {
  emptyResult(intent = 'start') {
    return {
      intent, painLevel: null, type: null, zones: [], symptoms: [], premonitory: [], triggers: [],
      treatments: [], startTime: null, endTime: null, timestamp: null, note: '', engine: 'local',
    };
  },

  context() {
    const a = Manifest.activeEntry();
    return { hasActive: !!a, activeStart: a?.startTime ?? null, activeType: a ? Lists.typeLabel(a) : null };
  },

  async interpret(text) {
    return LocalParser.parse(text, Quick.context());
  },

  union(a, b) { return [...new Set([...(a ?? []), ...(b ?? [])])]; },

  _checkInFrom(r, timestamp) {
    const ci = IncidentFactory.blankCheckIn(timestamp);
    ci.painLevel = r.painLevel;
    ci.symptoms = [...r.symptoms];
    ci.treatments = r.treatments.map(t => ({ ...t }));
    ci.painLocations = Zones.fromIds(r.zones);
    ci.note = r.note;
    ci.source = r.engine === 'chat' ? 'claude-chat' : 'voice';
    return ci;
  },

  _hasCheckInData(r) { return r.painLevel || r.treatments.length || r.zones.length || r.symptoms.length; },

  /** Save a reviewed result. Returns the incident. */
  async execute(r) {
    const now = Utils.nowISO();

    if (r.intent === 'start' || r.intent === 'past') {
      const inc = IncidentFactory.blank();
      if (r.type) inc.type = r.type;
      inc.startTime = r.startTime || now;
      inc.painLocations = Zones.fromIds(r.zones);
      inc.symptoms = [...r.symptoms];
      inc.premonitorySymptoms = [...r.premonitory];
      inc.triggers = [...r.triggers];
      inc.notes = r.note;
      if (Quick._hasCheckInData(r)) {
        const ci = Quick._checkInFrom(r, r.intent === 'past' ? inc.startTime : (r.timestamp || now));
        ci.note = '';           // the transcript already lives in the incident notes
        inc.checkIns.push(ci);
      }
      if (r.intent === 'past') {
        if (!r.endTime) throw new Error('Add an end time to save a past attack.');
        if (new Date(r.endTime) < new Date(inc.startTime)) throw new Error('End time is before the start time.');
        inc.endTime = r.endTime;
        await App.saveIncident(inc, { close: true, silent: true });
      } else {
        await App.startAttack(inc);
      }
      return inc;
    }

    const inc = await App.loadActiveIncident();
    if (!inc) throw new Error('There is no active attack. Switch to "Start" or "Past" to log a new one.');
    inc.symptoms = Quick.union(inc.symptoms, r.symptoms);
    inc.triggers = Quick.union(inc.triggers, r.triggers);
    inc.premonitorySymptoms = Quick.union(inc.premonitorySymptoms, r.premonitory);

    if (r.intent === 'checkin') {
      await App.addCheckIn(inc, Quick._checkInFrom(r, r.timestamp || now));
      return inc;
    }
    // end
    const endTime = r.endTime || now;
    if (new Date(endTime) < new Date(inc.startTime)) throw new Error('End time is before the attack started.');
    if (Quick._hasCheckInData(r) || r.note) {
      inc.checkIns = inc.checkIns ?? [];
      inc.checkIns.push(Quick._checkInFrom(r, endTime));
    }
    await App.endAttack(inc, endTime);
    return inc;
  },
};

// ── Speech recognition wrapper ────────────────────────────────────────────────

const Speech = {
  supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },

  /** Start listening. Calls onText(finalText, interimText) and onEnd(). Returns a stop() fn. */
  listen({ onText, onEnd, onError }) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = true;
    rec.continuous = true;
    let finalText = '';
    let silenceTimer;
    const armSilence = () => { clearTimeout(silenceTimer); silenceTimer = setTimeout(() => rec.stop(), 2500); };
    rec.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript + ' ';
        else interim += r[0].transcript;
      }
      onText(finalText.trim(), interim.trim());
      armSilence();
    };
    rec.onerror = e => { clearTimeout(silenceTimer); onError?.(e.error); };
    rec.onend = () => { clearTimeout(silenceTimer); onEnd?.(finalText.trim()); };
    rec.start();
    armSilence();
    return () => rec.stop();
  },
};

// ── Alpine component: Quick Log sheet ─────────────────────────────────────────

function QuickLogSheet() {
  return {
    text: '',
    interim: '',
    listening: false,
    parsing: false,
    saving: false,
    result: null,
    error: '',
    zoneView: 'front',
    _stop: null,

    get open() { return Alpine.store('ui').quickLogOpen; },
    get canSpeak() { return Speech.supported(); },
    get ctx() { return Quick.context(); },
    get examples() {
      return this.ctx.hasActive
        ? ['Pain is down to 4, took ibuprofen and it helped a little', 'Now throbbing behind my left eye, nauseous', 'It\'s over, ended about 20 minutes ago']
        : ['Migraine started an hour ago, pain 7, left temple and behind my left eye', 'Woke up with a headache at the back of my head, pain 5, bad sleep', 'Had a tension headache yesterday from 2pm to 6pm, both temples'];
    },

    init() {
      this.$watch('open', v => {
        if (v) {
          this.reset();
          const autoMic = Alpine.store('ui').quickLogMic;
          Alpine.store('ui').quickLogMic = false;
          if (autoMic && this.canSpeak) this.$nextTick(() => this.toggleMic());
          else this.$nextTick(() => this.$refs.input?.focus());
        } else this.stopMic();
      });
    },

    reset() { this.text = ''; this.interim = ''; this.result = null; this.error = ''; this.zoneView = 'front'; },
    close() { this.stopMic(); Alpine.store('ui').quickLogOpen = false; },

    toggleMic() {
      if (this.listening) { this.stopMic(); return; }
      this.error = '';
      const prefix = this.text ? this.text.trim() + ' ' : '';
      try {
        this._stop = Speech.listen({
          onText: (fin, interim) => { this.text = (prefix + fin).trim(); this.interim = interim; },
          onEnd: () => {
            this.listening = false; this.interim = ''; this._stop = null;
            if (this.text.trim() && !this.result) this.interpret();
          },
          onError: err => {
            this.listening = false;
            this.error = err === 'not-allowed' ? 'Microphone permission was denied.' : err === 'no-speech' ? 'Didn\'t catch that — try again or type instead.' : `Speech error: ${err}`;
          },
        });
        this.listening = true;
      } catch (e) {
        this.error = 'Speech recognition is not available in this browser.';
      }
    },

    stopMic() { if (this._stop) this._stop(); this._stop = null; this.listening = false; },

    useExample(ex) { this.text = ex; this.interpret(); },

    async interpret() {
      const text = this.text.trim();
      if (!text) return;
      this.stopMic();
      this.parsing = true; this.error = '';
      try {
        this.result = await Quick.interpret(text);
        this.zoneView = this.result.zones.some(z => z.startsWith('back')) && !this.result.zones.some(z => z.startsWith('front')) ? 'back' : 'front';
      } catch (e) {
        this.error = 'Could not interpret that: ' + e.message;
      } finally { this.parsing = false; }
    },

    // ── Review helpers ──
    intentLabel(i) { return { start: 'Start attack', checkin: 'Check-in', end: 'End attack', past: 'Past attack' }[i]; },
    intentWarning() {
      const r = this.result; if (!r) return '';
      if ((r.intent === 'checkin' || r.intent === 'end') && !this.ctx.hasActive) return 'No attack is active right now.';
      if (r.intent === 'start' && this.ctx.hasActive) return 'An attack is already active — end it first, or log this as a check-in.';
      if (r.intent === 'past' && !r.endTime) return 'Add an end time for a past attack.';
      return '';
    },
    zoneSvg() { return Zones.svg(this.zoneView, { selected: this.result?.zones ?? [], interactive: true, labels: true, color: this.result?.painLevel ? `var(--pain-${this.result.painLevel})` : undefined }); },
    onZoneClick(e) {
      const id = e.target.closest('[data-zone]')?.dataset.zone; if (!id) return;
      const z = this.result.zones; const i = z.indexOf(id); i >= 0 ? z.splice(i, 1) : z.push(id);
    },
    zoneCount(view) { return (this.result?.zones ?? []).filter(z => z.startsWith(view)).length; },
    removeFrom(arr, id) { const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); },
    label(kind, id) { return Lists.label(kind, id); },
    effLabel(e) { return { helpful: 'helped', somewhat_helpful: 'helped a little', unhelpful: 'didn\'t help', unsure: 'unsure' }[e] ?? ''; },
    cycleEff(t) {
      const order = [null, 'helpful', 'somewhat_helpful', 'unhelpful', 'unsure'];
      t.effectiveness = order[(order.indexOf(t.effectiveness) + 1) % order.length];
    },
    toInput(iso) { return iso ? Utils.toInputDateTime(iso) : ''; },
    fromInput(v) { return v ? new Date(v).toISOString() : null; },
    get timeFields() {
      const r = this.result; if (!r) return [];
      return { start: [['startTime', 'Started']], past: [['startTime', 'Started'], ['endTime', 'Ended']], checkin: [['timestamp', 'Time']], end: [['endTime', 'Ended']] }[r.intent];
    },

    async confirm() {
      if (!this.result || this.saving) return;
      this.saving = true; this.error = '';
      try {
        const inc = await Quick.execute(this.result);
        const msg = { start: 'Attack started.', checkin: 'Check-in saved.', end: 'Attack ended.', past: 'Past attack saved.' }[this.result.intent];
        Toast.success(msg);
        this.close();
        Router.go('log', { id: inc.id });
      } catch (e) {
        this.error = e.message || 'Could not save.';
      } finally { this.saving = false; }
    },
  };
}
