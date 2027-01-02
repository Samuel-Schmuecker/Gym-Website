import { sb, $, S, G, ACT, GOALS, EXPL, STY, WD, ds, f, esc, opts, dow, wd, load, persist, render } from './state.js';
// letzte Einheiten einer Übung (neueste zuerst)
export function sess(id) {
  const m = {};
  S.sets.filter(x => x.exercise_id == id).forEach(x => (m[x.workout_id] ??= { day: x.workouts?.day || '', s: [] }).s.push(x));
  return Object.values(m).sort((a, b) => b.day.localeCompare(a.day));
}

// Progression: alle Sätze am oberen Ende → mehr Gewicht
// Schrittweite: kleine Isolationsübungen steigen in 2,5-kg-Schritten, große Maschinen in 5 kg
const ISO = new Set(['lateral_raise', 'biceps_curl_machine', 'triceps_machine', 'triceps_pushdown', 'reverse_fly', 'butterfly', 'cable_fly', 'calf_raise', 'cable_curl', 'db_curl', 'hammer_curl', 'overhead_triceps', 'face_pull']);
const stp = x => +x.step > 0 && +x.step <= 2.5 ? +x.step : ISO.has(x.id) ? 2.5 : +x.step;

const rr = x => {
  const k = S.set?.style;
  return x.step == 0 || x.rep_min < 5 ? [x.rep_min, x.rep_max] : k == 'kraft' ? [5, 8] : k == 'mix' ? [6, 10] : [x.rep_min, x.rep_max];
};

// Progression (doppelte Progression): Gewicht steigt erst, wenn mindestens 2 Sätze mit dem höchsten Gewicht
// das obere Ende des Wiederholungsbereichs schaffen. Liegen alle Sätze unter dem unteren Wert: eine Stufe weniger.
export function sug(x) {
  const l = sess(x.id)[0];
  if (!l) return { w: '', t: 'Noch keine Daten – starte leicht.' };
  const [lo, hi] = rr(x), st = stp(x), kg = v => v ? f(v) + ' kg' : 'Körpergewicht',
    w = Math.max(...l.s.map(y => +y.weight || 0)), top = l.s.filter(y => (+y.weight || 0) == w),
    head = `Letztes Mal: ${l.s.map(y => y.reps).join('/')} Wdh @ ${kg(w)} → `;
  if (st == 0) return { w, t: head + (l.s.every(y => y.reps >= hi) ? 'Ziel erreicht: mehr Sätze oder schwerere Variante' : 'halten, Ziel ' + hi + ' Wdh') };
  if (top.length >= 2 && top.every(y => y.reps >= hi)) return { w: w + st, t: head + 'heute ' + kg(w + st) };
  if (w > 0 && l.s.every(y => y.reps < lo)) { const nw = Math.max(0, w - st); return { w: nw, t: head + `heute weniger: ${kg(nw)} (alle Sätze unter ${lo} Wdh)` }; }
  return { w, t: head + 'halten, Ziel ' + hi + ' Wdh' + (top.length < 2 && top[0]?.reps >= hi ? ' (mindestens 2 Sätze am Ziel nötig)' : '') };
}

const IND = { Rücken: { Bizeps: .5, Unterarme: .5 }, Brust: { Trizeps: .5, Schultern: .3 }, Schultern: { Trizeps: .5 } };
const SMALL = ['Bizeps', 'Trizeps', 'Schultern', 'Rumpf', 'Unterarme'];
const ago = d => { const n = Math.round((new Date(S.today) - new Date(d)) / 864e5); return n <= 0 ? 'heute' : n == 1 ? 'gestern' : 'vor ' + n + ' Tagen'; };

export function loadInfo() {
  const L = Object.fromEntries(G.map(g => [g, { v: 0, last: '' }])), m = Object.fromEntries(S.ex.map(e => [e.id, e.muscle]));
  const add = (g, k, d) => { if (!L[g]) return; if (d >= S.d3) L[g].v += k; if (k >= .5 && d > L[g].last) L[g].last = d; };
  S.sets.forEach(x => { const g = m[x.exercise_id], d = x.workouts?.day || ''; add(g, 1, d); Object.entries(IND[g] || {}).forEach(([h, k]) => add(h, k, d)); });
  S.acts.forEach(a => Object.entries(ACT[a.type] || {}).forEach(([g, k]) => add(g, Math.round(a.intensity * k / 2), a.day)));
  return Object.fromEntries(G.map(g => { const v = L[g].v, sm = SMALL.includes(g); return [g, { stufe: v < (sm ? 3 : 5) ? 'frisch' : v < (sm ? 6 : 10) ? 'mittel' : 'hoch', sätze: Math.round(v * 10) / 10, zuletzt: L[g].last ? ago(L[g].last) : 'nie' }]; }));
}

const PATTERNS = [
  { id: 'zug', label: 'Zug' },
  { id: 'druck', label: 'Druck' },
  { id: 'knie_quad', label: 'Knie / Quad' },
  { id: 'huefte_ham', label: 'Hüfte / Beinbeuger' },
  { id: 'rumpf_griff', label: 'Rumpf / Griff' }
];

