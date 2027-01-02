import { sb, $, S, DEF_NUT, ds, f, r1, nf, kfmt, esc, opts, wd, load, render, fotView } from './state.js';

const ACTF = { '1.2': '1,2 – kaum Bewegung', '1.375': '1,38 – leicht aktiv (1–3×)', '1.55': '1,55 – moderat aktiv (3–5×)', '1.725': '1,73 – sehr aktiv (6–7×)', '1.9': '1,9 – extrem aktiv' };
const NGOAL = { aufbau: 'Aufbau', halten: 'Halten', abnehmen: 'Abnehmen' };
const SRC_LB = { ai: 'KI', manual: 'Manuell', saved: 'Favorit' };

const pad2 = n => String(n).padStart(2, '0');
const nowTime = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const fmtTime = ts => {
  if (!ts) return '';
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? '' : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
const entryTs = x => x.logged_at || x.created_at || '';
const toLoggedIso = (day, time) => {
  const d = day || S.today;
  const t = /^\d{2}:\d{2}$/.test(time || '') ? time : nowTime();
  const dt = new Date(`${d}T${t}:00`);
  return Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString();
};
const clampDay = day => {
  const d = day || S.today;
  return S.today && d > S.today ? S.today : d;
};

async function insertFoodDb(payload, loggedIso) {
  let res = await sb.from('food_entries').insert({ ...payload, logged_at: loggedIso });
  if (res.error && /logged_at/i.test(res.error.message || '')) {
    res = await sb.from('food_entries').insert({ ...payload, created_at: loggedIso });
  }
  return res;
}

async function updateFoodDb(id, payload, loggedIso) {
  let res = await sb.from('food_entries').update({ ...payload, logged_at: loggedIso }).eq('id', id);
  if (res.error && /logged_at/i.test(res.error.message || '')) {
    res = await sb.from('food_entries').update({ ...payload, created_at: loggedIso }).eq('id', id);
  }
  return res;
}

export function avgWeight7() {
  const byDay = {};
  S.weights.filter(w => w.day >= S.d6 && w.day <= S.today).forEach(w => (byDay[w.day] ??= []).push(+w.weight_kg));
  const days = Object.values(byDay).filter(a => a.every(Number.isFinite));
  if (!days.length) return null;
  const means = days.map(a => a.reduce((s, v) => s + v, 0) / a.length);
  return r1(means.reduce((s, v) => s + v, 0) / means.length);
}

export function nutTarget() {
  const n = { ...DEF_NUT, ...(S.set?.nutrition || {}) };
  const w7 = avgWeight7(), latest = S.weights[0] ? +S.weights[0].weight_kg : null;
  const w = w7 || latest || 75, wSrc = w7 ? '7-Tage-Schnitt' : latest ? 'letztes Gewicht' : 'Referenzwert (75 kg)';
  const age = Math.max(14, Math.min(100, +n.age || 30)), h = Math.max(120, Math.min(230, +n.height_cm || 178)), act = +n.activity || 1.55;
  const bmr = Math.round(10 * w + 6.25 * h - 5 * age + (n.sex == 'w' ? -161 : 5));
  const tdee = Math.round(bmr * act);
  const target = Math.max(1200, Math.round(tdee + (+n.kcal_offset || 0)));
  const p = +n.protein_g > 0 ? Math.round(+n.protein_g) : Math.round(w * 1.8);
  const fa = +n.fat_g > 0 ? Math.round(+n.fat_g) : Math.round(w * 0.8);
  const c = +n.carbs_g > 0 ? Math.round(+n.carbs_g) : Math.max(0, Math.round((target - p * 4 - fa * 9) / 4));
  return { n, w, wSrc, bmr, tdee, target, p, c, fa };
}

export function essen() {
  const sbBtn = (k, l) => `<button class="${S.et == k ? 'on' : ''}" style="font-size:14px;padding:9px 4px" onclick="S.et='${k}';render()">${l}</button>`;
  const sub = `<div class=sub>${sbBtn('log', 'Tageslog')}${sbBtn('ver', 'Verlauf')}${sbBtn('gew', 'Gewicht')}${sbBtn('fot', 'Fotos')}</div>`;
  return sub + (S.et == 'ver' ? essenVer() : S.et == 'gew' ? essenGew() : S.et == 'fot' ? fotView() : essenLog());
}

function renderFoodRow(x) {
  if (S.editFoodId == x.id) {
    const tm = fmtTime(entryTs(x)) || nowTime();
    return `<div class=card>
      <span class=kicker>Eintrag bearbeiten</span>
      <input id="eTit_${x.id}" placeholder="Name" value="${esc(x.title)}">
      <div class=two>
        <div><small>Datum</small><input id="eDay_${x.id}" type=date max="${S.today}" value="${x.day || S.today}"></div>
        <div><small>Uhrzeit</small><input id="eTime_${x.id}" type=time value="${tm}"></div>
      </div>
      <div class=g3>
        <div><small>kcal *</small><input id="eKc_${x.id}" type=number min=0 value="${x.kcal}"></div>
        <div><small>Protein (g)</small><input id="ePr_${x.id}" type=number step="0.5" min=0 value="${x.protein_g || 0}"></div>
        <div><small>Carbs (g)</small><input id="eCa_${x.id}" type=number step="0.5" min=0 value="${x.carbs_g || 0}"></div>
      </div>
      <div class=g3><div><small>Fett (g)</small><input id="eFa_${x.id}" type=number step="0.5" min=0 value="${x.fat_g || 0}"></div></div>
      <div class=two><button onclick="saveEditFood(${x.id})">Speichern</button><button class=g onclick="cancelEditFood()">Abbrechen</button></div>
    </div>`;
  }
  const tm = fmtTime(entryTs(x));
  return `<div class=card>
    <div class=fline>
      <div>
        <strong>${esc(x.title)}</strong> <span class=src>${SRC_LB[x.source] || esc(x.source)}</span>${tm ? ` <small>${tm}</small>` : ''}
        <p class=n>${x.kcal} kcal · ${nf(x.protein_g)} g P · ${nf(x.carbs_g)} g K · ${nf(x.fat_g)} g F</p>
      </div>
      <div class=rowb style="margin:0">
        <button class="g mini" onclick="startEditFood(${x.id})">Bearbeiten</button>
        <button class="g mini" onclick="makeFavFromEntry(${x.id})" title="Als Favorit speichern">☆ Favorit</button>
        <button class="g warn mini" onclick="delFood(${x.id})">Löschen</button>
      </div>
    </div>
  </div>`;
}

export function essenLog() {
  const t = nutTarget(), tmNow = nowTime();
  const todayFoods = S.foods
    .filter(x => x.day == S.today)
    .sort((a, b) => entryTs(a).localeCompare(entryTs(b)) || a.id - b.id);
  const sum = todayFoods.reduce((a, x) => ({ k: a.k + (+x.kcal || 0), p: a.p + (+x.protein_g || 0), c: a.c + (+x.carbs_g || 0), f: a.f + (+x.fat_g || 0) }), { k: 0, p: 0, c: 0, f: 0 });
  const diff = t.target - Math.round(sum.k);
  const diffTxt = diff >= 0 ? `noch ${kfmt(diff)} kcal bis zum Ziel` : `${kfmt(-diff)} kcal über dem Ziel`;
  const pct = (v, m) => Math.min(100, Math.max(0, Math.round(v / (m || 1) * 100)));
  const kp = pct(sum.k, t.target), off = (226.2 * (1 - kp / 100)).toFixed(1);

  const ov = `<div class="card glass hero-full"><div class=hero-row>
  <div class=ring><svg viewBox="0 0 88 88"><circle class=trk cx=44 cy=44 r=36/><circle class=prg cx=44 cy=44 r=36 stroke-dasharray="226.2" stroke-dashoffset="${off}"/></svg><div class=ring-c><b>${kp}%</b><small>kcal</small></div></div>
  <div style="flex:1"><div class=fline><div><small>Heute gegessen</small><br><b>${kfmt(sum.k)} / ${kfmt(t.target)} kcal</b></div><span class=pill>${esc(t.n.goal == 'aufbau' ? 'Aufbau' : t.n.goal == 'abnehmen' ? 'Abnehmen' : 'Halten')}</span></div>
  <p class=n>${diffTxt}</p>
  <div class=mrow>
   <div class=mcol><small>Protein</small><strong>${nf(sum.p)} / ${t.p} g</strong><div class="bar thin"><i style="width:${pct(sum.p, t.p)}%"></i></div></div>
   <div class=mcol><small>Carbs</small><strong>${nf(sum.c)} / ${t.c} g</strong><div class="bar thin"><i style="width:${pct(sum.c, t.c)}%"></i></div></div>
   <div class=mcol><small>Fett</small><strong>${nf(sum.f)} / ${t.fa} g</strong><div class="bar thin"><i style="width:${pct(sum.f, t.fa)}%"></i></div></div>
  </div></div>
 </div></div>`;

  const favCard = `<div class=card><span class=kicker>Favoriten</span>${S.favs.length ? S.favs.map(m => `<div style="padding:8px 0;border-bottom:1px solid var(--line)">
  <div class=fline><div><strong>${esc(m.title)}</strong><p class=n style="margin:2px 0">${m.kcal} kcal · ${nf(m.protein_g)} g P · ${nf(m.carbs_g)} g K · ${nf(m.fat_g)} g F</p></div><button class="g warn mini" onclick="delFav(${m.id})">Löschen</button></div>
  <div class=rowb>${[0.5, 1, 1.5, 2].map(q => `<button class="g mini" onclick="$('#favF_${m.id}').value='${q}'">${f(q)}×</button>`).join('')}<input id="favF_${m.id}" type=number step="0.25" min="0.25" value="1" style="width:74px;margin:0;padding:6px 8px"><button class=mini onclick="addFav(${m.id})">+ Eintragen</button></div>
 </div>`).join('') : '<p class=n>Noch keine Favoriten gespeichert. Speichere ein Gericht als Favorit.</p>'}</div>`;

  const d = S.aiDraft;
  const aiDraftHtml = d ? `<div id=aiBox style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
  <b>Entwurf prüfen & anpassen</b> <span class=src>Sicherheit: ${esc(d.confidence)}</span>
  ${d.note ? `<p class=n>${esc(d.note)}</p>` : ''}
  <input id=dTit placeholder="Name der Mahlzeit" value="${esc(d.title)}">
  <div class=two>
    <div><small>Datum</small><input id=dDay type=date max="${S.today}" value="${S.today}"></div>
    <div><small>Uhrzeit</small><input id=dTime type=time value="${tmNow}"></div>
  </div>
  <div class=g3><div><small>kcal</small><input id=dKc type=number min=0 value="${d.kcal}"></div><div><small>Protein (g)</small><input id=dPr type=number step="0.5" min=0 value="${d.protein_g}"></div><div><small>Carbs (g)</small><input id=dCa type=number step="0.5" min=0 value="${d.carbs_g}"></div></div>
  <div class=g3><div><small>Fett (g)</small><input id=dFa type=number step="0.5" min=0 value="${d.fat_g}"></div></div>
  <label class=chk><input id=dFav type=checkbox><span>Auch als Favorit speichern</span></label>
  <div class=two><button onclick="saveAiFood()">Übernehmen</button><button class=g onclick="clearAiDraft()">Verwerfen</button></div>
 </div>` : '';

  const aiCard = `<div class=card><span class=kicker>KI-Schätzung</span>
  <textarea id=aiTxt rows=2 placeholder="z. B. 250 g Skyr, 60 g Haferflocken, 1 Banane"></textarea>
  <input id=aiFile type=file accept="image/*" onchange="onMealFile(this)">
  ${S.aiImg ? `<img id=aiPrev class=thumb src="${S.aiImg.url}" alt="Mahlzeit Vorschau">` : ''}
  <button onclick="runMealAi()">Mahlzeit schätzen</button>
  <p id=aiMsg class=n></p>
  ${aiDraftHtml}
 </div>`;

  const manCard = `<details class=card><summary>Manuell eintragen</summary>
  <input id=fTit placeholder="Name (z. B. Shake)" style="margin-top:8px">
  <div class=two>
    <div><small>Datum</small><input id=fDay type=date max="${S.today}" value="${S.today}"></div>
    <div><small>Uhrzeit</small><input id=fTime type=time value="${tmNow}"></div>
  </div>
  <div class=g3><div><small>kcal *</small><input id=fKc type=number min=0 placeholder="350"></div><div><small>Protein (g)</small><input id=fPr type=number step="0.5" min=0 placeholder="0"></div><div><small>Carbs (g)</small><input id=fCa type=number step="0.5" min=0 placeholder="0"></div></div>
  <div class=g3><div><small>Fett (g)</small><input id=fFa type=number step="0.5" min=0 placeholder="0"></div></div>
  <label class=chk><input id=fFav type=checkbox><span>Auch als Favorit speichern</span></label>
  <button onclick="saveManualFood()">Eintragen</button>
 </details>`;

  const listCard = `<div><div class=fline style="align-items:center"><h2 style="margin:0">Heutige Einträge (${todayFoods.length})</h2><button class="g mini" onclick="S.et='ver';render()">Verlauf →</button></div>${todayFoods.length ? todayFoods.map(renderFoodRow).join('') : '<p class=n>Heute noch keine Einträge.</p>'}</div>`;

  return ov + `<div class=bento>${favCard}${aiCard}</div><div class=bento>${manCard}${listCard}</div>`;
}

function essenVerList() {
  const range = S.foodRange || '7';
  const q = (S.foodQ || '').trim().toLowerCase();
  const baseMs = new Date((S.today || ds(Date.now())) + 'T12:00:00').getTime();
  const cutoff = range == '7' ? ds(baseMs - 6 * 864e5) : range == '30' ? ds(baseMs - 29 * 864e5) : '';
  const filtered = S.foods.filter(x => (!cutoff || x.day >= cutoff) && (!q || String(x.title || '').toLowerCase().includes(q)));
  if (!filtered.length) return '<p class=n>Keine Einträge für diesen Filter gefunden.</p>';

  const byDay = {};
  filtered.forEach(x => (byDay[x.day] ??= []).push(x));
  const days = Object.keys(byDay).sort().reverse();
  const t = nutTarget();
  S.openDays ??= {};

  return days.map((d, idx) => {
    const items = byDay[d].sort((a, b) => entryTs(a).localeCompare(entryTs(b)) || a.id - b.id);
    const sum = items.reduce((a, x) => ({ k: a.k + (+x.kcal || 0), p: a.p + (+x.protein_g || 0), c: a.c + (+x.carbs_g || 0), f: a.f + (+x.fat_g || 0) }), { k: 0, p: 0, c: 0, f: 0 });
    const diff = t.target - Math.round(sum.k);
    const diffTxt = diff >= 0 ? `noch ${kfmt(diff)} kcal` : `+${kfmt(-diff)} kcal über Ziel`;
    const isOpen = S.openDays[d] !== undefined ? S.openDays[d] : idx === 0;
    return `<details class="card hero-full" ${isOpen ? 'open' : ''} ontoggle="tgFoodDay('${d}',this.open)">
      <summary>
        <div class=fline>
          <div><strong>${wd(d)}</strong> <small>(${items.length} ${items.length == 1 ? 'Eintrag' : 'Einträge'})</small></div>
          <span>${kfmt(sum.k)} / ${kfmt(t.target)} kcal</span>
        </div>
        <p class=n style="font-weight:400;margin:2px 0 0">${diffTxt} · ${nf(sum.p)} g P · ${nf(sum.c)} g K · ${nf(sum.f)} g F</p>
      </summary>
      <div style="margin-top:10px">${items.map(renderFoodRow).join('')}</div>
    </details>`;
  }).join('');
}

export function essenVer() {
  const range = S.foodRange || '7';
  const chip = (k, l) => `<button class="chip ${range == k ? 'on' : ''}" onclick="setFoodRange('${k}')">${l}</button>`;
  return `<div class="card hero-full">
    <span class=kicker>Kalorien-Verlauf</span>
    <div class=chips>${chip('7', '7 Tage')}${chip('30', '30 Tage')}${chip('all', 'Alle')}</div>
    <input id=fSearch type=search placeholder="Mahlzeit suchen …" value="${esc(S.foodQ || '')}" oninput="onFoodSearch(this.value)">
  </div>
  <div id=fHistList class=hero-full>${essenVerList()}</div>`;
}

export function setFoodRange(r) { S.foodRange = r; render(); }
export function onFoodSearch(q) { S.foodQ = q; const el = $('#fHistList'); if (el) el.innerHTML = essenVerList(); }
export function tgFoodDay(d, open) { (S.openDays ??= {})[d] = !!open; }

export function startEditFood(id) {
  const x = S.foods.find(e => e.id == id);
  if (x?.day) (S.openDays ??= {})[x.day] = true;
  S.editFoodId = id;
  render();
}

export function cancelEditFood() { S.editFoodId = null; render(); }

export async function saveEditFood(id) {
  const title = $('#eTit_' + id)?.value.trim();
  const kcal = +$('#eKc_' + id)?.value;
  if (!title || !Number.isFinite(kcal) || kcal < 0) return alert('Bitte Name und gültige kcal angeben.');
  const day = clampDay($('#eDay_' + id)?.value);
  const time = $('#eTime_' + id)?.value || nowTime();
  const payload = {
    day,
    title,
    kcal: Math.max(0, Math.round(kcal)),
    protein_g: r1($('#ePr_' + id)?.value),
    carbs_g: r1($('#eCa_' + id)?.value),
    fat_g: r1($('#eFa_' + id)?.value)
  };
  const { error } = await updateFoodDb(id, payload, toLoggedIso(day, time));
  if (error) return alert(error.message);
  S.editFoodId = null;
  (S.openDays ??= {})[day] = true;
  load();
}

export async function addFood(row, alsoFav) {
  const day = clampDay(row.day);
  const loggedIso = toLoggedIso(day, row.time);
  const payload = {
    user_id: S.uid,
    day,
    title: row.title,
    kcal: Math.max(0, Math.round(+row.kcal || 0)),
    protein_g: r1(row.protein_g),
    carbs_g: r1(row.carbs_g),
    fat_g: r1(row.fat_g),
    source: row.source
  };
  const { error } = await insertFoodDb(payload, loggedIso);
  if (error) return alert(error.message);
  (S.openDays ??= {})[day] = true;
  if (alsoFav) {
    const { error: fe } = await sb.from('saved_meals').insert({
      user_id: S.uid,
      title: row.title,
      kcal: Math.max(0, Math.round(+row.kcal || 0)),
      protein_g: r1(row.protein_g),
      carbs_g: r1(row.carbs_g),
      fat_g: r1(row.fat_g)
    });
    if (fe) alert('Favorit konnte nicht gespeichert werden: ' + fe.message);
  }
  return true;
}

export async function addFav(id) {
  const m = S.favs.find(x => x.id == id);
  if (!m) return;
  const q = Math.max(0.1, Math.min(10, +$('#favF_' + id)?.value || 1));
  const ok = await addFood({ title: q == 1 ? m.title : `${m.title} (${f(q)}×)`, kcal: m.kcal * q, protein_g: m.protein_g * q, carbs_g: m.carbs_g * q, fat_g: m.fat_g * q, source: 'saved', day: S.today, time: nowTime() }, false);
  if (ok) load();
}

export async function delFav(id) {
  if (!confirm('Favorit löschen?')) return;
  const { error } = await sb.from('saved_meals').delete().eq('id', id);
  if (error) return alert(error.message);
  load();
}

export async function makeFavFromEntry(id) {
  const x = S.foods.find(e => e.id == id);
  if (!x) return;
  const { error } = await sb.from('saved_meals').insert({ user_id: S.uid, title: x.title, kcal: Math.max(0, Math.round(+x.kcal || 0)), protein_g: r1(x.protein_g), carbs_g: r1(x.carbs_g), fat_g: r1(x.fat_g) });
  if (error) return alert(error.message);
  alert('Als Favorit gespeichert.');
  load();
}

export async function delFood(id) {
  const { error } = await sb.from('food_entries').delete().eq('id', id);
  if (error) return alert(error.message);
  if (S.editFoodId == id) S.editFoodId = null;
  load();
}

export async function saveManualFood() {
  const title = $('#fTit').value.trim(), kcal = +$('#fKc').value;
  if (!title || !Number.isFinite(kcal) || kcal < 0) return alert('Bitte Name und kcal angeben.');
  const day = clampDay($('#fDay')?.value), time = $('#fTime')?.value || nowTime();
  const ok = await addFood({ title, kcal, protein_g: +$('#fPr').value || 0, carbs_g: +$('#fCa').value || 0, fat_g: +$('#fFa').value || 0, source: 'manual', day, time }, $('#fFav').checked);
  if (ok) load();
}

export function compressImg(file, maxEdge, quality) {
  return new Promise((resolve, reject) => {
    const u = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(u);
      const s = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * s));
      c.height = Math.max(1, Math.round(img.height * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', quality);
      c.toBlob(blob => resolve({ dataUrl, b64: dataUrl.split(',')[1] || '', blob }), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('Bild konnte nicht gelesen werden.')); };
    img.src = u;
  });
}

