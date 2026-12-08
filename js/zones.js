/**
 * zones.js — Head pain-zone registry, rendering, and migration
 *
 * Zone outlines were traced pixel-for-pixel from the dotted boundaries in
 * img/head-front.png and img/head-back.png (470×740), so the clickable areas
 * line up exactly with the artwork and tile the head with no gaps.
 *
 * Naming is anatomical: on the FRONT view the viewer's right is the patient's
 * LEFT; on the BACK view the viewer's right is the patient's RIGHT.
 *
 * Zone schema history (incident.zoneSchema):
 *   undefined/1 — older SVG overlays whose IDs did not match the artwork
 *                 (e.g. "front_jaw_*" actually covered the cheeks)
 *   2           — current traced zones (this file)
 */

const Zones = (() => {
  const SCHEMA = 2;
  const VIEWS = ['front', 'back'];
  const VIEWBOX = '0 0 470 740';

  // ── Traced geometry (lx/ly = label anchor at the zone's visual centre) ──
  const PATHS = {
    front: {
      front_forehead_right: { lx: 142, ly: 144, d: 'M235 15 L217 15 L188 19 L142 31 L114 44 L88 62 L73 79 L49 114 L42 128 L38 142 L35 162 L34 194 L41 194 L54 208 L55 212 L60 217 L60 219 L71 232 L76 232 L81 229 L140 237 L197 240 L202 244 L208 244 L213 241 L231 241 L234 239Z' },
      front_forehead_left: { lx: 328, ly: 143, d: 'M236 15 L235 238 L238 241 L258 241 L262 244 L267 244 L272 240 L308 239 L316 237 L348 235 L390 228 L402 230 L422 202 L430 194 L435 193 L433 153 L427 128 L418 109 L398 80 L387 67 L374 55 L353 42 L338 35 L313 26 L288 20 L252 15Z' },
      front_temple_right: { lx: 50, ly: 312, d: 'M35 195 L33 217 L33 275 L29 283 L18 292 L15 298 L15 313 L17 319 L20 344 L22 349 L26 381 L31 397 L35 405 L39 407 L53 392 L58 385 L59 381 L68 371 L68 366 L72 361 L72 357 L76 353 L78 341 L81 338 L81 332 L83 330 L83 323 L85 321 L85 281 L83 278 L81 263 L78 260 L78 255 L75 251 L75 247 L72 244 L71 233 L59 219 L59 217 L54 212 L53 208 L41 195Z' },
      front_temple_left: { lx: 420, ly: 310, d: 'M430 195 L419 207 L417 212 L402 231 L403 236 L400 239 L400 243 L396 247 L396 252 L393 255 L393 261 L391 263 L391 269 L389 271 L389 277 L387 279 L386 287 L386 313 L387 322 L389 324 L389 330 L391 333 L391 339 L393 341 L393 346 L396 349 L396 354 L400 358 L400 363 L404 367 L403 371 L413 382 L413 385 L418 390 L418 392 L431 406 L433 406 L438 400 L442 389 L454 316 L454 298 L451 291 L442 284 L438 278 L436 255 L435 195Z' },
      front_eye_right: { lx: 146, ly: 302, d: 'M74 233 L72 235 L73 244 L76 247 L76 251 L79 255 L79 260 L82 263 L82 269 L86 281 L87 305 L86 321 L84 323 L82 338 L79 341 L77 353 L73 357 L73 361 L69 366 L69 370 L81 375 L123 381 L169 384 L176 388 L196 386 L203 383 L206 307 L204 245 L195 241 L175 241 L166 239 L162 240 L152 238 L140 238 L84 230Z' },
      front_nose: { lx: 235, ly: 350, d: 'M210 243 L205 246 L207 313 L204 382 L207 385 L218 387 L262 386 L268 382 L265 351 L265 246 L258 242 L238 242 L236 240 L233 240 L231 242Z' },
      front_eye_left: { lx: 326, ly: 319, d: 'M399 231 L390 229 L370 233 L320 239 L316 238 L308 240 L272 241 L266 245 L266 351 L269 383 L275 386 L285 385 L293 388 L300 384 L348 380 L395 373 L397 371 L402 370 L402 366 L399 363 L399 358 L395 354 L395 349 L392 346 L392 341 L390 339 L390 333 L388 330 L388 324 L386 322 L385 313 L386 279 L388 277 L388 271 L390 269 L392 255 L395 252 L395 247 L399 243 L399 239 L402 236 L402 234Z' },
      front_cheek_right: { lx: 106, ly: 430, d: 'M177 389 L172 386 L131 383 L107 379 L104 380 L93 377 L90 378 L86 376 L77 375 L73 372 L68 372 L60 381 L59 385 L54 392 L39 408 L39 411 L51 423 L55 432 L60 462 L66 482 L74 482 L93 493 L97 493 L105 487 L112 485 L118 481 L121 481 L129 477 L139 469 L141 469 L159 451 L172 430 L172 425 L175 422 L178 403Z' },
      front_cheek_left: { lx: 364, ly: 429, d: 'M294 388 L293 405 L295 417 L297 419 L297 424 L299 426 L299 431 L305 439 L305 442 L324 464 L345 479 L356 484 L359 484 L373 493 L378 493 L399 481 L404 482 L409 465 L411 447 L415 433 L422 419 L429 411 L430 406 L417 392 L417 390 L412 385 L412 382 L402 371 L397 372 L395 374 L389 374 L379 377 L362 378 L357 380 L331 383 L328 382 L311 385 L300 385Z' },
      front_mouth: { lx: 236, ly: 505, d: 'M186 387 L179 390 L179 403 L176 422 L173 425 L173 430 L160 451 L141 470 L139 470 L129 478 L105 488 L99 492 L99 495 L117 510 L148 542 L148 544 L154 550 L154 553 L159 558 L159 562 L164 567 L164 571 L168 575 L168 580 L172 584 L172 590 L175 593 L175 599 L178 603 L178 609 L180 612 L179 623 L183 628 L205 638 L224 642 L248 642 L252 640 L257 640 L282 630 L293 621 L292 610 L294 608 L294 601 L297 598 L297 592 L300 589 L300 583 L304 579 L304 574 L308 570 L308 567 L312 562 L312 558 L317 553 L318 549 L328 536 L345 518 L360 505 L363 504 L372 495 L372 493 L335 474 L314 455 L304 442 L304 439 L298 431 L298 426 L296 424 L296 419 L294 417 L292 405 L293 393 L290 388 L285 386 L275 387 L271 384 L266 384 L262 387 L218 388 L210 387 L205 384 L196 387Z' },
      front_jaw_right: { lx: 127, ly: 544, d: 'M69 483 L68 487 L73 499 L93 528 L155 603 L173 620 L177 621 L179 612 L176 607 L177 603 L174 599 L174 593 L171 590 L171 584 L167 580 L167 575 L163 571 L163 567 L158 562 L158 558 L153 553 L153 550 L147 544 L147 542 L117 511 L97 494 L93 494 L74 483Z' },
      front_jaw_left: { lx: 346, ly: 541, d: 'M401 483 L397 483 L378 494 L373 494 L363 505 L360 506 L345 519 L319 549 L318 553 L313 558 L313 562 L310 565 L309 570 L305 574 L305 579 L301 583 L301 589 L298 592 L298 598 L295 601 L295 608 L293 610 L294 619 L297 619 L316 602 L378 527 L393 505 L402 487Z' },
      front_neck: { lx: 363, ly: 626, d: 'M60 621 L60 627 L75 647 L95 667 L129 691 L151 702 L170 709 L193 715 L226 719 L245 719 L278 715 L310 706 L335 695 L354 684 L375 668 L396 647 L411 626 L410 620 L393 601 L371 558 L368 559 L328 609 L312 625 L287 643 L276 648 L256 654 L240 656 L214 654 L194 648 L181 642 L159 626 L145 612 L100 557 L98 557 L91 577 L82 595 L73 608Z' },
    },
    back: {
      back_crown_left: { lx: 133, ly: 175, d: 'M233 17 L217 17 L184 22 L142 33 L113 46 L87 64 L71 81 L49 113 L40 132 L35 150 L33 165 L31 278 L27 287 L29 287 L29 285 L34 279 L44 279 L46 281 L127 290 L175 293 L233 294Z' },
      back_crown_right: { lx: 333, ly: 173, d: 'M234 18 L234 294 L295 293 L343 290 L424 281 L426 279 L435 280 L436 277 L434 244 L434 194 L431 149 L427 135 L418 115 L395 79 L387 70 L367 54 L354 46 L326 33 L286 22 L244 17Z' },
      back_occipital_left: { lx: 138, ly: 387, d: 'M19 292 L13 303 L13 316 L17 333 L22 364 L22 373 L26 392 L33 409 L49 427 L52 433 L57 460 L64 485 L75 509 L91 531 L94 530 L103 494 L107 486 L111 484 L115 486 L116 490 L106 532 L175 538 L233 539 L233 295 L194 295 L142 291 L137 292 L46 282 L44 280 L33 281 L29 288 L25 291Z' },
      back_occipital_right: { lx: 330, ly: 387, d: 'M437 281 L426 280 L424 282 L333 292 L328 291 L298 294 L234 296 L234 539 L291 538 L360 532 L351 497 L349 494 L350 487 L354 485 L357 486 L360 490 L372 533 L376 532 L391 510 L404 482 L414 436 L422 421 L436 406 L440 396 L453 323 L454 302 L452 297 L440 287Z' },
      back_neck_left: { lx: 157, ly: 623, d: 'M105 534 L99 559 L91 583 L78 607 L59 628 L58 633 L60 637 L75 654 L99 677 L123 693 L144 704 L167 713 L182 717 L212 722 L233 722 L233 540 L194 540Z' },
      back_neck_right: { lx: 310, ly: 624, d: 'M360 533 L311 538 L234 541 L235 722 L248 722 L280 717 L317 706 L338 697 L358 685 L376 671 L392 655 L407 636 L407 627 L394 615 L386 604 L378 589Z' },
    },
  };

  // ── Human labels ──────────────────────────────────────────────────────────
  const META = {
    front_forehead_right: { label: 'Right Forehead',   short: 'R forehead', side: 'right' },
    front_forehead_left:  { label: 'Left Forehead',    short: 'L forehead', side: 'left'  },
    front_temple_right:   { label: 'Right Temple',     short: 'R temple',   side: 'right' },
    front_temple_left:    { label: 'Left Temple',      short: 'L temple',   side: 'left'  },
    front_eye_right:      { label: 'Right Eye / Brow', short: 'R eye',      side: 'right' },
    front_eye_left:       { label: 'Left Eye / Brow',  short: 'L eye',      side: 'left'  },
    front_nose:           { label: 'Nose / Sinus',     short: 'Sinus',      side: 'center' },
    front_cheek_right:    { label: 'Right Cheek',      short: 'R cheek',    side: 'right' },
    front_cheek_left:     { label: 'Left Cheek',       short: 'L cheek',    side: 'left'  },
    front_mouth:          { label: 'Mouth / Chin',     short: 'Mouth',      side: 'center' },
    front_jaw_right:      { label: 'Right Jaw',        short: 'R jaw',      side: 'right' },
    front_jaw_left:       { label: 'Left Jaw',         short: 'L jaw',      side: 'left'  },
    front_neck:           { label: 'Throat',           short: 'Throat',     side: 'center' },
    back_crown_left:      { label: 'Left Crown',       short: 'L crown',    side: 'left'  },
    back_crown_right:     { label: 'Right Crown',      short: 'R crown',    side: 'right' },
    back_occipital_left:  { label: 'Left Occipital',   short: 'L occipital', side: 'left' },
    back_occipital_right: { label: 'Right Occipital',  short: 'R occipital', side: 'right' },
    back_neck_left:       { label: 'Left Neck',        short: 'L neck',     side: 'left'  },
    back_neck_right:      { label: 'Right Neck',       short: 'R neck',     side: 'right' },
  };

  // Legacy (schema < 2) → current IDs. Arrays allow one-to-many.
  const LEGACY = {
    front_face_left: ['front_eye_left'],   front_face_right: ['front_eye_right'],
    front_jaw_left:  ['front_cheek_left'], front_jaw_right:  ['front_cheek_right'],
    front_chin_left: ['front_jaw_left'],   front_chin_right: ['front_jaw_right'],
    front_forehead_center: ['front_nose'], front_crown: ['back_crown_left', 'back_crown_right'],
    front_chin: ['front_mouth'],
    back_crown: ['back_crown_left', 'back_crown_right'],
    back_occipital_center: ['back_occipital_left', 'back_occipital_right'],
    back_neck_center: ['back_neck_left', 'back_neck_right'],
    back_lower_skull: ['back_occipital_left'], back_lower_skull_right: ['back_occipital_right'],
    back_ear_left: ['back_occipital_left'], back_ear_right: ['back_occipital_right'],
  };

  const ALL_IDS = Object.keys(META);
  const viewOf = id => id.split('_')[0];

  function emptyLocations() {
    return { front: { regions: [], pins: [] }, back: { regions: [], pins: [] } };
  }

  /** Map a list of region ids from an older schema to current ids (dedupes). */
  function migrateRegions(ids) {
    const out = [];
    for (const id of ids ?? []) {
      for (const m of (LEGACY[id] ?? [id])) if (!out.includes(m)) out.push(m);
    }
    return out;
  }

  /** Normalise any painLocations object to the current schema (in place-safe copy). */
  function migrateLocations(locs, schema) {
    const out = emptyLocations();
    if (!locs) return out;
    for (const v of VIEWS) {
      const src = locs[v] ?? {};
      const regions = schema >= SCHEMA ? [...(src.regions ?? [])] : migrateRegions(src.regions);
      // A legacy id may have migrated across views (e.g. front_crown → back_crown_*)
      for (const r of regions) {
        const target = META[r] ? viewOf(r) : v;
        if (!out[target].regions.includes(r)) out[target].regions.push(r);
      }
      out[v].pins = (src.pins ?? []).map(p => ({ x: +p.x, y: +p.y }));
    }
    // Keep the retired side views untouched so no data is ever lost
    if (locs.left)  out.left  = locs.left;
    if (locs.right) out.right = locs.right;
    return out;
  }

  /** Upgrade a full incident (and its check-ins) to the current zone schema. */
  function migrateIncident(inc) {
    if (!inc) return inc;
    const schema = inc.zoneSchema ?? 1;
    inc.painLocations = migrateLocations(inc.painLocations, schema);
    for (const ci of (inc.checkIns ?? [])) {
      if (ci.painLocations) ci.painLocations = migrateLocations(ci.painLocations, schema);
    }
    inc.zoneSchema = SCHEMA;
    return inc;
  }

  /** Flat list of current zone ids selected across views. */
  function selected(locs) {
    if (!locs) return [];
    return VIEWS.flatMap(v => (locs[v]?.regions ?? []).filter(r => META[r]));
  }

  /** Merge zones from `add` into `into` (mutates `into`). */
  function mergeInto(into, add) {
    for (const v of VIEWS) {
      into[v] = into[v] ?? { regions: [], pins: [] };
      for (const r of (add?.[v]?.regions ?? [])) if (!into[v].regions.includes(r)) into[v].regions.push(r);
    }
    return into;
  }

  /** Build a painLocations object from a flat id list. */
  function fromIds(ids) {
    const locs = emptyLocations();
    for (const id of ids) if (META[id] && !locs[viewOf(id)].regions.includes(id)) locs[viewOf(id)].regions.push(id);
    return locs;
  }

  const label = id => META[id]?.label ?? String(id).replace(/^(front|back|left|right)_/, '').replace(/_/g, ' ');
  const short = id => META[id]?.short ?? label(id);

  /** Readable summary, merging L/R pairs: "Both temples, L eye, L occipital" */
  function summary(ids, max = 6) {
    const set = new Set(ids.filter(i => META[i]));
    const parts = [];
    const seen = new Set();
    for (const id of ALL_IDS) {
      if (!set.has(id) || seen.has(id)) continue;
      const m = id.match(/^(.*)_(left|right)$/);
      if (m) {
        const twin = `${m[1]}_${m[2] === 'left' ? 'right' : 'left'}`;
        if (set.has(twin)) {
          seen.add(twin);
          const base = META[id].label.replace(/^(Left|Right) /, '');
          parts.push(`${base} (both)`);
          continue;
        }
      }
      parts.push(short(id));
    }
    return parts.length > max ? parts.slice(0, max).join(', ') + ` +${parts.length - max}` : parts.join(', ');
  }

  // ── Rendering ─────────────────────────────────────────────────────────────

  function heatColor(t) {
    // 0 → soft violet, 1 → hot red-orange
    const stops = [[124, 106, 255], [236, 72, 153], [249, 115, 22]];
    const seg = t < 0.5 ? 0 : 1;
    const lt = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    const [a, b] = [stops[seg], stops[seg + 1]];
    return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * lt)).join(',')})`;
  }

  /**
   * Render one head view as an SVG string.
   * opts.selected   — Set/array of selected zone ids
   * opts.heat       — { zoneId: count } for heatmap mode
   * opts.interactive— adds hover/click affordances
   * opts.color      — fill colour for selected zones
   * opts.labels     — show short labels on selected zones
   * opts.compact    — thumbnail mode (no labels, thinner strokes)
   */
  function svg(view, opts = {}) {
    const sel = new Set(opts.selected ?? []);
    const heat = opts.heat;
    const maxHeat = heat ? Math.max(1, ...Object.values(heat)) : 1;
    const color = opts.color ?? 'var(--zone-selected)';
    const cls = ['head-svg', opts.interactive ? 'is-interactive' : '', opts.compact ? 'is-compact' : ''].join(' ');
    const paths = [];
    const labels = [];
    for (const [id, z] of Object.entries(PATHS[view] ?? {})) {
      let style = '';
      let c = 'zone';
      if (heat) {
        const n = heat[id] ?? 0;
        if (n) { c += ' is-heat'; style = `fill:${heatColor(n / maxHeat)};fill-opacity:${(0.35 + 0.55 * n / maxHeat).toFixed(2)}`; }
      } else if (sel.has(id)) {
        c += ' is-selected';
        style = `fill:${color}`;
      }
      const title = heat ? `${label(id)}: ${heat[id] ?? 0} attack${heat[id] === 1 ? '' : 's'}` : label(id);
      paths.push(`<path class="${c}" data-zone="${id}" d="${z.d}" style="${style}"${opts.interactive ? ` role="button" tabindex="0" aria-pressed="${sel.has(id)}" aria-label="${label(id)}"` : ''}><title>${title}</title></path>`);
      const showLabel = !opts.compact && ((opts.labels && sel.has(id)) || (heat && heat[id]));
      if (showLabel) {
        const text = heat ? String(heat[id]) : short(id).replace(/^[LR] /, '');
        labels.push(`<text class="zone-label${heat ? ' is-count' : ''}" x="${z.lx}" y="${z.ly}">${text}</text>`);
      }
    }
    return `<svg class="${cls}" viewBox="${VIEWBOX}" xmlns="http://www.w3.org/2000/svg" aria-label="${view} of head">`
      + `<image href="img/head-${view}.png" x="0" y="0" width="470" height="740" class="head-img"/>`
      + paths.join('') + labels.join('') + `</svg>`;
  }

  // ── Natural-language matching (used by Quick Log) ───────────────────────

  // [pattern, base zone (without side), default view-side behaviour]
  const PHRASES = [
    [/\b((whole|entire|full|all of my) head|all over( my head)?|everywhere)\b/, ['front_forehead', 'front_temple', 'back_crown', 'back_occipital']],
    [/\b(top of (my |the )?head|crown|vertex)\b/, ['back_crown']],
    [/\b(back of (my |the )?head|occipital|base of (my |the )?skull|skull base|occiput)\b/, ['back_occipital']],
    [/\b(behind (my |the )?ears?|ear|ears)\b/, ['back_occipital']],
    [/\b(throat|front of (my |the )?neck)\b/, ['front_neck']],
    [/\b(neck|nape)\b/, ['back_neck']],
    [/\b(temples?|side of (my |the )?head)\b/, ['front_temple']],
    [/\b(eyes?|eyeballs?|brows?|eyebrows?|eye socket|orbital)\b/, ['front_eye']],
    [/\b(forehead|frontal)\b/, ['front_forehead']],
    [/\b(sinus(es)?|nose|bridge of (my |the )?nose)\b/, ['front_nose']],
    [/\b(cheeks?|cheekbones?)\b/, ['front_cheek']],
    [/\b(jaw|jawline|tmj)\b/, ['front_jaw']],
    [/\b(teeth|tooth|mouth|chin|gums?)\b/, ['front_mouth']],
  ];
  const CENTER = new Set(['front_nose', 'front_mouth', 'front_neck']);

  /**
   * Extract zone ids from free text. Sides come from the same clause
   * ("left temple", "behind my right eye"), else inherit the last side named
   * in the utterance, else both sides.
   */
  function fromText(text) {
    const t = ` ${text.toLowerCase()} `;
    const clauses = t.split(/[,.;]|\band\b|\bthen\b|\bbut\b|\balso\b|\bplus\b/);
    const out = new Set();
    // If the whole utterance names exactly one side, unsided zones default to it
    const noSide = x => x.replace(/\bright (now|away|after|before|when|then)\b|\ball right\b/g, '');
    const L = /\bleft\b/.test(t), R = /\bright\b/.test(noSide(t));
    let lastSide = L !== R ? (L ? 'left' : 'right') : null;
    for (let clause of clauses) {
      const both = /\b(both|either|two|bilateral)\b|\b(temples|eyes|cheeks)\b/.test(clause);
      const sides = [];
      if (/\bleft\b/.test(clause)) sides.push('left');
      if (/\bright\b/.test(noSide(clause))) sides.push('right');
      const side = both ? 'both' : (sides.length === 1 ? sides[0] : sides.length > 1 ? 'both' : null);
      let hit = false;
      for (const [re, bases] of PHRASES) {
        if (!re.test(clause)) continue;
        hit = true;
        clause = clause.replace(re, ' ');   // stop "back of head" also matching "head"
        for (const b of bases) {
          if (CENTER.has(b)) { out.add(b); continue; }
          const s = side ?? lastSide ?? 'both';
          if (s === 'both') { out.add(`${b}_left`); out.add(`${b}_right`); }
          else out.add(`${b}_${s}`);
        }
      }
      if (side && side !== 'both') lastSide = side;
      else if (side === 'both' && hit) lastSide = null;
    }
    return [...out].filter(id => META[id]);
  }

  return {
    SCHEMA, VIEWS, META, ALL_IDS,
    emptyLocations, migrateLocations, migrateIncident, migrateRegions,
    selected, mergeInto, fromIds, label, short, summary, svg, fromText, viewOf,
  };
})();