const PATTERN_BY_EX = {
  lat_pulldown: { zug: 1 }, pulldown: { zug: 1 }, pull_up: { zug: 1 }, chin_up: { zug: 1 },
  seated_row: { zug: 1 }, cable_row: { zug: 1 }, machine_row: { zug: 1 }, row: { zug: 1 }, tbar_row: { zug: 1 },
  face_pull: { zug: .7 }, reverse_fly: { zug: .7 },
  biceps_curl_machine: { zug: .5 }, cable_curl: { zug: .5 }, db_curl: { zug: .5 }, hammer_curl: { zug: .5, rumpf_griff: .3 },
  chest_press: { druck: 1 }, bench_press: { druck: 1 }, incline_press: { druck: 1 }, db_press: { druck: 1 },
  push_up: { druck: 1 }, dips: { druck: 1 }, shoulder_press: { druck: 1 }, overhead_press: { druck: 1 },
  butterfly: { druck: .7 }, cable_fly: { druck: .7 }, lateral_raise: { druck: .5 },
  triceps_machine: { druck: .5 }, triceps_pushdown: { druck: .5 }, overhead_triceps: { druck: .5 },
  leg_press: { knie_quad: 1 }, squat: { knie_quad: 1, rumpf_griff: .3 }, goblet_squat: { knie_quad: 1 },
  hack_squat: { knie_quad: 1 }, lunges: { knie_quad: 1, huefte_ham: .3 }, split_squat: { knie_quad: 1 },
  leg_extension: { knie_quad: 1 }, calf_raise: { knie_quad: .4 },
  rdl: { huefte_ham: 1, rumpf_griff: .4 }, deadlift: { huefte_ham: 1, rumpf_griff: .5 },
  hip_thrust: { huefte_ham: 1 }, glute_bridge: { huefte_ham: 1 },
  leg_curl: { huefte_ham: 1 }, seated_leg_curl: { huefte_ham: 1 }, lying_leg_curl: { huefte_ham: 1 },
  back_extension: { huefte_ham: .7, rumpf_griff: .5 },
  plank: { rumpf_griff: 1 }, crunch: { rumpf_griff: 1 }, cable_crunch: { rumpf_griff: 1 },
  ab_wheel: { rumpf_griff: 1 }, hanging_leg_raise: { rumpf_griff: 1 }, leg_raise: { rumpf_griff: 1 },
  russian_twist: { rumpf_griff: 1 }, farmers_walk: { rumpf_griff: 1 }, wrist_curl: { rumpf_griff: 1 }, dead_hang: { rumpf_griff: 1 }
};

const ACT_PAT = {
  Bouldern: { zug: 2.5, rumpf_griff: 3 },
  Ski: { knie_quad: 3, huefte_ham: 1.5, rumpf_griff: 1 },
  Skitouren: { knie_quad: 3, huefte_ham: 1.5, rumpf_griff: 1 },
  Laufen: { knie_quad: 1.5, huefte_ham: 1.5 },
  Sonstiges: {}
};

function exPattern(x) {
  if (x?.id && PATTERN_BY_EX[x.id]) return PATTERN_BY_EX[x.id];
  const name = String(x?.name || '').toLowerCase(), muscle = x?.muscle || '';
  if (muscle == 'Rücken') return /strecker|hyper/i.test(name) ? { huefte_ham: .7, rumpf_griff: .5 } : { zug: 1 };
  if (muscle == 'Brust') return { druck: /fly|butter/i.test(name) ? .7 : 1 };
  if (muscle == 'Schultern') return /reverse|hinter|face/i.test(name) ? { zug: .7 } : { druck: /drück|press/i.test(name) ? 1 : .5 };
  if (muscle == 'Bizeps') return { zug: .5 };
  if (muscle == 'Trizeps') return { druck: .5 };
  if (muscle == 'Unterarme' || muscle == 'Rumpf') return { rumpf_griff: 1 };
  if (muscle == 'Beine') {
    if (/beuger|curl|rdl|rumän|kreuz|hip|glute|thrust|brücke/i.test(name)) return { huefte_ham: 1 };
    if (/strecker|extens|squat|beuge|press|lunge|ausfall|split|hack/i.test(name)) return { knie_quad: 1 };
    if (/waden|calf/i.test(name)) return { knie_quad: .4 };
    return { knie_quad: .5, huefte_ham: .5 };
  }
  return {};
}

export function patternBalance(days = 10) {
  const baseMs = new Date((S.today || ds(Date.now())) + 'T12:00:00').getTime();
  const c7 = ds(baseMs - 6 * 864e5), c10 = ds(baseMs - 9 * 864e5);
  const exMap = Object.fromEntries(S.ex.map(e => [e.id, e]));
  const acc = Object.fromEntries(PATTERNS.map(p => [p.id, { s7: 0, s10: 0, d10: new Set() }]));
  const add = (pat, w, d) => {
    if (!acc[pat] || w <= 0 || !d) return;
    if (d >= c10) { acc[pat].s10 += w; acc[pat].d10.add(d); }
    if (d >= c7) acc[pat].s7 += w;
  };

  S.sets.forEach(s => {
    const d = s.workouts?.day || '';
    if (d < c10) return;
    const pat = exPattern(exMap[s.exercise_id] || { id: s.exercise_id, name: s.exercise_id, muscle: '' });
    Object.entries(pat).forEach(([k, w]) => add(k, w, d));
  });

  S.acts.forEach(a => {
    if (!a.day || a.day < c10) return;
    const scale = (+a.intensity || 5) / 5;
    Object.entries(ACT_PAT[a.type] || {}).forEach(([k, w]) => add(k, w * scale, a.day));
  });

  const minOk = days <= 7 ? 3 : 4, maxOk = days <= 7 ? 14 : 18;
  return Object.fromEntries(PATTERNS.map(p => {
    const r = acc[p.id];
    const sets7 = Math.round(r.s7 * 10) / 10;
    const sets10 = Math.round(r.s10 * 10) / 10;
    const val = days <= 7 ? sets7 : sets10;
    const status = val < .5 ? 'fehlt' : val < minOk ? 'niedrig' : val <= maxOk ? 'ok' : 'hoch';
    return [p.id, { label: p.label, sets7, sets10, days10: r.d10.size, status }];
  }));
}

