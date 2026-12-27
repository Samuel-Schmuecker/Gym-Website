import { S } from './state.js';

export function exportCsv() {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const n = Object.fromEntries(S.ex.map(e => [e.id, e.name]));
  const rows = [
    ['Datum', 'Übung', 'Satz', 'Gewicht_kg', 'Wiederholungen'],
    ...S.sets.map(x => [x.workouts?.day || '', n[x.exercise_id] || x.exercise_id, x.set_no, x.weight, x.reps]).sort((a, b) => a[0].localeCompare(b[0])),
    [],
    ['Datum', 'Aktivität', 'Minuten', 'Anstrengung'],
    ...S.acts.map(a => [a.day, a.type, a.minutes, a.intensity]),
    [],
    ['Datum', 'Gewicht_kg', 'Notiz'],
    ...S.weights.map(w => [w.day, w.weight_kg, w.note || '']).sort((a, b) => a[0].localeCompare(b[0])),
    [],
    ['Datum', 'Mahlzeit', 'kcal', 'Protein_g', 'Carbs_g', 'Fett_g', 'Quelle'],
    ...S.foods.map(x => [x.day, x.title, x.kcal, x.protein_g, x.carbs_g, x.fat_g, x.source]).sort((a, b) => a[0].localeCompare(b[0]))
  ];
  const u = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(';')).join('\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = u;
  a.download = 'gym-daten-' + S.today + '.csv';
  a.click();
}

window.exportCsv = exportCsv;