// Convocations : l'avocat convoque un client ; le client accepte, refuse ou demande un report ; l'avocat peut reporter.
import { api, $, $$, esc, toast, modal, ymd } from './app.mjs';

export const STATUS_RDV = { convocation: ['s-attente_docs', 'Réponse du client attendue'], report_demande: ['s-attente', 'Report demandé'], confirme: ['s-cloture', 'Confirmé'],
  refuse: ['s-refuse', 'Refusé par le client'], annule: ['s-refuse', 'Annulé'], termine: ['s-cloture', 'Terminé'] };
export const rdvPill = s => `<span class="pill ${STATUS_RDV[s]?.[0] || ''}">${esc(STATUS_RDV[s]?.[1] || s)}</span>`;
export const placeOf = a => a.place === 'Autre lieu' ? a.place_other || 'Autre lieu' : a.place || '';
const dayFr = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

// Convoquer un client (avec ou sans dossier)
export async function convocationModal({ clientId = null, caseNumber = null } = {}) {
  let F = await api(`/lawyer/convocations/form${clientId ? `?client=${clientId}` : ''}`);
  const tomorrow = ymd(new Date(Date.now() + 864e5));
  const fill = form => {
    $('#cv-who', form).innerHTML = F.client ? `<b>${esc(F.client.name)}</b>${F.client.phone ? ` · 📞 ${esc(F.client.phone)}` : ''}` : '<span class="muted">Aucun client choisi</span>';
    form.client_id.value = F.client?.id || '';
    $('#cv-case', form).innerHTML = `<option value="">Sans dossier</option>${F.cases.map(k => `<option value="${esc(k.number)}" ${k.number === caseNumber ? 'selected' : ''}>${esc(k.number)} — ${esc(k.title)}</option>`).join('')}`;
  };
  return modal({ title: 'Convoquer un client', wide: true, confirm: 'Envoyer la convocation', body: `<div class="form" style="gap:16px"><input type="hidden" name="client_id">
      <div class="field"><label for="cv-q">Client (pseudo Discord ou nom RP)</label><input class="input" id="cv-q" autocomplete="off" placeholder="Ex. : ZAZA"><div id="cv-r" class="nc-list"></div><p style="margin:8px 0 0" id="cv-who"></p></div>
      <div class="cf-grid">
        <div class="field"><label for="cv-case">Dossier</label><select class="input" id="cv-case" name="case_number"></select></div>
        <div class="field"><label for="cv-d">Date</label><input class="input" type="date" id="cv-d" name="date" required value="${tomorrow}" min="${ymd(new Date())}"></div>
        <div class="field"><label for="cv-t">Heure</label><input class="input" type="time" id="cv-t" name="time" required value="21:00"></div>
        <div class="field"><label for="cv-du">Durée</label><select class="input" id="cv-du" name="duration">${[15, 30, 45, 60, 90, 120].map(m => `<option value="${m}" ${m === 30 ? 'selected' : ''}>${m} min</option>`).join('')}</select></div>
        <div class="field"><label for="cv-p">Lieu</label><select class="input" id="cv-p" name="place">${F.places.map(x => `<option>${esc(x)}</option>`).join('')}</select></div>
        <div class="field" id="cv-po-f" hidden><label for="cv-po">Lequel ?</label><input class="input" id="cv-po" name="place_other" maxlength="120"></div>
        ${F.lawyers.length ? `<div class="field"><label for="cv-l">Avocat</label><select class="input" id="cv-l" name="lawyer_id"><option value="">Moi</option>${F.lawyers.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></div>` : ''}
      </div>
      <div class="field"><label for="cv-o">Objet de la convocation</label><textarea class="input" id="cv-o" name="reason" maxlength="500" required style="min-height:70px" placeholder="Ex. : préparer votre audition au DOJ ; apporter votre PPA et une pièce d’identité"></textarea></div>
      <p class="hint" style="margin:0">Le client la reçoit en message privé Discord (et dans son salon) avec trois boutons : accepter, demander un report, refuser. Il peut aussi répondre dans son espace client. Le créneau est bloqué dans votre agenda en attendant.</p></div>`,
    onOpen: d => {
      const form = $('form', d); fill(form);
      const q = $('#cv-q', form), r = $('#cv-r', form); let t;
      q.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
        const v = q.value.trim(); if (v.length < 2) { r.innerHTML = ''; return; }
        const { clients } = await api(`/lawyer/notes/clients?q=${encodeURIComponent(v)}`).catch(() => ({ clients: [] }));
        r.innerHTML = clients.map(c => `<button type="button" class="btn btn-quiet btn-sm" data-pick="${c.id}">${esc(c.name)}${c.username && c.username !== c.name ? ` · @${esc(c.username)}` : ''}</button>`).join(' ') || '<p class="muted" style="margin:6px 0 0">Aucun compte trouvé.</p>';
        $$('[data-pick]', r).forEach(b => b.onclick = async () => { F = await api(`/lawyer/convocations/form?client=${b.dataset.pick}`); fill(form); r.innerHTML = ''; q.value = ''; });
      }, 250); };
      $('#cv-p', form).onchange = e => { $('#cv-po-f', form).hidden = e.target.value !== 'Autre lieu'; };
    },
    onSubmit: x => { if (!x.client_id) throw new Error('Choisissez le client à convoquer.'); return api('/lawyer/convocations', { method: 'POST', body: x }); }
  }).then(r => { if (r?.appointment) toast(r.dm ? 'Convocation envoyée au client sur Discord.' : 'Convocation enregistrée. Le client la verra dans son espace (pas de message Discord possible).'); if (r?.salon && !r.salon.ok) toast(`Salon #convocation : ${r.salon.why}.`, 'error'); return r; });
}