function patternBar() {
  const b = patternBalance(10);
  const cls = s => s == 'ok' ? 'ok' : s == 'niedrig' || s == 'hoch' ? 'mid' : 'hot';
  const miss10 = PATTERNS.filter(p => b[p.id].status == 'fehlt').map(p => p.label);
  const miss7 = PATTERNS.filter(p => b[p.id].sets7 < .5 && b[p.id].status != 'fehlt').map(p => p.label);
  const hint = miss10.length
    ? `10-Tage-Check: ${esc(miss10.join(', '))} noch nicht dabei.`
    : miss7.length
      ? `7-Tage-Check: ${esc(miss7.join(', '))} in den letzten 7 Tagen noch nicht dabei.`
      : 'Alle 5 Basismuster in den letzten 7–10 Tagen abgedeckt.';
  return `<div class="card hero-full"><span class=kicker>Basismuster-Check (10 Tage)</span><div class=pills>${PATTERNS.map(p => {
    const v = b[p.id];
    return `<span class="pill ${cls(v.status)}">${esc(p.label)} · ${f(v.sets10)}</span>`;
  }).join('')}</div><p class=n style="margin-top:8px">${hint}</p></div>`;
}

const o = (l, v) => l.map(x => `<option ${x == v ? 'selected' : ''}>${x}</option>`).join('');

export function onActType(v) {
  const w = $('#anWrap');
  if (w) w.style.display = v == 'Sonstiges' ? 'block' : 'none';
}

export function heute() {
  const L = loadInfo(), sk = S.chk.soreness || {};
  const fresh = G.filter(g => L[g].stufe == 'frisch').length;
  const mid = G.filter(g => L[g].stufe == 'mittel').length;
  const high = G.filter(g => L[g].stufe == 'hoch').length;
  const ready = Math.round(G.reduce((a, g) => a + (sk[g] >= 2 ? .1 : sk[g] == 1 ? .55 : L[g].stufe == 'frisch' ? 1 : L[g].stufe == 'mittel' ? .65 : .25), 0) / G.length * 100);
  const off = (226.2 * (1 - ready / 100)).toFixed(1);
  const readyCard = `<div class="card glass"><span class=kicker>Tages-Readiness</span><div class=hero-row>
   <div class=ring><svg viewBox="0 0 88 88"><circle class=trk cx=44 cy=44 r=36/><circle class=prg cx=44 cy=44 r=36 stroke-dasharray="226.2" stroke-dashoffset="${off}"/></svg><div class=ring-c><b>${ready}%</b><small>Ready</small></div></div>
   <div><b>${ready >= 75 ? 'Bereit für Belastung' : ready >= 50 ? 'Moderat belasten' : 'Fokus auf Erholung'}</b><p class=n>${fresh} von ${G.length} Muskelgruppen frisch · Energie: ${esc(S.chk.energy)}</p>
    <div class=pills><span class="pill ok">${fresh} frisch</span><span class="pill mid">${mid} mittel</span><span class="pill hot">${high} hoch</span></div></div>
  </div></div>`;
  return `${dayNote()}<div class=bento>${readyCard}<div class="card glass" id=bodyBox>${bodyHtml()}</div></div>
 <h2>Belastung der letzten 3 Tage</h2><div class=tiles>${G.map(g => { const i = L[g], c = i.stufe == 'frisch' ? 'a' : i.stufe == 'mittel' ? 'b' : 'd'; return `<div class="tile ${c}"><b>${g}</b><span>${i.stufe}</span><small>${i.zuletzt == 'nie' ? '–' : i.zuletzt}</small></div>`; }).join('')}</div>
 ${patternBar()}
 <div class=bento><div class=card><span class=kicker>Muskelkater <small>0 keiner – 3 stark</small></span><div class=g2>${G.map(g => `<label>${g}<select id="sk_${g}" onchange="skchg('${g}',this.value)">${o([0, 1, 2, 3], sk[g] || 0)}</select></label>`).join('')}</div></div>
 <div><div class=card><span class=kicker>Tagesform & Zeit</span><label>Energie<select id=en>${o(['gut', 'mittel', 'schlecht'], S.chk.energy)}</select></label>
 <label>Zeit (Min)<input id=tm type=number value=${S.set.minutes}></label></div>
 <details class=card><summary>Einsteiger-Guide: Muskelkater und RIR</summary><p><strong>Muskelkater:</strong> 0 = ok, normal trainieren. 1 = leicht, diese Gruppe höchstens 2 Sätze. 2–3 = diese Gruppe heute pausieren.</p><p><strong>RIR 2–3</strong> heißt: Beende jeden Satz so, dass du noch 2–3 saubere Wiederholungen im Tank hättest.</p><p>Stechender Schmerz oder Gelenkschmerz ist kein Muskelkater: dann pausieren.</p></details></div></div>
 <button onclick="ai()">Plan für heute vorschlagen</button><p id=msg class=n></p>
 <h2>Aktivität eintragen</h2><div class=card><label>Art<select id=at onchange="onActType(this.value)">${o(Object.keys(ACT))}</select></label>
 <div id=anWrap style="display:none"><input id=an placeholder="Welche Aktivität? (Pflicht bei Sonstiges)"></div>
 <label>Datum<input id=ad type=date value="${S.today}"></label>
 <label>Dauer (Min)<input id=am type=number placeholder="optional"></label><label>Anstrengung 1–10<input id=ai type=number min=1 max=10 value=6></label>
 <button class=g onclick="addAct()">Aktivität speichern</button></div>
 ${S.acts.filter(a => a.day >= S.d7).map(a => `<p class=n>${a.day.slice(8)}.${a.day.slice(5, 7)}. ${esc(a.type)}${a.note ? ' (' + esc(a.note) + ')' : ''}${a.minutes ? ', ' + a.minutes + ' Min' : ''}, Anstrengung ${a.intensity}</p>`).join('')}`;
}