export async function onMealFile(inp) {
  const file = inp.files?.[0];
  if (!file) { S.aiImg = null; render(); return; }
  try {
    const res = await compressImg(file, 1024, 0.7);
    S.aiImg = { b64: res.b64, url: res.dataUrl };
    render();
  } catch (e) {
    alert(e.message);
  }
}

export async function runMealAi() {
  const text = $('#aiTxt').value.trim(), msg = $('#aiMsg');
  if (!text && !S.aiImg?.b64) { msg.textContent = 'Bitte eine Beschreibung eingeben oder ein Foto wählen.'; return; }
  msg.textContent = 'KI schätzt Mahlzeit …';
  const { data, error } = await sb.functions.invoke('meal-estimate', { body: { text, image_base64: S.aiImg?.b64 || '', mime_type: 'image/jpeg' } });
  if (error || data?.error) { msg.textContent = 'Fehler: ' + (error?.message || data?.error || 'keine Antwort'); return; }
  S.aiDraft = { title: data.title || 'Geschätzte Mahlzeit', kcal: +data.kcal || 0, protein_g: +data.protein_g || 0, carbs_g: +data.carbs_g || 0, fat_g: +data.fat_g || 0, confidence: data.confidence || 'mittel', note: data.note || '' };
  render();
}

export function clearAiDraft() {
  S.aiDraft = null;
  S.aiImg = null;
  render();
}

