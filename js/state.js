const { SB_URL, SB_KEY } = window.CONFIG || {};
if (!SB_URL || SB_URL.startsWith('DEINE')) {
  document.body.innerHTML = '<p>config.js fehlt oder ist nicht ausgefüllt.</p>';
  throw new Error('config');
}

export const sb = window.supabase.createClient(SB_URL, SB_KEY);
export const $ = s => document.querySelector(s);
export const f = n => String(n).replace('.', ',');
export const ds = t => new Date(t).toLocaleDateString('sv');
export const r1 = v => Math.round((+v || 0) * 10) / 10;
export const nf = v => f(r1(v));
export const kfmt = v => Math.round(+v || 0).toLocaleString('de-DE');
export const esc = t => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${k == v ? 'selected' : ''}>${l}</option>`).join('');
export const dow = s => new Date((s || S.today) + 'T12:00:00').getDay();
export const wd = d => new Date(d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
export const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

export const G = ['Brust', 'Rücken', 'Schultern', 'Bizeps', 'Trizeps', 'Unterarme', 'Beine', 'Rumpf'];
export const ACT = {
  Ski: { Beine: 3, Rumpf: 1 },
  Skitouren: { Beine: 3, Rumpf: 1 },
  Bouldern: { Rücken: 2, Bizeps: 2, Unterarme: 3, Schultern: 1 },
  Laufen: { Beine: 2 },
  Sonstiges: {}
};
export const DEF_NUT = { sex: 'm', age: 30, height_cm: 178, activity: 1.55, goal: 'halten', kcal_offset: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
export const DEF = { goals: ['muskel', 'ober', 'bouldern'], goal_text: '', exp: 'anfaenger', style: 'muskel', days: 5, minutes: 60, boulder: 1, rest: 90, bdays: [], fdays: [], excl: [], notes: '', nutrition: DEF_NUT };
export const GOALS = { muskel: 'Muskelaufbau am ganzen Körper', ober: 'Oberkörper betonen', bouldern: 'Stärker fürs Bouldern', kraft: 'Mehr Kraft' };
export const EXPL = { anfaenger: 'Anfänger', fort: 'Fortgeschritten', profi: 'Profi' };
export const STY = { muskel: 'Muskelaufbau (Standard)', kraft: 'Kraft (5–8 Wdh)', mix: 'Mix (6–10 Wdh)' };
export const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export const S = {
  tab: 'heute',
  et: 'log',
  ex: [],
  sets: [],
  acts: [],
  chk: { soreness: {}, energy: 'mittel' },
  plan: [],
  note: '',
  tags: [],
  live: { wid: null, done: {}, on: false, ex: [] },
  weights: [],
  favs: [],
  foods: [],
  photos: [],
  photoUrls: {},
  aiDraft: null,
  aiImg: null,
  cmpA: '',
  cmpB: ''
};

let _render = () => {};
export const setRender = fn => { _render = fn; };
export function render() { _render(); }

let _fotView = () => '';
export const setFotView = fn => { _fotView = fn; };
export function fotView() { return _fotView(); }

export async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  session ? load() : login();
}

export function login(m = '') {
  $('#app').innerHTML = `<div style="margin-top:14vh"><h1>Gym Tracker</h1><p>Training planen, Sätze abhaken, Fortschritt sehen.</p><p class=err>${m}</p><input id=em type=email placeholder="E-Mail"><input id=pw type=password placeholder="Passwort"><button onclick="auth(1)">Anmelden</button> <button class=g onclick="auth(0)">Registrieren</button></div>`;
}

export async function auth(i) {
  const c = { email: $('#em').value, password: $('#pw').value };
  let r = i ? await sb.auth.signInWithPassword(c) : await sb.auth.signUp(c);
  if (!i && !r.error) r = await sb.auth.signInWithPassword(c);
  r.error ? login(r.error.message) : load();
}

export async function load() {
  const now = Date.now();
  S.today = ds(now);
  S.d3 = ds(now - 3 * 864e5);
  S.d6 = ds(now - 6 * 864e5);
  S.d7 = ds(now - 7 * 864e5);
  const [u, e, s, a, c, dr, se, bw, sm, fe, pp] = await Promise.all([
    sb.auth.getUser(),
    sb.from('exercises').select('*').order('name'),
    sb.from('sets').select('exercise_id,set_no,weight,reps,workout_id,workouts(day)').order('set_no').limit(2000),
    sb.from('activities').select('*').order('day', { ascending: false }).limit(300),
    sb.from('checkins').select('*').eq('day', S.today).maybeSingle(),
    sb.from('drafts').select('*').maybeSingle(),
    sb.from('settings').select('data').maybeSingle(),
    sb.from('body_weights').select('*').order('day', { ascending: false }).order('id', { ascending: false }).limit(180),
    sb.from('saved_meals').select('*').order('title'),
    sb.from('food_entries').select('*').order('day', { ascending: false }).order('id', { ascending: false }).limit(1000),
    sb.from('progress_photos').select('*').order('day', { ascending: false }).order('id', { ascending: false }).limit(100)
  ]);
  S.err = [e, s, a, c, dr, se, bw, sm, fe, pp].map(x => x.error?.message).filter(Boolean).join(' | ');
  S.uid = u.data.user.id;
  const rawSet = se.data?.data || {};
  S.set = { ...DEF, ...rawSet, nutrition: { ...DEF_NUT, ...(rawSet.nutrition || {}) } };
  S.ex = e.data || [];
  S.sets = (s.data || []).filter(x => x.workouts?.day);
  S.acts = a.data || [];
  if (c.data) S.chk = c.data;
  S.weights = bw.data || [];
  S.favs = sm.data || [];
  S.foods = fe.data || [];
  S.photos = pp.data || [];
  if (S.photos.length) {
    if (!S.photos.some(p => String(p.id) == S.cmpA)) S.cmpA = String(S.photos[S.photos.length - 1].id);
    if (!S.photos.some(p => String(p.id) == S.cmpB)) S.cmpB = String(S.photos[0].id);
  } else {
    S.cmpA = '';
    S.cmpB = '';
  }
  if (!S.dl && dr.data) {
    S.plan = Array.isArray(dr.data.plan) ? dr.data.plan : [];
    S.note = dr.data.note || '';
    S.live = dr.data.live || { wid: null, done: {} };
    S.tags = Array.isArray(S.live.ptags) ? S.live.ptags : Array.isArray(S.live.tags) ? S.live.tags : [];
    const rawDone = S.live.done && typeof S.live.done === 'object' ? S.live.done : {};
    S.live.done = Object.fromEntries(Object.entries(rawDone).filter(([, v]) => Boolean(v)).map(([k]) => [k, true]));
    if ((S.live.wid || Object.keys(S.live.done).length) && !S.live.on) {
      S.live.on = true;
      S.live.ex = S.plan.map(p => ({ ...p }));
    } // alter Draft: Training lief noch über den Plan
    S.live.ex = Array.isArray(S.live.ex) ? S.live.ex : [];
    if (S.live.on) S.tab = 'aktiv';
    S.plan = S.plan.filter(p => p && S.ex.some(x => x.id == p.id));
  }
  S.dl = 1;
  render();
}

export function persist() {
  if (!S.uid) return;
  sb.from('drafts').upsert({
    user_id: S.uid,
    plan: S.plan,
    note: S.note,
    live: { ...S.live, ptags: S.tags },
    updated_at: new Date().toISOString()
  }).then(r => {
    if (r.error && !S.pe) {
      S.pe = 1;
      alert('Plan konnte nicht gespeichert werden: ' + r.error.message);
    }
  });
}

Object.assign(window, { $, sb, S, boot, auth, render });