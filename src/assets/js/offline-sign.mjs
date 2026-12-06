// Signature recueillie en jeu (hors site) : l'avocat signe à la place du client ou de l'autre partie et l'atteste.
// Utilisé par l'espace avocat, la rédaction (« Mes contrats et documents ») et la fin de rédaction d'un acte pour un client.
import { api, esc, modal, toast } from './app.mjs';

export const offlineLabel = party => party === 'entreprise' ? 'Signer à la place du client (vu en jeu)…' : 'Signature de l’autre partie vue en jeu…';
// Qui peut encore signer hors site : l'entreprise (statut « entreprise ») ou l'autre partie (statut « signature »)
export const offlineParty = c => c.status === 'entreprise' ? 'entreprise' : c.status === 'signature' && !c.signatures?.employee && c.counter !== false ? 'autre' : null;

export async function offlineSign(c, party) {
  const ent = party === 'entreprise';
  const r = await modal({ title: ent ? `Signer à la place du client — ${c.ref}` : `Signature de l’autre partie vue en jeu — ${c.ref}`, confirm: 'Attester la signature',
    body: `<p class="muted" style="margin:0 0 10px">${ent ? `Le client (${esc(c.company || 'particulier')}) ne signe pas sur le site : vous attestez sa signature. Le document part ensuite ${c.counter ? 'à l’autre partie (lien sans compte ni Discord)' : 'en validation'}.` : `${esc(c.employee_name || 'L’autre partie')} ne signe pas sur le site : vous attestez sa signature, le document passe en validation.`} La mention « signé hors site, attesté par vous » figure sur le PDF.</p>
      ${ent ? `<div class="field"><label for="of-n">Nom du signataire pour le client</label><input class="input" id="of-n" name="name" required minlength="3" maxlength="80" value="${esc(c.employer_name || '')}"></div>
      <div class="field"><label for="of-t">Fonction</label><input class="input" id="of-t" name="title" maxlength="60" placeholder="Gérant"></div>` : ''}
      <div class="field"><label for="of-m">Comment la signature a été recueillie</label><select class="input" id="of-m" name="mode"><option value="presence">Signé en ma présence (en jeu)</option><option value="ecrit">Accord écrit reçu (message, courrier en jeu)</option></select></div>
      <div class="field"><label for="of-p">Précision (facultatif)</label><input class="input" id="of-p" name="note" maxlength="300" placeholder="Ex. : signé au cabinet le 6/12, capture dans le salon"></div>`,
    onSubmit: d => api(`/contracts/${c.id}/offline-sign`, { method: 'POST', body: { ...d, party } }) });
  if (!r) return null;
  if (r.sign_link) { try { await navigator.clipboard.writeText(r.sign_link); } catch { /* lien affiché dans le suivi */ } toast('Signature attestée. Lien de signature de l’autre partie copié : il fonctionne sans compte ni Discord.'); }
  else toast(r.status === 'validation' ? 'Signature attestée : le document attend maintenant la validation.' : 'Signature attestée.');
  return r;
}