export async function saveAiFood() {
  const title = $('#dTit').value.trim() || 'Geschätzte Mahlzeit', kcal = +$('#dKc').value || 0;
  const day = clampDay($('#dDay')?.value), time = $('#dTime')?.value || nowTime();
  const ok = await addFood({ title, kcal, protein_g: +$('#dPr').value || 0, carbs_g: +$('#dCa').value || 0, fat_g: +$('#dFa').value || 0, source: 'ai', day, time }, $('#dFav').checked);
  if (ok) { S.aiDraft = null; S.aiImg = null; load(); }
}

export function weightChart() {
  const byDay = {};
  S.weights.forEach(w => (byDay[w.day] ??= []).push(+w.weight_kg));
  const pts = Object.keys(byDay).sort().slice(-30).map(d => ({ day: d, w: byDay[d].reduce((a, b) => a + b, 0) / byDay[d].length }));
  if (pts.length < 2) return '<p class=n>Ab 2 Tagen erscheint hier der Gewichtsverlauf.</p>';
  const ws = pts.map(p => p.w), lo = Math.min(...ws) - 0.5, hi = Math.max(...ws) + 0.5, sp = Math.max(1, hi - lo);
  const W = 340, H = 116, padL = 38, padR = 10, padT = 12, padB = 18;
  const xy = pts.map((p, i) => [padL + i * (W - padL - padR) / (pts.length - 1), padT + (1 - (p.w - lo) / sp) * (H - padT - padB)]);
  const poly = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const area = `${xy[0][0].toFixed(1)},${H - padB} ${poly} ${xy[xy.length - 1][0].toFixed(1)},${H - padB}`;
  return `<svg class=wsvg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf">
  <defs><linearGradient id="wg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity=".35"/><stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/></linearGradient></defs>
  <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--line)"/>
  <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--line)"/>
  <text x="${padL - 4}" y="${padT + 4}" text-anchor="end" font-size="10" fill="var(--mut)">${f(hi.toFixed(1))}</text>
  <text x="${padL - 4}" y="${H - padB + 3}" text-anchor="end" font-size="10" fill="var(--mut)">${f(lo.toFixed(1))}</text>
  <text x="${padL}" y="${H - 3}" font-size="10" fill="var(--mut)">${pts[0].day.slice(8)}.${pts[0].day.slice(5, 7)}.</text>
  <text x="${W - padR}" y="${H - 3}" text-anchor="end" font-size="10" fill="var(--mut)">${pts[pts.length - 1].day.slice(8)}.${pts[pts.length - 1].day.slice(5, 7)}.</text>
  <polygon points="${area}" fill="url(#wg)"/>
  <polyline fill="none" stroke="var(--ac)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${poly}"/>
  ${xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="var(--ac)"/>`).join('')}
 </svg>`;
}

export function essenGew() {
  const w7 = avgWeight7(), latest = S.weights[0], t = nutTarget(), n = t.n;
  const summary = `<div class="card glass"><span class=kicker>7-Tage-Durchschnitt</span><b class=bigw>${w7 != null ? f(w7.toFixed(1)) + ' kg' : '–'}</b>
  <p class=n>${latest ? `Letzter Wert: ${f(r1(latest.weight_kg))} kg (${wd(latest.day)})` : 'Noch kein Gewicht eingetragen.'}</p>
  ${weightChart()}</div>`;

  const logCard = `<div class=card><span class=kicker>Gewicht eintragen</span>
  <label>Gewicht (kg)<input id=wKg type=number step="0.1" inputmode="decimal" placeholder="${latest ? latest.weight_kg : '75.0'}"></label>
  <label>Datum<input id=wDay type=date value="${S.today}"></label>
  <input id=wNote placeholder="Notiz (optional, z. B. morgens nüchtern)">
  <button onclick="saveWeight()">Gewicht speichern</button>
 </div>`;

  const listCard = S.weights.length ? `<div class=card><span class=kicker>Letzte Einträge</span>${S.weights.slice(0, 14).map(w => `<div class=fline style="padding:6px 0;border-bottom:1px solid var(--line)">
  <div><strong>${f(r1(w.weight_kg))} kg</strong> <small>${wd(w.day)}</small>${w.note ? `<p class=n>${esc(w.note)}</p>` : ''}</div>
  <button class="g warn mini" onclick="delWeight(${w.id})">Löschen</button>
 </div>`).join('')}</div>` : '';

  const profCard = `<div class=card><span class=kicker>Kalorienbedarf & Profil</span>
  <p class=n>Berechnung nach Mifflin-St Jeor mit ${esc(t.wSrc)} (${f(t.w)} kg).</p>
  <div class=g3 style="margin:10px 0">
   <div><small>Grundumsatz</small><strong>${kfmt(t.bmr)} kcal</strong></div>
   <div><small>Gesamtumsatz</small><strong>${kfmt(t.tdee)} kcal</strong></div>
   <div><small>Tagesziel</small><strong>${kfmt(t.target)} kcal</strong></div>
  </div>
  <label>Geschlecht<select id=nSex><option value="m" ${n.sex != 'w' ? 'selected' : ''}>Männlich</option><option value="w" ${n.sex == 'w' ? 'selected' : ''}>Weiblich</option></select></label>
  <label>Alter (Jahre)<input id=nAge type=number min=14 max=100 value="${n.age}"></label>
  <label>Größe (cm)<input id=nHei type=number min=120 max=230 value="${n.height_cm}"></label>
  <label>Aktivität<select id=nAct>${Object.entries(ACTF).map(([k, l]) => `<option value="${k}" ${String(n.activity) == k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Ziel<select id=nGoal onchange="onGoalChg(this.value)">${opts(NGOAL, n.goal)}</select></label>
  <label>kcal-Anpassung<input id=nOff type=number step="50" value="${n.kcal_offset}"></label>
  <small>z. B. +250 für Aufbau, 0 zum Halten, −400 zum Abnehmen</small>
  <details style="margin-top:8px"><summary>Optionale Makro-Ziele (0 = automatisch)</summary>
   <label>Protein (g)<input id=nPr type=number min=0 value="${n.protein_g || 0}"></label>
   <label>Carbs (g)<input id=nCa type=number min=0 value="${n.carbs_g || 0}"></label>
   <label>Fett (g)<input id=nFa type=number min=0 value="${n.fat_g || 0}"></label>
   <small>Aktuelle Zielwerte: ${t.p} g P · ${t.c} g K · ${t.fa} g F</small>
  </details>
  <button onclick="saveNutSet()">Profil & Bedarf speichern</button>
 </div>`;

  return `<div class=bento>${summary}${logCard}</div><div class=bento>${profCard}${listCard}</div>`;
}

export function onGoalChg(g) {
  const off = $('#nOff');
  if (off) off.value = g == 'aufbau' ? 250 : g == 'abnehmen' ? -400 : 0;
}

export async function saveWeight() {
  const w = +$('#wKg').value, day = $('#wDay').value || S.today, note = $('#wNote').value.trim();
  if (!Number.isFinite(w) || w < 25 || w > 300) return alert('Bitte ein gültiges Gewicht in kg eingeben.');
  const { error } = await sb.from('body_weights').insert({ user_id: S.uid, day, weight_kg: r1(w), note: note || null });
  if (error) return alert(error.message);
  load();
}

export async function delWeight(id) {
  const { error } = await sb.from('body_weights').delete().eq('id', id);
  if (error) return alert(error.message);
  load();
}

export async function saveNutSet() {
  S.set.nutrition = {
    sex: $('#nSex').value,
    age: +$('#nAge').value || 30,
    height_cm: +$('#nHei').value || 178,
    activity: +$('#nAct').value || 1.55,
    goal: $('#nGoal').value,
    kcal_offset: +$('#nOff').value || 0,
    protein_g: Math.max(0, +$('#nPr').value || 0),
    carbs_g: Math.max(0, +$('#nCa').value || 0),
    fat_g: Math.max(0, +$('#nFa').value || 0)
  };
  const { error } = await sb.from('settings').upsert({ user_id: S.uid, data: S.set });
  if (error) return alert(error.message);
  alert('Profil gespeichert.');
  render();
}

Object.assign(window, {
  addFav, delFav, makeFavFromEntry, delFood, saveManualFood, onMealFile,
  runMealAi, clearAiDraft, saveAiFood, onGoalChg, saveWeight, delWeight, saveNutSet,
  setFoodRange, onFoodSearch, tgFoodDay, startEditFood, cancelEditFood, saveEditFood
});