export async function addAct() {
  const type = $('#at').value;
  const day = $('#ad')?.value || S.today;
  const note = ($('#an')?.value || '').trim();
  if (type == 'Sonstiges' && !note) return alert('Bitte bei „Sonstiges“ eine Bezeichnung eingeben.');
  const row = { user_id: S.uid, day, type, minutes: +$('#am').value || null, intensity: +$('#ai').value || 5 };
  if (type == 'Sonstiges' && note) row.note = note;
  const { error } = await sb.from('activities').insert(row);
  if (error) return alert(error.message);
  load();
}

export async function ai() {
  const so = Object.fromEntries(G.map(g => [g, +$('#sk_' + g).value])), en = $('#en').value, msg = $('#msg');
  S.chk = { soreness: so, energy: en };
  msg.textContent = 'KI plant …';
  await sb.from('checkins').upsert({ user_id: S.uid, day: S.today, soreness: so, energy: en });
  const last = S.ex.map(x => { const l = sess(x.id)[0]; return l && { id: x.id, day: l.day, reps: l.s.map(y => y.reps), kg: Math.max(...l.s.map(y => +y.weight || 0)) }; }).filter(Boolean);
  const { data, error } = await sb.functions.invoke('plan', {
    body: {
      soreness: so, energy: en, minutes: +$('#tm').value || 60, days_per_week: S.set.days, settings: setPayload(), load: loadInfo(),
      pattern_balance: { d7: patternBalance(7), d10: patternBalance(10) },
      activities: S.acts.filter(a => a.day >= S.d7), last, exercises: S.ex.filter(x => okEx(x.id)).map(x => ({ id: x.id, name: x.name, muscle: x.muscle }))
    }
  });
  if (error || !data?.plan) { msg.textContent = 'Fehler: ' + (error?.message || data?.error || 'keine Antwort'); return; }
  const cl = (v, a, b, d) => Math.min(b, Math.max(a, Math.round(+v) || d));
  const np = (Array.isArray(data.plan) ? data.plan : []).filter(p => p && S.ex.some(x => x.id == p.id) && okEx(p.id)).map(p => ({ id: p.id, sets: cl(p.sets, 1, 6, 3), rir: String(p.rir ?? '2-3'), rest_sec: cl(p.rest_sec, 30, 300, S.set.rest || 90), warmup: String(p.warmup ?? ''), tip: String(p.tip ?? '') }));
  if (!np.length) { msg.textContent = 'Die KI hat keinen brauchbaren Plan geliefert. Versuch es nochmal.'; return; }
  S.plan = np;
  S.note = String(data.note || '');
  S.tags = (Array.isArray(data.focus_tags) ? data.focus_tags : []).slice(0, 3).map(String);
  S.tab = 'plan';
  persist();
  render();
}

const addSel = (fn = 'addEx') => `<select onchange="${fn}(this.value)"><option value="">+ Übung hinzufügen</option>${G.map(g => `<optgroup label="${g}">${S.ex.filter(x => x.muscle == g).map(x => `<option value="${x.id}">${x.name}${adv(x.id) ? ' (fortgeschritten)' : ''}</option>`).join('')}</optgroup>`).join('')}</select>`;
const ADV = new Set(['rdl', 'dips', 'hip_thrust', 'lunges']), adv = id => ADV.has(id), okEx = id => !S.set.excl.includes(id) && (S.set.exp != 'anfaenger' || !adv(id));
const rirB = p => `<span class=rir>RIR ${esc(String(p.rir ?? '2-3').replace('-', '–'))}</span>${adv(p.id) ? ' <span class="rir adv">Fortgeschritten</span>' : ''}`;
const extra = p => { const w = String(p.warmup ?? '').trim(), t = String(p.tip ?? '').trim(); return (w ? `<div class=warm><b>Aufwärmen</b>${esc(w)}</div>` : '') + (t ? `<p class=tip><strong>Tipp</strong> ${esc(t)}</p>` : ''); };

// Reiter Plan: Plan ansehen und anpassen (wird automatisch gespeichert). Aktiv ist davon getrennt.
export function planTab() {
  if (!S.plan.length) return `<p class=n>Noch kein Plan. Lass dir unter „Heute“ einen vorschlagen oder füge Übungen hinzu.</p>` + addSel();
  return (S.tags.length ? `<div class=chips>${S.tags.map(t => `<span class=tag>${esc(t)}</span>`).join('')}</div>` : '') + (S.note ? `<p class=n>${esc(S.note)}</p>` : '') + S.plan.map((p, i) => {
    const x = S.ex.find(e => e.id == p.id);
    if (!x) return '';
    const g = sug(x);
    return `<div class=card><div class=eh>${x.image_url ? `<img src="${x.image_url}" loading=lazy alt="${x.name}">` : ''}<div><b>${x.name}</b> <small>${x.muscle}, ${rr(x)[0]}–${rr(x)[1]} Wdh</small> ${rirB(p)}<p>${g.t}</p></div></div>${extra(p)}<div class=st>Sätze <button class=g onclick="setN(${i},-1)">−</button><b>${p.sets || 3}</b><button class=g onclick="setN(${i},1)">+</button></div><button class=g onclick="rm(${i})">Entfernen</button></div>`;
  }).join('')
    + addSel() + `<p class=n>Der Plan wird automatisch gespeichert. Erst mit dem Button unten landet er in „Aktiv“.</p><button onclick="startPlan()">In „Aktiv“ übernehmen und starten</button><button class="g warn" onclick="clearPlan()">Plan verwerfen</button>`;
}

