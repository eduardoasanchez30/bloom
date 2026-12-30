// Bloom's program logic: pure functions with no screen code, shared by index.html and tests.html.
const Logic = (() => {
  'use strict';
  const P = globalThis.PROGRAM;
  const LIFTS = ['A', 'B', 'C'];
  const CARDIO = ['cardio1', 'cardio2', 'cardio3'];
  const TYPES = [...LIFTS, ...CARDIO, 'test', 'extra'];
  const isLift = t => LIFTS.includes(t);
  const MIN = 60000;

  /* ---------- dates (always local time) ---------- */
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return dayKey(d); };
  const diffDays = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 864e5);
  const weekday = k => (parseKey(k).getDay() + 6) % 7; // Monday = 0
  const weekStart = k => addDays(k, -weekday(k));
  const snapStart = k => (weekday(k) === 0 ? k : addDays(weekStart(k), 7));

  /* ---------- where she is in the plan ---------- */
  function planWeek(programWeek, fastTrack) {
    const w = Math.max(1, Math.min(programWeek, fastTrack === true ? P.fastWeeks : P.weeks));
    if (fastTrack !== true || w <= 2) return w;
    if (w <= 5) return w + 2;  // her weeks 3-5 follow weeks 5-7
    if (w === 6) return 8;     // light week and test
    return w + 2;              // her weeks 7-10 follow weeks 9-12
  }
  const phaseOf = plan => (plan <= 4 ? 'learn' : plan <= 8 ? 'build' : 'strong');
  const isLight = plan => P.lightWeeks.includes(plan);
  const isTest = plan => P.testWeeks.includes(plan);
  function weekInfo(profile, today) {
    const total = profile.fastTrack === true ? P.fastWeeks : P.weeks;
    const days = diffDays(profile.startDate, today);
    const mk = (state, week, plan, more) => ({ state, week, total, plan, phase: phaseOf(plan), light: isLight(plan), test: isTest(plan), ...more });
    if (days < 0) return mk('before', 1, 1, { daysUntil: -days });
    const raw = Math.floor(days / 7) + 1;
    if (raw <= total) return mk('active', raw, planWeek(raw, profile.fastTrack));
    const r = profile.repeatFrom;
    if (r && r <= today) { const n = Math.floor(diffDays(r, today) / 7) % 4; return mk('repeat', n + 1, 9 + n, { total: 4 }); }
    return mk('finished', total, 12);
  }

  /* ---------- lifting numbers ---------- */
  // opts: fewer (light version of today), noJumps, backSquat, equipment, swaps {id: name}
  function resolveWorkout(type, plan, opts = {}) {
    const phase = phaseOf(plan), out = [];
    const cut = isLight(plan) || opts.fewer ? 1 : 0;
    for (const row of P.workouts[type].rows) {
      row[phase].forEach((c, i) => {
        let id = phase === 'strong' && row.strongIds ? row.strongIds[i] : row.ids[phase];
        if (phase === 'strong' && row.strongOption && opts.backSquat) id = row.strongOption;
        const ex = P.exercises[id];
        if (ex.jump && opts.noJumps) return;
        const swap = (opts.swaps && opts.swaps[id]) || autoSwap(id, opts.equipment);
        const sw = swap && ex.swaps && ex.swaps.find(s => s.name === swap);
        out.push({
          id, name: swap || ex.name, base: ex.name, swap: swap || null, kind: sw ? sw.kind : ex.kind,
          sets: Math.max(1, c.sets - cut), lo: c.lo, hi: c.hi, unit: c.unit, per: c.per, left: c.left,
          rest: row.rest, restSec: row.restSec, noFail: ex.noFail,
        });
      });
    }
    return out;
  }
  function autoSwap(id, equipment) {
    if (!equipment) return null;
    for (const e of P.equipment) if (equipment[e.id] === false && e.swaps && e.swaps[id]) return e.swaps[id];
    return null;
  }
  const noSwapFor = (id, equipment) => P.equipment.some(e => equipment && equipment[e.id] === false && e.none && e.none.includes(id));
  const target = e => `${e.sets} × ${e.lo === e.hi ? e.lo : e.lo + '–' + e.hi}${e.unit === 's' ? ' s' : ''}${e.per ? (e.per === 'way' ? ' each way' : ' each ' + e.per) : ''}`;

  /* ---------- cardio ---------- */
  const seg = (label, min, kind) => ({ label, sec: min === null ? null : Math.round(min * 60), kind });
  const lightRounds = n => Math.ceil(n * 2 / 3);
  // mode: run | stair | bike | elliptical. easy: the sore-legs version (same minutes, all easy).
  function cardioPlan(type, plan, opts = {}) {
    const phase = phaseOf(plan), light = isLight(plan);
    const mode = opts.mode || P.cardio[type === 'extra' ? 'cardio2' : type].mode;
    const run = mode === 'run', climb = mode === 'stair';
    let segs, text;
    if (type === 'extra') { segs = [seg('Easy', opts.minutes || 10, 'easy')]; text = P.text.extraStair; }
    else if (type === 'test') { segs = [seg('12-minute test', P.cardio.test.minutes, 'hard')]; text = P.cardio.test.text; }
    else {
      const c = P.cardio[type], d = c[phase]; text = d.text;
      if (type !== 'cardio3' && light) { segs = [seg('Easy', c.light, 'easy')]; text = `${c.light} min easy`; }
      else if (type === 'cardio1') {
        if (phase === 'learn') segs = [seg('Steady', d.easy, 'easy')];
        else {
          segs = [seg('Easy', d.easy, 'easy')];
          for (let i = 0; i < d.reps; i++) { segs.push(seg('Tempo', d.tempo, 'tempo')); if (i < d.reps - 1) segs.push(seg('Jog', d.jog, 'rest')); }
          segs.push(seg('Easy', d.total - segs.reduce((s, x) => s + x.sec, 0) / 60, 'easy'));
        }
      } else if (type === 'cardio2') {
        segs = [seg('Steady', d.total - d.fast, 'easy')];
        if (d.fast) segs.push(seg('Faster', d.fast, 'tempo'));
      } else {
        const rounds = light ? lightRounds(d.rounds) : d.rounds;
        const words = climb ? ['Fast climb', 'Slow climb'] : run ? { learn: ['Fast', 'Jog'], build: ['Hard', 'Jog'], strong: ['Near-sprint', 'Walk'] }[phase] : ['Hard', 'Easy'];
        segs = [];
        for (let i = 1; i <= rounds; i++) segs.push({ ...seg(words[0], d.hard / 60, 'hard'), round: i, rounds }, { ...seg(words[1], d.rest / 60, 'rest'), round: i, rounds });
        if (light) text = `${rounds} × ${text.split(' × ').slice(1).join(' × ')}`;
        // TODO: check. program.md gives no StairMaster or bike version of the hill sprints, so they are left out off the run.
        if (d.hills && run) for (let i = 1; i <= d.hills; i++) segs.push({ ...seg('Hill sprint', d.hillSec / 60, 'hard'), round: i, rounds: d.hills, hill: true }, { ...seg('Walk down', null, 'rest'), round: i, rounds: d.hills, hill: true });
        if (d.hills && !run) text = text.split(', then')[0];
      }
    }
    if (opts.easy && type !== 'extra') {
      // Timed minutes only; the walk-downs have no set time.
      const min = Math.round(segs.reduce((s, x) => s + (x.sec || 0), 0) / 60);
      segs = [seg('Easy', min, 'easy')]; text = `${min} min easy`;
    }
    const minutes = segs.reduce((s, x) => s + (x.sec || 0), 0) / 60;
    return { type, mode, segs, text, minutes, light, needsDrills: run && !opts.easy && (type === 'cardio3' || type === 'test') };
  }

  /* ---------- timers: built on stored timestamps, never on counted ticks ---------- */
  const newTimer = (segs, now) => ({ segs, idx: 0, at: now, pausedAt: null, spent: 0, done: false });
  // Moves through every segment that has passed since the last look. Returns how many changes happened.
  function tick(t, now) {
    let n = 0;
    while (!t.done && !t.pausedAt) {
      const s = t.segs[t.idx].sec;
      if (s === null || now - t.at < s * 1000) break;
      t.at += s * 1000; t.spent += s * 1000; n++;
      if (t.idx === t.segs.length - 1) t.done = true; else t.idx++;
    }
    return n;
  }
  const segElapsed = (t, now) => (t.done ? 0 : Math.max(0, (t.pausedAt || now) - t.at));
  const segLeft = (t, now) => { const s = t.segs[t.idx].sec; return t.done ? 0 : s === null ? null : Math.max(0, s * 1000 - segElapsed(t, now)); };
  function nextSeg(t, now) { t.spent += segElapsed(t, now); t.at = now; if (t.pausedAt) t.pausedAt = now; if (t.idx === t.segs.length - 1) t.done = true; else t.idx++; }
  function pause(t, now) { if (t.pausedAt) { t.at += now - t.pausedAt; t.pausedAt = null; } else t.pausedAt = now; }
  const timerMs = (t, now) => t.spent + segElapsed(t, now);

  /* ---------- the week, with missed sessions ---------- */
  const succ = t => LIFTS[(LIFTS.indexOf(t) + 1) % 3];
  // done: 7 arrays of finished session types (Mon-Sun). today: 0-6, or 7 for a week that is over.
  // Replays the week a day at a time, so a missed lift moves, a missed cardio is skipped,
  // lifts are never on back-to-back days, Sunday stays rest and cardio drops first.
  function planDays({ first = 'A', done, today, undo = false, liftedBefore = false }) {
    let lifts = [0, 1, 2].map(i => ({ type: LIFTS[(LIFTS.indexOf(first) + i) % 3], slot: i * 2 }));
    let cardio = CARDIO.map((type, i) => ({ type, slot: i * 2 + 1 }));
    let last = liftedBefore ? -1 : -9;
    const days = [], missed = [];
    const assign = from => {
      const map = {}; let prev = last;
      for (const l of lifts) {
        let d = Math.max(l.slot, from, prev + 2);
        if (d > 5) break;
        map[d] = l.type; prev = d;
      }
      let left = [...cardio];
      for (let d = from; d <= 5; d++) {
        if (map[d]) continue;
        // Its own day first. The hard intervals only ever run on Saturday, with Sunday's rest behind them.
        const pick = left.find(c => c.slot === d) || left.find(c => c.slot <= d && c.type !== 'cardio3');
        if (pick) { map[d] = pick.type; left = left.filter(c => c !== pick); }
      }
      return map;
    };
    let map = {};
    for (let d = 0; d < 7; d++) {
      const did = done[d].map(t => (t === 'test' ? 'cardio3' : t)).filter(t => t !== 'extra');
      if (d <= today) map = assign(d);
      const planned = map[d] || null;
      const past = d < today;
      const liftDone = did.find(isLift);
      let status = 'rest';
      if (did.length) status = 'done'; else if (planned) status = past ? 'missed' : 'planned';
      days.push({ planned, done: done[d], status });
      if (did.length) {
        lifts = lifts.filter(l => !did.includes(l.type));
        cardio = cardio.filter(c => !did.includes(c.type));
        if (liftDone) last = d;
      }
      if (past && !did.length && planned) {
        missed.push(planned);
        if (!isLift(planned) || undo) { lifts = lifts.filter(l => l.type !== planned); cardio = cardio.filter(c => c.type !== planned); }
      }
      // Once today is finished, what's left is planned from tomorrow on.
      if (d === today && did.length) map = { ...assign(d + 1), [d]: planned };
    }
    const lastPlanned = succ(succ(first));
    const placed = new Set(days.filter((x, d) => d >= today && x.status === 'planned').map(x => x.planned));
    const carry = lifts.map(l => l.type).filter(t => !placed.has(t));
    const base = {}; [0, 2, 4].forEach((d, i) => { base[d] = LIFTS[(LIFTS.indexOf(first) + i) % 3]; }); CARDIO.forEach((c, i) => { base[i * 2 + 1] = c; });
    const moved = days.some((x, d) => x.status === 'planned' && x.planned !== base[d]) || carry.length > 0;
    return { days, carry, dropped: cardio.map(c => c.type).filter(t => !placed.has(t)), missed, moved, next: carry[0] || succ(lastPlanned) };
  }
  function doneByDay(sessions, start) {
    const out = [[], [], [], [], [], [], []];
    for (const s of sessions) { const d = diffDays(start, s.date); if (d >= 0 && d < 7) out[d].push(s.type); }
    return out;
  }
  // Rebuilds every week since the start, so an unfinished lift carries on in A, B, C order.
  function weekSchedule(state, dateKey, today) {
    const target = weekStart(dateKey), begin = state.profile.startDate;
    let first = 'A', res = null;
    for (let w = begin; w <= target; w = addDays(w, 7)) {
      const d = diffDays(w, today);
      const lifted = state.sessions.some(s => s.date === addDays(w, -1) && isLift(s.type));
      res = planDays({ first, done: doneByDay(state.sessions, w), today: Math.max(0, Math.min(7, d)), undo: !!(state.undoWeeks || {})[w], liftedBefore: lifted });
      if (d < 0) res.days.forEach(x => { if (x.status === 'missed') x.status = 'planned'; });
      first = res.next;
    }
    return res;
  }
  // Safety rule for the start button: no lifting the day after lifting, or on a Sunday.
  function liftBlocked(sessions, today) {
    if (weekday(today) === 6) return 'sunday';
    if (sessions.some(s => isLift(s.type) && s.date === addDays(today, -1))) return 'yesterday';
    if (sessions.some(s => isLift(s.type) && s.date === today)) return 'today';
    return null;
  }

  /* ---------- lift history ---------- */
  const liftKey = e => e.id + (e.swap ? '~' + e.swap : '');
  function history(sessions, key) {
    return sessions.filter(s => isLift(s.type)).sort((a, b) => a.date.localeCompare(b.date)).flatMap(s => (s.exercises || [])
      .filter(e => liftKey(e) === key).map(e => ({ date: s.date, light: !!s.light, id: s.id, pain: !!e.pain, target: e, sets: e.sets.filter(x => x.done) }))).filter(h => h.sets.length || h.pain);
  }
  const better = (a, b) => a.weight > b.weight || (a.weight === b.weight && a.reps > b.reps);
  const bestSet = sets => sets.reduce((b, s) => (!b || better(s, b) ? s : b), null);

  // TODO: check. program.md says 2–5 lb steps for dumbbells and machines, the app brief says 2.5–5. The app uses 2.5 and 5.
  const stepFor = (id, kind, steps) => (steps && steps[id]) || (kind === 'db' ? 2.5 : 5);
  // Top of the rep range on every set, with the right reps left, raises the weight next time.
  function suggest(e, hist, steps) {
    const past = hist.filter(h => h.sets.length);
    if (!past.length) return null;
    const prev = past[past.length - 1], top = Math.max(...prev.sets.map(s => s.weight));
    const need = prev.target.left, hi = prev.target.hi;
    const all = prev.sets.length >= prev.target.sets.length;
    const hit = all && !prev.pain && prev.sets.every(s => s.weight === top && s.reps >= hi && (s.repsLeft == null ? need == null : s.repsLeft >= (need == null ? 1 : need)));
    if (e.kind === 'body') return { weight: 0, reps: e.lo, up: false };
    if (hit) return { weight: top + stepFor(e.id, e.kind, steps), reps: e.lo, up: true, step: stepFor(e.id, e.kind, steps) };
    const lastReps = Math.min(...prev.sets.map(s => s.reps));
    return { weight: top, reps: Math.max(e.lo, Math.min(e.hi, lastReps)), up: false };
  }
  // Stuck: at least two weeks of sessions with no heavier weight and no extra rep at the same weight.
  function plateau(hist, today) {
    const h = hist.filter(x => x.sets.length && !x.light);
    if (h.length < 3) return false;
    const last = h[h.length - 1];
    if (diffDays(last.date, today) > 14 || !(bestSet(last.sets).weight > 0)) return false;
    const base = [...h].reverse().find(x => diffDays(x.date, last.date) >= 14);
    if (!base) return false;
    const b = bestSet(base.sets), sameRange = base.target.hi === last.target.hi;
    return sameRange && !h.some(x => x.date > base.date && better(bestSet(x.sets), b));
  }
  function newBests(session, sessions) {
    const earlier = sessions.filter(s => s.id !== session.id && s.date <= session.date), out = [];
    for (const e of session.exercises || []) {
      const done = e.sets.filter(s => s.done); if (!done.length || e.kind === 'body') continue;
      const all = history(earlier, liftKey(e)).flatMap(h => h.sets); if (!all.length) continue;
      const maxW = Math.max(...all.map(s => s.weight)), b = bestSet(done);
      if (b.weight > maxW) { out.push({ id: e.id, name: e.name, type: 'weight', weight: b.weight, reps: b.reps }); continue; }
      const r = done.find(s => all.some(a => a.weight === s.weight) && all.every(a => a.weight !== s.weight || a.reps < s.reps));
      if (r) out.push({ id: e.id, name: e.name, type: 'reps', weight: r.weight, reps: r.reps });
    }
    return out;
  }
  function cardioImproved(session, sessions) {
    const c = session.cardio; if (!c) return false;
    const prev = sessions.filter(s => s.type === session.type && s.id !== session.id && s.date < session.date && s.cardio && s.cardio.mode === c.mode);
    if (!prev.length) return false;
    const more = f => prev.every(s => (s.cardio[f] || 0) < (c[f] || 0)) && prev.some(s => s.cardio[f]);
    return more('distance') || (session.type !== 'test' && (more('minutes') || more('rounds')));
  }
  function platesFor(weight, bar) {
    let side = (weight - bar) / 2; const plates = [];
    if (side < 0) return { plates, left: weight - bar };
    for (const p of [45, 25, 10, 5, 2.5]) while (side >= p) { plates.push(p); side -= p; }
    return { plates, left: side * 2 };
  }

  /* ---------- cardio totals and pain ---------- */
  function cardioMinutes(sessions, dateKey) {
    const w = weekStart(dateKey), end = addDays(w, 7);
    return Math.round(sessions.filter(s => s.cardio && s.date >= w && s.date < end).reduce((n, s) => n + (Number(s.cardio.minutes) || 0), 0));
  }
  // Pain on the last two runs: suggest the StairMaster or bike for the next week.
  function shinSwap(sessions, today) {
    const runs = sessions.filter(s => s.cardio && s.cardio.mode === 'run' && s.date <= today).sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
    return runs.length === 2 && runs.every(s => s.cardio.pain) && diffDays(runs[1].date, today) <= 7;
  }

  /* ---------- sleep, goals, streaks ---------- */
  function sleepHours(s) {
    if (!s || !s.bed || !s.wake) return null;
    const m = t => { const [h, x] = t.split(':').map(Number); return h * 60 + x; };
    const d = (m(s.wake) - m(s.bed) + 1440) % 1440;
    return d ? d / 60 : null;
  }
  const freeDayOf = (state, dateKey) => { const w = weekStart(dateKey); return (state.freeDays || {})[w] || addDays(w, state.profile.settings.freeDay); };
  const isFree = (state, dateKey) => freeDayOf(state, dateKey) === dateKey;
  // She can move this week's free day unless it has already gone by.
  const canMoveFree = (state, today) => freeDayOf(state, today) > today;
  // TODO: check. program.md counts 4 goals on a free day (movement, sleep, water, stretching). The app brief says 5, adding Training done, so the app uses 5.
  const FOOD = ['protein', 'meals', 'produce', 'calcium'];
  const count = a => (a || []).filter(Boolean).length;
  /* ---------- food log: amounts to reach, never a limit ---------- */
  const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'], NUTR = ['cal', 'protein', 'carbs', 'calcium', 'iron'];
  function foodDay(state, dateKey) {
    const list = state.profile.settings.foodLog ? (state.foodLog || {})[dateKey] || [] : [];
    const total = { cal: 0, protein: 0, carbs: 0, calcium: 0, iron: 0 }, meals = {}; let v = 0, d = 0;
    MEALS.forEach(m => { meals[m] = { items: [], cal: 0, p: false }; });
    list.forEach((e, i) => { NUTR.forEach(k => { total[k] += (e[k] || 0) * e.qty; }); const m = meals[e.meal]; m.items.push({ ...e, i }); m.cal += (e.cal || 0) * e.qty; if (e.p) m.p = true; v += (e.v || 0) * e.qty; d += (e.d || 0) * e.qty; });
    return { list, total, meals, produce: Math.floor(v + 1e-9), calcium: Math.floor(d + 1e-9) };
  }
  // What she tapped plus what the food log already shows, so nothing is entered twice.
  function foodGoals(state, dateKey) {
    const g = state.dailyGoals[dateKey] || {}, f = foodDay(state, dateKey), log = { protein: MEALS.map(m => f.meals[m].p), meals: [...MEALS.map(m => f.meals[m].items.length > 0), false], produce: f.produce, calcium: f.calcium };
    const or = (a, b) => b.map((x, i) => x || !!(a || [])[i]);
    return { log, protein: or(g.protein, log.protein), meals: or(g.meals, log.meals), produce: Math.max(g.produce || 0, log.produce), calcium: Math.max(g.calcium || 0, log.calcium) };
  }
  // The last 3 fully logged days in the past week all came in under the minimum.
  function lowFood(state, today) {
    const days = [];
    for (let i = 1; i <= 7 && days.length < 3; i++) { const k = addDays(today, -i), f = foodDay(state, k); if (!isFree(state, k) && MEALS.slice(0, 3).every(m => f.meals[m].items.length)) days.push(f.total.cal); }
    return days.length === 3 && days.every(c => c < P.need.cal);
  }
  function mealFood(items, name, makes) {
    const o = { name, serving: '1 serving', p: items.some(e => e.p) };
    [...NUTR, 'v', 'd'].forEach(k => { o[k] = +(items.reduce((n, e) => n + (e[k] || 0) * e.qty, 0) / makes).toFixed(2); });
    return o;
  }
  function dayGoals(state, dateKey, today) {
    const g = state.dailyGoals[dateKey] || {}, free = isFree(state, dateKey), fd = foodGoals(state, dateKey);
    const did = state.sessions.filter(s => s.date === dateKey);
    const minutes = did.reduce((n, s) => n + (Number(s.minutes) || 0), 0) + (g.extraMin || 0);
    let training = did.some(s => s.type !== 'extra');
    if (!training) {
      const active = weekInfo(state.profile, dateKey).state;
      if (weekday(dateKey) === 6 || active === 'before' || active === 'finished') training = true;
      else training = weekSchedule(state, dateKey, today).days[weekday(dateKey)].status === 'rest'; // nothing planned that day
    }
    const hours = sleepHours(state.sleep[dateKey]);
    const done = {
      move: minutes >= 60, training, protein: count(fd.protein) >= 4,
      meals: count(fd.meals.slice(0, 3)) === 3 && count(fd.meals.slice(3)) >= 1,
      produce: fd.produce >= 5, calcium: fd.calcium >= 3, water: (g.water || 0) >= 7,
      stretch: !!g.stretch, sleep: hours !== null && hours >= 8 && hours <= 10,
    };
    const ids = P.goals.map(x => x.id).filter(id => !(free && FOOD.includes(id)));
    const score = ids.filter(id => done[id]).length;
    return { free, ids, done, score, total: ids.length, great: score >= (free ? 4 : 7), minutes, hours };
  }
  function streak(state, today) {
    let n = 0, d = today;
    if (!dayGoals(state, d, today).great) d = addDays(d, -1);
    while (d >= state.createdOn && dayGoals(state, d, today).great) { n++; d = addDays(d, -1); }
    return n;
  }
  function weekGoals(state, today) {
    const w = weekStart(today), end = addDays(w, 7), list = state.sessions.filter(s => s.date >= w && s.date < end);
    const lifts = list.filter(s => isLift(s.type)), cardio = list.filter(s => CARDIO.includes(s.type) || s.type === 'test');
    return {
      lifts: Math.min(3, lifts.length), cardio: Math.min(3, cardio.length), sessions: lifts.length >= 3 && cardio.length >= 3,
      logged: lifts.length > 0 && lifts.every(s => s.exercises.every(e => e.pain || e.skipped || e.sets.every(x => x.done))),
      improved: list.some(s => newBests(s, state.sessions).length || cardioImproved(s, state.sessions)),
    };
  }

  /* ---------- weigh-in and periods ---------- */
  function weightTrend(weighIns, today) {
    const pts = weighIns.filter(w => { const d = diffDays(w.date, today); return d >= 0 && d <= 28; }).sort((a, b) => a.date.localeCompare(b.date));
    if (pts.length < 3) return null;
    const x = pts.map(p => diffDays(pts[0].date, p.date) / 7), y = pts.map(p => p.weight), n = pts.length;
    const mx = x.reduce((a, b) => a + b) / n, my = y.reduce((a, b) => a + b) / n;
    const den = x.reduce((s, v) => s + (v - mx) ** 2, 0); if (!den) return null;
    const perWeek = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / den;
    return { perWeek, dropping: perWeek < -1 };
  }
  const periodGap = (periods, today) => { const p = periods.filter(d => d <= today).sort(); return p.length ? diffDays(p[p.length - 1], today) : null; };

  /* ---------- saved data ---------- */
  const SCHEMA = 1;
  function freshState(today) {
    const eq = {}; P.equipment.forEach(e => { eq[e.id] = true; });
    return {
      schemaVersion: SCHEMA, createdOn: today, onboarded: false,
      profile: {
        name: '', startDate: snapStart(today), fastTrack: null, units: 'lb', equipment: eq, repeatFrom: null, backSquat: false,
        settings: { freeDay: 6, weighIn: false, photos: false, periods: false, foodLog: true, showCal: true, trainAt: '', lightsOut: '', theme: 'auto', sound: true, vibrate: true, steps: {}, bars: {} },
      },
      sessions: [], dailyGoals: {}, sleep: {}, weighIns: [], periods: [], readiness: {}, freeDays: {}, undoWeeks: {}, foodLog: {}, myFoods: [], active: null, stretch: null,
    };
  }
  // Older saves get any missing fields. Future versions add their steps here.
  function migrate(s, today) {
    const f = freshState(today), v = s.schemaVersion || 0;
    if (v > SCHEMA) throw new Error('This backup is from a newer version of Bloom.');
    const out = { ...f, ...s, schemaVersion: SCHEMA };
    out.profile = { ...f.profile, ...s.profile, equipment: { ...f.profile.equipment, ...(s.profile || {}).equipment }, settings: { ...f.profile.settings, ...(s.profile || {}).settings } };
    return out;
  }
  const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^\d{2}:\d{2}$/;
  const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const okNum = v => v == null || num(v);
  // Returns an error message, or null when the backup is safe to load.
  function checkBackup(b) {
    if (!obj(b)) return 'This file is not a Bloom backup.';
    if (!num(b.schemaVersion) || !obj(b.profile) || !Array.isArray(b.sessions)) return 'This file is not a Bloom backup.';
    if (b.schemaVersion > SCHEMA) return 'This backup is from a newer version of Bloom.';
    const p = b.profile;
    if (!DATE.test(p.startDate) || weekday(p.startDate) !== 0) return 'The start date in this file is not valid.';
    if (![null, true, false].includes(p.fastTrack) || (p.name != null && typeof p.name !== 'string')) return 'The profile in this file is not valid.';
    if (p.repeatFrom != null && !DATE.test(p.repeatFrom)) return 'The profile in this file is not valid.';
    if ((p.settings !== undefined && !obj(p.settings)) || (p.equipment !== undefined && !obj(p.equipment))) return 'The settings in this file are not valid.';
    if (p.settings && p.settings.freeDay !== undefined && !(Number.isInteger(p.settings.freeDay) && p.settings.freeDay >= 0 && p.settings.freeDay <= 6)) return 'The settings in this file are not valid.';
    for (const k of ['steps', 'bars']) if (p.settings && p.settings[k] !== undefined && !(obj(p.settings[k]) && Object.values(p.settings[k]).every(num))) return 'The settings in this file are not valid.';
    if (b.createdOn !== undefined && !DATE.test(b.createdOn)) return 'A date in this file is not valid.';
    const setOk = x => obj(x) && num(x.weight) && num(x.reps) && okNum(x.repsLeft);
    const exOk = e => obj(e) && P.exercises[e.id] && typeof e.name === 'string' && Array.isArray(e.sets) && e.sets.every(setOk) && num(e.lo) && num(e.hi) && okNum(e.left);
    for (const s of b.sessions) {
      if (!obj(s) || typeof s.id !== 'string' || !DATE.test(s.date) || !TYPES.includes(s.type) || !okNum(s.minutes)) return 'A session in this file is damaged.';
      if (isLift(s.type) && !(Array.isArray(s.exercises) && s.exercises.every(exOk))) return 'A workout in this file is damaged.';
      if (!isLift(s.type) && !(obj(s.cardio) && num(s.cardio.minutes) && okNum(s.cardio.distance) && okNum(s.cardio.rpe) && okNum(s.cardio.rounds))) return 'A cardio session in this file is damaged.';
    }
    for (const k of ['dailyGoals', 'sleep', 'readiness', 'freeDays', 'undoWeeks']) if (b[k] !== undefined && !(obj(b[k]) && Object.keys(b[k]).every(d => DATE.test(d)))) return 'The daily records in this file are damaged.';
    if (b.dailyGoals && !Object.values(b.dailyGoals).every(g => obj(g) && ['extraMin', 'produce', 'calcium', 'water'].every(k => okNum(g[k])) && ['protein', 'meals'].every(k => g[k] === undefined || Array.isArray(g[k])))) return 'The daily records in this file are damaged.';
    if (b.freeDays && !Object.values(b.freeDays).every(d => DATE.test(d))) return 'The daily records in this file are damaged.';
    if (b.sleep && !Object.values(b.sleep).every(s => obj(s) && (!s.bed || TIME.test(s.bed)) && (!s.wake || TIME.test(s.wake)))) return 'The sleep records in this file are damaged.';
    const foodOk = f => obj(f) && typeof f.name === 'string' && typeof f.serving === 'string' && [...NUTR, 'v', 'd'].every(k => num(f[k]) && f[k] >= 0);
    if (b.foodLog !== undefined && !(obj(b.foodLog) && Object.entries(b.foodLog).every(([k, l]) => DATE.test(k) && Array.isArray(l) && l.every(e => foodOk(e) && MEALS.includes(e.meal) && num(e.qty) && e.qty > 0)))) return 'The food log in this file is damaged.';
    if (b.myFoods !== undefined && !(Array.isArray(b.myFoods) && b.myFoods.every(f => foodOk(f) && typeof f.id === 'string'))) return 'The saved foods in this file are damaged.';
    if (b.weighIns !== undefined && !(Array.isArray(b.weighIns) && b.weighIns.every(w => obj(w) && DATE.test(w.date) && num(w.weight)))) return 'The weigh-ins in this file are damaged.';
    if (b.periods !== undefined && !(Array.isArray(b.periods) && b.periods.every(d => DATE.test(d)))) return 'The period notes in this file are damaged.';
    return null;
  }
  function liftCsv(sessions) {
    const q = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const rows = [['date', 'workout', 'exercise', 'swap', 'set', 'weight_lb', 'reps', 'unit', 'reps_left', 'pain']];
    for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) for (const e of s.exercises || []) e.sets.forEach((x, i) => { if (x.done) rows.push([s.date, s.type, P.exercises[e.id].name, e.swap || '', i + 1, x.weight, x.reps, e.unit === 's' ? 'seconds' : 'reps', x.repsLeft == null ? '' : x.repsLeft, e.pain ? 'yes' : '']); });
    return rows.map(r => r.map(q).join(',')).join('\r\n');
  }

  return { LIFTS, CARDIO, isLift, dayKey, parseKey, addDays, diffDays, weekday, weekStart, snapStart, planWeek, phaseOf, isLight, isTest, weekInfo, resolveWorkout, autoSwap, noSwapFor, target, lightRounds, cardioPlan, newTimer, tick, segLeft, nextSeg, pause, timerMs, planDays, weekSchedule, liftBlocked, liftKey, history, bestSet, stepFor, suggest, plateau, newBests, cardioImproved, platesFor, cardioMinutes, shinSwap, sleepHours, freeDayOf, isFree, canMoveFree, MEALS, foodDay, foodGoals, lowFood, mealFood, dayGoals, streak, weekGoals, weightTrend, periodGap, freshState, migrate, checkBackup, liftCsv, SCHEMA, MIN };
})();
globalThis.Logic = Logic;
