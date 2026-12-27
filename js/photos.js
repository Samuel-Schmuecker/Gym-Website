import { sb, $, S, wd, esc, load, render } from './state.js';
import { compressImg } from './nutrition.js';

const photoUrl = path => {
  const entry = S.photoUrls[path];
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  return entry.expiresAt > Date.now() ? entry.url : '';
};

export function essenFot() {
  const upCard = `<div class=card>
  <p class=n>Fortschrittsfotos bleiben privat in deinem eigenen Speicher und werden nicht an Gemini gesendet.</p>
  <label>Datum<input id=pDay type=date value="${S.today}"></label>
  <input id=pNote placeholder="Notiz (optional, z. B. Licht, Gewicht)">
  <input id=pFile type=file accept="image/*">
  <button onclick="uploadPhoto()">Foto hochladen</button>
  <p id=pMsg class=n></p>
 </div>`;

  const pA = S.photos.find(p => String(p.id) == S.cmpA), pB = S.photos.find(p => String(p.id) == S.cmpB);
  const photoBox = p => {
    if (!p) return '';
    const u = photoUrl(p.storage_path);
    return `<div class=pbox>${u ? `<img src="${u}" alt="Fortschrittsfoto ${p.day}">` : '<div style="aspect-ratio:3/4;display:grid;place-items:center;border:1px solid var(--line);border-radius:10px;color:var(--mut)">Lädt …</div>'}<small>${wd(p.day)}</small>${p.note ? `<p class=n>${esc(p.note)}</p>` : ''}</div>`;
  };

  const cmpCard = S.photos.length >= 2 ? `<h2>Vorher / Nachher</h2><div class=card>
  <div class=two>
   <select id=cmpA onchange="S.cmpA=this.value;render()">${S.photos.map(p => `<option value="${p.id}" ${String(p.id) == S.cmpA ? 'selected' : ''}>${wd(p.day)}</option>`).join('')}</select>
   <select id=cmpB onchange="S.cmpB=this.value;render()">${S.photos.map(p => `<option value="${p.id}" ${String(p.id) == S.cmpB ? 'selected' : ''}>${wd(p.day)}</option>`).join('')}</select>
  </div>
  <div class=pgrid style="margin-top:10px">${photoBox(pA)}${photoBox(pB)}</div>
 </div>` : '';

  const galCard = `<h2>Galerie (${S.photos.length})</h2>${S.photos.length ? S.photos.map(p => {
    const u = photoUrl(p.storage_path);
    return `<div class=card>
   <div class=fline><div><strong>${wd(p.day)}</strong>${p.note ? `<p class=n>${esc(p.note)}</p>` : ''}</div><button class="g warn mini" onclick="delPhoto(${p.id})">Löschen</button></div>
   ${u ? `<img src="${u}" loading=lazy style="width:100%;border-radius:10px;margin-top:8px" alt="Fortschrittsfoto ${p.day}">` : '<p class=n>Vorschau wird geladen …</p>'}
  </div>`;
  }).join('') : '<p class=n>Noch keine Fortschrittsfotos gespeichert.</p>'}`;

  return upCard + cmpCard + galCard;
}

export async function ensurePhotoUrls() {
  const missing = S.photos.map(p => p.storage_path).filter(path => path && !photoUrl(path));
  if (!missing.length || S.photoBusy) return;
  S.photoBusy = true;
  const { data, error } = await sb.storage.from('progress-photos').createSignedUrls(missing, 3600);
  S.photoBusy = false;
  if (error || !Array.isArray(data)) return;
  let changed = false;
  const expiresAt = Date.now() + 3500 * 1000;
  data.forEach(item => {
    if (item.path && item.signedUrl) {
      S.photoUrls[item.path] = { url: item.signedUrl, expiresAt };
      changed = true;
    }
  });
  if (changed && S.tab == 'essen' && S.et == 'fot') render();
}

export async function uploadPhoto() {
  const file = $('#pFile').files?.[0], day = $('#pDay').value || S.today, note = $('#pNote').value.trim(), msg = $('#pMsg');
  if (!file) { msg.textContent = 'Bitte zuerst ein Foto auswählen.'; return; }
  msg.textContent = 'Foto wird komprimiert und hochgeladen …';
  try {
    const res = await compressImg(file, 1400, 0.82);
    if (!res.blob) throw new Error('Komprimierung fehlgeschlagen.');
    const path = `${S.uid}/${day}_${Date.now()}.jpg`;
    const { error: ue } = await sb.storage.from('progress-photos').upload(path, res.blob, { contentType: 'image/jpeg', upsert: false });
    if (ue) { msg.textContent = 'Upload-Fehler: ' + ue.message; return; }
    const { error: de } = await sb.from('progress_photos').insert({ user_id: S.uid, day, storage_path: path, note: note || null });
    if (de) { await sb.storage.from('progress-photos').remove([path]); msg.textContent = 'Datenbank-Fehler: ' + de.message; return; }
    load();
  } catch (e) {
    msg.textContent = 'Fehler: ' + e.message;
  }
}

export async function delPhoto(id) {
  const p = S.photos.find(x => x.id == id);
  if (!p) return;
  if (!confirm('Fortschrittsfoto endgültig löschen?')) return;
  const { error: se } = await sb.storage.from('progress-photos').remove([p.storage_path]);
  if (se) return alert(se.message);
  const { error: de } = await sb.from('progress_photos').delete().eq('id', id);
  if (de) return alert(de.message);
  delete S.photoUrls[p.storage_path];
  load();
}

Object.assign(window, { uploadPhoto, delPhoto });