export function addEx(id) {
  if (id) {
    if (adv(id) && S.set.exp == 'anfaenger' && !confirm('Diese Übung ist eher fortgeschritten (saubere Technik nötig). Trotzdem hinzufügen?')) { render(); return; }
    const l = sess(id)[0];
    S.plan.push({ id, sets: Math.min(10, l ? l.s.length : 3), rir: '2-3', rest_sec: S.set.rest || 90, warmup: '', tip: '' });
    persist();
    render();
  }
}

export function setN(i, d) {
  S.plan[i].sets = Math.min(10, Math.max(1, (S.plan[i].sets || 3) + d));
  persist();
  render();
}

export function adj(i, d) {
  const p = S.live.ex[i], n = p.sets || 3, k = i + '_' + (n - 1), L = S.live;
  if (d < 0) {
    if (n <= 1) return alert('Mindestens 1 Satz. Zum Löschen der Übung „Übung entfernen“ nutzen.');
    if (L.done[k] && !confirm('Der letzte Satz ist schon abgehakt. Trotzdem entfernen?')) return;
    delete L.done[k];
    if (L.vals) delete L.vals[k];
  }
  p.sets = Math.min(10, Math.max(1, n + d));
  persist();
  render();
}

export function rm(i) {
  S.plan.splice(i, 1);
  persist();
  render();
}

export function val(k) {
  (S.live.vals ??= {})[k] = { w: +$('#w' + k).value || 0, r: +$('#r' + k).value || 0 };
  persist();
}

// Training starten: aus dem Plan übernehmen (Kopie) oder frei beginnen
export function startPlan() {
  if (!S.plan.length) return;
  if (S.live.on) { alert('In „Aktiv“ läuft schon ein Training. Beende oder brich es dort zuerst ab.'); S.tab = 'aktiv'; render(); return; }
  S.live = { wid: null, done: {}, on: true, start: Date.now(), ex: S.plan.map(p => ({ ...p })) };
  S.tab = 'aktiv';
  persist();
  render();
  scrollTo(0, 0);
}

export function startFree() {
  S.live = { wid: null, done: {}, on: true, start: Date.now(), ex: [] };
  persist();
  render();
}

export function addLive(id) {
  if (!id) return;
  if (adv(id) && S.set.exp == 'anfaenger' && !confirm('Diese Übung ist eher fortgeschritten (saubere Technik nötig). Trotzdem hinzufügen?')) { render(); return; }
  const l = sess(id)[0];
  S.live.ex.push({ id, sets: Math.min(10, l ? l.s.length : 3), rir: '2-3', rest_sec: S.set.rest || 90, warmup: '', tip: '' });
  persist();
  render();
}

export const mm = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const nSets = () => (S.live.ex || []).reduce((a, p) => a + (p.sets || 3), 0);

export function aktiv() {
  const L = S.live;
  if (!L.on) return `<div class=card><b>Aus dem Plan</b><p>${S.plan.length ? S.plan.length + ' Übungen im Plan.' : 'Noch kein Plan vorhanden.'}</p>${S.plan.length ? '<button onclick="startPlan()">Plan übernehmen und starten</button>' : '<button class="g" onclick="S.tab=\'heute\';render()">Plan erstellen</button>'}</div><div class=card><b>Frei trainieren</b><p>Training beginnen und die Übungen nach und nach hinzufügen.</p><button class=g onclick="startFree()">Freies Training beginnen</button></div>`;
  const add = addSel('addLive');
  if (!(L.ex || []).length) return `<p class=n>Noch keine Übung im Training. Füge die erste hinzu.</p>` + add + '<button class="g warn" onclick="abort()">Training abbrechen</button>';
  const doneN = Object.keys(L.done).length, totN = nSets(), pct = Math.round(doneN / (totN || 1) * 100), off = (150.8 * (1 - pct / 100)).toFixed(1);
  return `<div class=live><div class=live-row><div class="ring sm"><svg viewBox="0 0 60 60"><circle class=trk cx=30 cy=30 r=24/><circle id=rg class=prg cx=30 cy=30 r=24 stroke-dasharray="150.8" stroke-dashoffset="${off}"/></svg><div class=ring-c><b id=rgTxt>${pct}%</b></div></div><div style="flex:1"><div class=fline><b id=cnt>${doneN} von ${totN} Sätzen</b><small id=el></small></div><div class=bar><i id=pb style="width:${pct}%"></i></div><p id=rest></p></div></div></div>` + S.live.ex.map((p, i) => {
    const x = S.ex.find(e => e.id == p.id);
    if (!x) return '';
    const g = sug(x);
    return `<div class=card><div class=eh>${x.image_url ? `<img src="${x.image_url}" loading=lazy alt="${x.name}">` : ''}<div><b>${x.name}</b> <small>${rr(x)[0]}–${rr(x)[1]} Wdh</small> ${rirB(p)}<p>${g.t}</p></div></div>${extra(p)}<div class="r2 hd"><span></span><small>kg</small><small>Wdh</small><span></span></div>`
      + [...Array(p.sets || 3)].map((_, j) => { const k = i + '_' + j, v = L.vals?.[k] || {}; return `<div class="r2 ${L.done[k] ? 'done' : ''}" id="row${k}"><span>${j + 1}</span><input id="w${k}" onchange="val('${k}')" type=number step=.5 inputmode=decimal value="${v.w ?? g.w}"><input id="r${k}" onchange="val('${k}')" type=number inputmode=numeric value="${v.r ?? rr(x)[1]}"><button class=ck onclick="tick(${i},${j})">✓</button></div>`; }).join('') + `<div class=two><button class=g onclick="adj(${i},1)">+ Satz</button><button class=g onclick="adj(${i},-1)">− Satz</button></div><button class="g warn sm" onclick="rmLive(${i})">Übung entfernen</button></div>`;
  }).join('')
    + add + `<button onclick="finish()">Training beenden</button><button class="g warn" onclick="abort()">Training abbrechen</button>`;
}