// Avocat : reporter, ou accepter le créneau proposé par le client
export async function rescheduleModal(a) {
  const prop = a.report?.date ? `${dayFr(a.report.date)} à ${a.report.time}` : null;
  return modal({ title: 'Reporter le rendez-vous', confirm: 'Proposer cette date', body: `<div class="form" style="gap:14px">
      ${a.status === 'report_demande' ? `<div class="cf-note" style="margin:0">Le client demande un report${a.report?.motif ? ` : « ${esc(a.report.motif)} »` : ''}.${prop ? `<br>Créneau proposé : <b>${esc(prop)}</b> <button type="button" class="btn btn-sm" id="rs-acc" style="margin-left:8px">Accepter ce créneau</button>` : ''}${a.report?.text ? `<br>Disponibilités : ${esc(a.report.text)}` : ''}</div>` : ''}
      <p class="muted" style="margin:0">Actuellement : ${esc(dayFr(a.date))} à ${esc(a.time)}. La nouvelle date est envoyée au client, qui doit la confirmer.</p>
      <div class="cf-grid"><div class="field"><label for="rs-d">Nouvelle date</label><input class="input" type="date" id="rs-d" name="date" required value="${esc(a.report?.date || a.date)}" min="${ymd(new Date())}"></div>
        <div class="field"><label for="rs-t">Heure</label><input class="input" type="time" id="rs-t" name="time" required value="${esc(a.report?.time || a.time)}"></div></div>
      <div class="field"><label for="rs-m">Motif (transmis au client)</label><input class="input" id="rs-m" name="motif" maxlength="300" placeholder="${a.status === 'report_demande' ? 'Ex. : suite à votre demande' : 'Ex. : audience déplacée par le DOJ'}"></div></div>`,
    onOpen: d => { const b = $('#rs-acc', d); if (b) b.onclick = async () => { try { await api(`/appointments/${a.id}/reschedule`, { method: 'POST', body: { accept_proposal: true } }); d.close(); d.remove(); toast('Créneau du client accepté : rendez-vous confirmé.'); document.dispatchEvent(new Event('rdv:changed')); } catch (e) { toast(e.message, 'error'); } }; },
    onSubmit: x => api(`/appointments/${a.id}/reschedule`, { method: 'POST', body: x }) })
    .then(r => { if (r?.ok) { toast('Nouvelle date envoyée au client.'); document.dispatchEvent(new Event('rdv:changed')); } return r; });
}

// Client : répondre à une convocation ou demander un report
export async function respondModal(a, action) {
  if (action === 'accept') { await api(`/appointments/${a.id}/respond`, { method: 'POST', body: { action: 'accept' } }); toast('Rendez-vous confirmé. Votre avocat est prévenu.'); return true; }
  const report = action === 'report';
  return modal({ title: report ? 'Demander un report' : 'Refuser le rendez-vous', confirm: report ? 'Envoyer la demande' : 'Refuser', danger: !report, body: `<div class="form" style="gap:14px">
      <p class="muted" style="margin:0">Rendez-vous du ${esc(dayFr(a.date))} à ${esc(a.time)} avec ${esc(a.lawyer_name || 'votre avocat')}.</p>
      <div class="field"><label for="rp-m">Motif (transmis à votre avocat)</label><textarea class="input" id="rp-m" name="motif" required maxlength="500" style="min-height:70px"></textarea></div>
      ${report ? `<div class="cf-grid"><div class="field"><label for="rp-d">Date souhaitée (facultatif)</label><input class="input" type="date" id="rp-d" name="date" min="${ymd(new Date())}"></div>
        <div class="field"><label for="rp-t">Heure</label><input class="input" type="time" id="rp-t" name="time"></div></div>
        <div class="field"><label for="rp-x">Ou vos disponibilités</label><input class="input" id="rp-x" name="proposition" maxlength="200" placeholder="Ex. : jeudi ou vendredi après 21 h"></div>` : ''}</div>`,
    onSubmit: x => { if (report && !!x.date !== !!x.time) throw new Error('Indiquez la date et l’heure souhaitées, ou laissez les deux vides.'); return api(`/appointments/${a.id}/respond`, { method: 'POST', body: { action, ...x } }); } })
    .then(r => { if (r?.status) toast(report ? 'Demande de report envoyée à votre avocat.' : 'Rendez-vous refusé : votre avocat est prévenu.'); return r; });
}
