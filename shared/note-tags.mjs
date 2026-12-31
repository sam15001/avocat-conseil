// Sous-catégories des notes de dossier (une note peut en avoir plusieurs) : pour retrouver vite une note dans un dossier
export const NOTE_TAGS = [
  { key: 'prestation', label: 'Prestation', icon: '💼' },
  { key: 'preuve', label: 'Preuve / pièce', icon: '🧾' },
  { key: 'temoignage', label: 'Témoignage', icon: '🗣️' },
  { key: 'faits', label: 'Faits', icon: '📌' },
  { key: 'strategie', label: 'Stratégie / arguments', icon: '♟️' },
  { key: 'procedure', label: 'Procédure / délais', icon: '⏱️' },
  { key: 'audience', label: 'Audience', icon: '⚖️' },
  { key: 'echange', label: 'Échange avec le client', icon: '💬' },
  { key: 'honoraires', label: 'Honoraires', icon: '💵' },
  { key: 'autre', label: 'Autre', icon: '📝' }
];
export const NOTE_TAG_BY_KEY = Object.fromEntries(NOTE_TAGS.map(t => [t.key, t]));
// Garde les catégories connues, sans doublon ; « Prestation » est ajoutée d'office quand la note propose des prestations
export const cleanTags = (tags, services = []) => {
  const t = [...new Set((Array.isArray(tags) ? tags : []).map(String).filter(k => NOTE_TAG_BY_KEY[k]))];
  if (services.length && !t.includes('prestation')) t.unshift('prestation');
  return t;
};