// Satz abhaken = nur lokal im Draft vormerken (gespeichert wird erst bei finish())
export function tick(i, j) {
  const k = i + '_' + j, L = S.live, p = S.live.ex[i], x = S.ex.find(e => e.id == p.id), row = $('#row' + k);
  if (!x || !row) return;
  if (L.done[k]) {
    delete L.done[k];
    row.classList.remove('done');
  } else {
    const w = +$('#w' + k).value || 0, r = +$('#r' + k).value || rr(x)[1];
    L.done[k] = true;
    (L.vals ??= {})[k] = { w, r };
    row.classList.add('done');
    S.rest = Date.now() + (+p.rest_sec || S.set?.rest || 90) * 1e3;
  }
  persist();
  const doneN = Object.keys(L.done).length, pct = Math.round(doneN / (nSets() || 1) * 100);
  $('#cnt').textContent = `${doneN} von ${nSets()} Sätzen`;
  $('#pb').style.width = pct + '%';
  const rg = $('#rg'), rt = $('#rgTxt');
  if (rg) rg.style.strokeDashoffset = (150.8 * (1 - pct / 100)).toFixed(1);
  if (rt) rt.textContent = pct + '%';
}

// Übung im laufenden Training entfernen (Schlüssel rücken lokal nach)
export function rmLive(i) {
  const L = S.live, ks = Object.keys(L.done).filter(k => k.split('_')[0] == i && L.done[k]), x = S.ex.find(e => e.id == S.live.ex[i]?.id);
  if (!confirm(`„${x?.name || 'Übung'}“ entfernen?` + (ks.length ? ` Die ${ks.length} abgehakten Sätze werden verworfen.` : ''))) return;
  const sh = o => { const r = {}; Object.entries(o || {}).forEach(([k, v]) => { const [a, b] = k.split('_'); if (+a == i) return; r[(+a > i ? +a - 1 : +a) + '_' + b] = v; }); return r; };
  L.done = sh(L.done);
  if (L.vals) L.vals = sh(L.vals);
  S.live.ex.splice(i, 1);
  persist();
  render();
}

// Training abbrechen: betrifft nur Aktiv, der Plan bleibt unberührt
export function abort() {
  const L = S.live, n = Object.keys(L.done).filter(k => L.done[k]).length;
  if (!confirm(n ? `Training abbrechen? Die ${n} abgehakten Sätze werden verworfen. Dein Plan bleibt erhalten.` : 'Training abbrechen? Dein Plan bleibt erhalten.')) return;
  S.live = { wid: null, done: {}, on: false, ex: [] };
  S.rest = 0;
  persist();
  render();
  scrollTo(0, 0);
}

export function clearPlan() {
  if (!confirm('Plan verwerfen?')) return;
  S.plan = [];
  S.note = '';
  S.tags = [];
  persist();
  render();
}

export async function finish() {
  if (S.finishing) return;
  const L = S.live;
  const rows = [];
  (L.ex || []).forEach((p, i) => {
    const x = S.ex.find(e => e.id == p.id);
    if (!x) return;
    const n = p.sets || 3;
    for (let j = 0; j < n; j++) {
      const k = i + '_' + j;
      if (!L.done?.[k]) continue;
      const v = L.vals?.[k];
      rows.push({
        exercise_id: p.id,
        set_no: j + 1,
        weight: v ? (+v.w || 0) : (+sug(x).w || 0),
        reps: v ? (+v.r || rr(x)[1]) : rr(x)[1]
      });
    }
  });

  if (!rows.length) {
    if (!confirm('Es wurde noch kein Satz abgehakt. Training ohne Speichern beenden?')) return;
    S.live = { wid: null, done: {}, on: false, ex: [] };
    S.rest = 0;
    persist();
    S.tab = 'verlauf';
    load();
    return;
  }

  S.finishing = true;
  try {
    const { data: wData, error: wErr } = await sb
      .from('workouts')
      .insert({ user_id: S.uid, day: S.today })
      .select('id')
      .single();
    if (wErr) {
      alert('Workout konnte nicht gespeichert werden: ' + wErr.message);
      return;
    }

    const payload = rows.map(r => ({ user_id: S.uid, workout_id: wData.id, ...r }));
    const { error: sErr } = await sb.from('sets').insert(payload);
    if (sErr) {
      await sb.from('workouts').delete().eq('id', wData.id);
      alert('Sätze konnten nicht gespeichert werden: ' + sErr.message);
      return;
    }

    S.live = { wid: null, done: {}, on: false, ex: [] };
    S.rest = 0;
    persist();
    S.tab = 'verlauf';
    await load();
  } finally {
    S.finishing = false;
  }
}

const mus = id => S.ex.find(e => e.id == id)?.muscle;
const fmt = l => { const o = []; let w; l.forEach(y => { if (!o.length || y.weight != w) { o.push({ w: y.weight, r: [] }); w = y.weight; } o[o.length - 1].r.push(y.reps); }); return o.map(g => (+g.w ? f(g.w) + ' kg: ' : '') + g.r.join(', ')).join(' | '); };

