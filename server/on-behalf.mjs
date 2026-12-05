// Contrat rédigé par le cabinet pour une entreprise cliente : l'avocat prépare l'acte, le représentant de l'entreprise
// le relit et le signe depuis son espace client, puis l'autre partie signe et le cabinet valide.
import crypto from 'node:crypto';
import { all, get, update, now } from './store.mjs';
import { offerPrice } from '../shared/offers.mjs';
import { draftRights } from './payments.mjs';
import { dm } from './discord.mjs';
import { postToCompany } from './company-channel.mjs';

const GOLD = 0xC5A16B;
// Un membre du cabinet qui rédige pour une entreprise cliente dont il n'est pas lui-même représentant
export const onBehalf = (user, co) => (user?.role ?? 0) >= 1 && !!co?.id && !co.internal && !(co.rep_ids || []).includes(user.id);

// Entreprise abonnée à ce modèle (un de ses représentants l'a souscrit) : compris ; sinon facturé à l'acte = 3 semaines du modèle
export async function feeDue(co, key) {
  const reps = (await Promise.all((co.rep_ids || []).map(id => get('users', id)))).filter(Boolean);
  if (reps.some(u => draftRights(u).modules[key]?.active)) return { subscribed: true, amount: 0 };
  return { subscribed: false, amount: offerPrice(await all('services'), key, '3semaines') || 0 };
}

// Met l'acte en attente de la signature de l'entreprise et prévient ses représentants (message privé + salon de l'entreprise)
export async function holdForCompany(c, co, user) {
  const { contractPdf, titleOf, partyName } = await import('./contracts.mjs');
  await update('contracts', c.id, { status: 'entreprise', drafted_for_company: true, drafted_by_id: user.id, sign_token: null, updated_at: now() });
  const out = { ...c, status: 'entreprise', drafted_for_company: true, sign_token: null };
  const reps = (await Promise.all((co.rep_ids || []).map(id => get('users', id)))).filter(Boolean);
  const what = `${titleOf(out)}${partyName(out) ? ` — ${partyName(out)}` : ''}`;
  const text = `${what}\nPréparé par le cabinet (${out.drafted_by}) pour **${out.company}**. Relisez-le et signez-le dans votre espace client, onglet Contrats : l’autre partie recevra ensuite son lien de signature.`;
  await Promise.all(reps.filter(u => u.discord_id).map(u => dm(u.discord_id, { color: GOLD, title: `🖋️ À signer pour votre entreprise — ${out.ref}`, description: text },
    [['Relire et signer', '/espace-client.html#contrats']]).catch(() => null)));
  await postToCompany(out, { color: GOLD, title: `🖋️ À signer par l’entreprise — ${out.ref}`, description: text }, { name: `${out.ref}.pdf`, data: await contractPdf(out) },
    { ping: reps.map(u => u.discord_id).filter(Boolean), buttons: [['Relire et signer', '/espace-client.html#contrats']] }).catch(() => null);
  return out;
}
// À la signature de l'entreprise : le lien de signature de l'autre partie est créé seulement maintenant
export const newToken = () => crypto.randomBytes(18).toString('base64url');
