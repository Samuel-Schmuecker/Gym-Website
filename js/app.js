import { $, S, ds, ic, boot, setRender, setFotView } from './state.js';
import { heute, planTab, aktiv, verlauf, einst, mm } from './workout.js';
import { essen } from './nutrition.js';
import { essenFot, ensurePhotoUrls } from './photos.js';
import './export.js';

const IC = {
  heute: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  plan: '<path d="M5 6h14M5 12h14M5 18h9"/>',
  aktiv: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  essen: '<path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18M15 3v18M15 3c3 0 5 2.5 5 6s-2 5-5 5"/>',
  verlauf: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>'
};
const LB = { heute: 'Heute', plan: 'Plan', aktiv: 'Aktiv', essen: 'Essen', verlauf: 'Verlauf' };

export function render() {
  const T = { heute, plan: planTab, aktiv, essen, verlauf };
  $('#app').innerHTML = `<header><div><small>${new Date((S.today || ds(Date.now())) + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</small><h1>Gym Tracker</h1></div><button class=ico onclick="S.tab='einst';render();scrollTo(0,0)" aria-label="Einstellungen">${ic('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>')}</button></header>${S.err ? `<p class=err>Fehler: ${S.err}</p>` : ''}<main class=bento>${(S.tab == 'einst' ? einst : T[S.tab])()}</main><nav><div>${Object.keys(T).map(k => `<button class="${S.tab == k ? 'on' : ''}" onclick="S.tab='${k}';render();scrollTo(0,0)">${ic(IC[k])}${LB[k]}${k == 'aktiv' && S.live.on ? '<i class=dot></i>' : ''}</button>`).join('')}</div></nav>`;
  if (S.tab == 'essen' && S.et == 'fot') ensurePhotoUrls();
}

setRender(render);
setFotView(essenFot);
window.render = render;

setInterval(() => {
  const r = $('#rest'), e = $('#el');
  if (e && S.live.start) e.textContent = 'Dauer ' + mm((Date.now() - S.live.start) / 1e3);
  if (r) {
    const t = Math.ceil((S.rest - Date.now()) / 1e3);
    r.textContent = !S.rest ? '' : t > 0 ? 'Pause ' + mm(t) : 'Pause vorbei, weiter geht’s';
  }
}, 1000);

boot();