export function verlauf() {
  return `<div class=sub><button class="${S.vt != 'u' ? 'on' : ''}" onclick="S.vt='t';render()">Tage</button><button class="${S.vt == 'u' ? 'on' : ''}" onclick="S.vt='u';render()">Pro Übung</button></div>` + (S.vt == 'u' ? proUebung() : tage());
}

export function tage() {
  const D = {};
  S.sets.filter(x => x.workouts?.day).forEach(x => { ((D[x.workouts.day] ??= { ex: {}, acts: [] }).ex[x.exercise_id] ??= []).push(x); });
  S.acts.forEach(a => (D[a.day] ??= { ex: {}, acts: [] }).acts.push(a));
  const days = Object.keys(D).sort().reverse();
  return days.length ? days.map(d => {
    const { ex, acts } = D[d], ids = Object.keys(ex), n = ids.reduce((a, i) => a + ex[i].length, 0), gr = [...new Set(ids.map(mus).filter(Boolean))].join(', ');
    return `<div class=card><b>${wd(d)}</b> <small>${n ? n + ' Sätze, ' + gr : ''}</small>` + ids.map(i => `<p><strong>${S.ex.find(e => e.id == i)?.name || i}</strong><br>${fmt(ex[i].sort((a, b) => a.set_no - b.set_no))}</p>`).join('') + acts.map(a => `<p class=n>${esc(a.type)}${a.note ? ' (' + esc(a.note) + ')' : ''}${a.minutes ? ', ' + a.minutes + ' Min' : ''}, Anstrengung ${a.intensity}</p>`).join('') + '</div>';
  }).join('') : '<p class=n>Noch keine Trainings gespeichert.</p>';
}

export function proUebung() {
  const h = S.ex.map(x => ({ x, s: sess(x.id).slice(0, 5) })).filter(o => o.s.length);
  return h.length ? h.map(({ x, s }) => `<div class=card><b>${x.name}</b>${s.map(t => `<p>${t.day.slice(8)}.${t.day.slice(5, 7)}.: ${t.s.map(y => f(y.weight) + ' kg × ' + y.reps).join(', ')}</p>`).join('')}</div>`).join('') : `<p class=n>Keine Trainings gefunden (Übungen: ${S.ex.length}, Sätze: ${S.sets.length}).</p>`;
}

// ---- Körperfigur: Auslastung (Belastung oder Muskelkater) ----
export function bodyHtml() {
  const L = loadInfo(), sk = S.chk.soreness || {}, m = S.bm == 'm', sel = S.bg,
    col = g => `var(--${m ? (sk[g] >= 2 ? 'hot' : sk[g] == 1 ? 'mid' : 'ok') : ({ frisch: 'ok', mittel: 'mid', hoch: 'hot' })[L[g].stufe]})`,
    M = (g, t) => `<${t} fill="${col(g)}" class="bp${sel == g ? ' sel' : ''}" onclick="bodyTap('${g}')"/>`, N = t => `<${t} fill="var(--line)"/>`,
    head = N('circle cx="100" cy="22" r="14"') + N('rect x="94" y="34" width="12" height="8" rx="3"') + N('ellipse cx="46" cy="144" rx="5" ry="7"') + N('ellipse cx="154" cy="144" rx="5" ry="7"'),
    arms = M('Schultern', 'ellipse cx="64" cy="56" rx="11" ry="10"') + M('Schultern', 'ellipse cx="136" cy="56" rx="11" ry="10"') + M('Unterarme', 'ellipse cx="50" cy="120" rx="6" ry="17"') + M('Unterarme', 'ellipse cx="150" cy="120" rx="6" ry="17"'),
    calves = M('Beine', 'ellipse cx="87" cy="214" rx="9" ry="19"') + M('Beine', 'ellipse cx="113" cy="214" rx="9" ry="19"'),
    front = head + arms + M('Brust', 'path d="M74 56 Q87 51 99 58 L99 79 Q86 84 74 75 Z"') + M('Brust', 'path d="M126 56 Q113 51 101 58 L101 79 Q114 84 126 75 Z"') + M('Rumpf', 'path d="M85 82 H115 V121 Q100 129 85 121 Z"') + M('Bizeps', 'ellipse cx="57" cy="84" rx="7" ry="17"') + M('Bizeps', 'ellipse cx="143" cy="84" rx="7" ry="17"') + N('rect x="82" y="122" width="36" height="14" rx="6"') + M('Beine', 'ellipse cx="89" cy="164" rx="13" ry="29"') + M('Beine', 'ellipse cx="111" cy="164" rx="13" ry="29"') + calves,
    back = head + arms + M('Rücken', 'path d="M76 50 Q100 44 124 50 L131 72 Q126 100 116 120 H84 Q74 100 69 72 Z"') + M('Trizeps', 'ellipse cx="57" cy="84" rx="7" ry="17"') + M('Trizeps', 'ellipse cx="143" cy="84" rx="7" ry="17"') + M('Beine', 'rect x="82" y="122" width="36" height="18" rx="8"') + M('Beine', 'ellipse cx="89" cy="166" rx="13" ry="27"') + M('Beine', 'ellipse cx="111" cy="166" rx="13" ry="27"') + calves,
    txt = sel ? (m ? `${sel}: Muskelkater ${sk[sel] || 0} von 3` : `${sel}: ${L[sel].stufe}, ${L[sel].sätze} Sätze (gewichtet), zuletzt ${L[sel].zuletzt}`) : 'Tippe auf eine Muskelgruppe.';
  return `<div class=sub><button class="${m ? '' : 'on'}" onclick="S.bm='b';bodyUpd()">Belastung</button><button class="${m ? 'on' : ''}" onclick="S.bm='m';bodyUpd()">Muskelkater</button></div>
 <svg class="body" viewBox="0 0 400 252" role="img" aria-label="Körperfigur mit der Auslastung der Muskelgruppen"><g>${front}</g><g transform="translate(200 0)">${back}</g><text x="100" y="248" text-anchor="middle" font-size="11" fill="var(--mut)">Vorne</text><text x="300" y="248" text-anchor="middle" font-size="11" fill="var(--mut)">Hinten</text></svg>
 <p class=n style="text-align:center;min-height:22px">${txt}</p><div class=leg><span><i style="background:var(--ok)"></i>${m ? 'ok' : 'frisch'}</span><span><i style="background:var(--mid)"></i>${m ? 'leicht' : 'mittel'}</span><span><i style="background:var(--hot)"></i>${m ? 'stark' : 'hoch'}</span></div>`;
}

export function bodyUpd() { const e = $('#bodyBox'); if (e) e.innerHTML = bodyHtml(); }
export function bodyTap(g) { S.bg = g; bodyUpd(); }
export function skchg(g, v) { (S.chk.soreness ??= {})[g] = +v; bodyUpd(); }

// ---- Einstellungen ----
export const dayNote = () => { const d = dow(), t = S.set; return t.fdays.includes(d) ? '<div class=card>Heute ist als Ruhetag eingetragen.</div>' : t.bdays.includes(d) ? '<div class=card>Heute ist Boulder-Tag. Zug und Unterarme eher schonen.</div>' : ''; };
export const setPayload = () => { const t = S.set, d = dow(); return { goals: t.goals.map(k => GOALS[k]), goal_text: t.goal_text, experience: EXPL[t.exp], style: STY[t.style], days_per_week: t.days, boulder_per_week: t.boulder, boulder_today: t.bdays.includes(d), boulder_tomorrow: t.bdays.includes((d + 1) % 7), rest_today: t.fdays.includes(d), notes: t.notes }; };
export function readSet() { if (!$('#gt')) return; const t = S.set; t.goal_text = $('#gt').value; t.exp = $('#ex').value; t.style = $('#sty').value; t.days = +$('#dw').value || 5; t.minutes = +$('#mi').value || 60; t.boulder = +$('#bw').value || 0; t.rest = +$('#rs').value || 90; t.notes = $('#nt').value; }
export function tg(k, v, quiet) { readSet(); const a = S.set[k], i = a.indexOf(v); i < 0 ? a.push(v) : a.splice(i, 1); if (!quiet) render(); }
export async function saveSet() { readSet(); const { error } = await sb.from('settings').upsert({ user_id: S.uid, data: S.set }); if (error) return alert(error.message); S.tab = 'heute'; render(); scrollTo(0, 0); }

export function einst() {
  const t = S.set, ch = (on, fn, l) => `<button class="chip ${on ? 'on' : ''}" onclick="${fn}">${l}</button>`;
  return `<h2>Ziele</h2><div class=card><div class=chips>${Object.entries(GOALS).map(([k, l]) => ch(t.goals.includes(k), `tg('goals','${k}')`, l)).join('')}</div><input id=gt placeholder="Eigenes Ziel (optional)" value="${esc(t.goal_text)}"></div>
 <h2>Training</h2><div class=card><label>Erfahrung<select id=ex>${opts(EXPL, t.exp)}</select></label><small>Bei „Anfänger“ schlägt die KI keine fortgeschrittenen Übungen vor.</small><label>Stil<select id=sty>${opts(STY, t.style)}</select></label><label>Trainingstage pro Woche<input id=dw type=number min=1 max=7 value=${t.days}></label><label>Standardzeit (Min)<input id=mi type=number value=${t.minutes}></label><label>Bouldern pro Woche<input id=bw type=number min=0 max=7 value=${t.boulder}></label><label>Pause (Sek)<input id=rs type=number value=${t.rest}></label></div>
 <h2>Feste Wochentage</h2><div class=card><p class=n>Bouldern</p><div class=chips>${WD.map((d, i) => ch(t.bdays.includes(i), `tg('bdays',${i})`, d)).join('')}</div><p class=n>Ruhetage</p><div class=chips>${WD.map((d, i) => ch(t.fdays.includes(i), `tg('fdays',${i})`, d)).join('')}</div></div>
 <h2>Übungen ausschließen</h2>${G.map(g => `<details class=card><summary>${g}</summary>${S.ex.filter(x => x.muscle == g).map(x => `<label><span>${x.name}</span><input type=checkbox style="width:24px" ${t.excl.includes(x.id) ? 'checked' : ''} onchange="tg('excl','${x.id}',1)"></label>`).join('')}</details>`).join('')}
 <h2>Hinweise für die KI</h2><div class=card><textarea id=nt rows=3 placeholder="z. B. Schultern vorsichtig steigern">${esc(t.notes)}</textarea><small>Geht zur Planung an Google (Gemini). Keine Gesundheitsdetails oder Diagnosen eintragen.</small></div>
 <button onclick="saveSet()">Speichern</button><button class=g onclick="exportCsv()">Daten als Datei sichern</button><button class=g onclick="sb.auth.signOut().then(boot)">Abmelden</button>`;
}

Object.assign(window, {
  onActType, addAct, ai, addEx, setN, adj, rm, val, startPlan, startFree, addLive,
  tick, rmLive, abort, clearPlan, finish, bodyUpd, bodyTap, skchg, tg, saveSet
});