// Agenda du cabinet : semaine par avocat (menu déroulant) ou agenda commun, événements internes, rappels Discord
import { api, $, $$, esc, toast, modal, confirmModal, ymd } from './app.mjs';

const HOUR = 44;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dayLabel = d => { const t = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const longDay = s => new Date(`${s}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

let state = null;
try { state = JSON.parse(localStorage.getItem('agenda') || 'null'); } catch { /* stockage indisponible */ }
const save = () => { try { localStorage.setItem('agenda', JSON.stringify({ who: state.who })); } catch { /* rien */ } };

export async function renderAgenda(box) {
  state = { who: state?.who || 'me', start: state?.start || monday(new Date()) };
  const load = async () => {
    const from = ymd(state.start), to = ymd(addDays(state.start, 6));
    box.innerHTML = '<span class="loader">Chargement de l’agenda</span>';
    let d;
    try { d = await api(`/agenda?from=${from}&to=${to}&who=${encodeURIComponent(state.who)}`); }
    catch (e) { if (state.who !== 'me') { state.who = 'me'; save(); return load(); } box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; return; }
    draw(d);
  };

  function draw(d) {
    const color = new Map(d.lawyers.map((l, i) => [l.id, (i % 8) + 1]));
    const days = Array.from({ length: 7 }, (_, i) => addDays(state.start, i)), today = ymd(new Date());
    const items = d.items.map(x => ({ ...x, s: mins(x.time), e: Math.min(24 * 60, mins(x.time) + (x.duration || 30)) }));
    const lo = Math.min(8 * 60, ...items.map(x => Math.floor(x.s / 60) * 60)), hi = Math.max(24 * 60, ...items.map(x => Math.ceil(x.e / 60) * 60));
    const hours = Array.from({ length: (hi - lo) / 60 }, (_, i) => lo + i * 60);
    const who = state.who === 'all' ? 'all' : state.who === 'me' ? 'me' : String(state.who);
    const label = x => x.kind === 'event' ? x.title : `${x.pending ? '⏳ ' : ''}${x.title}${state.who === 'all' ? ` · ${x.lawyer_name}` : ''}`;
    const cls = x => `${x.kind === 'event' ? 'ag-item ev' : `ag-item c${color.get(x.lawyer_id) || 1}`}${(x.e - x.s) < 45 ? ' short' : ''}${x.pending ? ' pending' : ''}`;
    // Chevauchements : côte à côte
    const lanes = list => {
      const out = [], sorted = [...list].sort((a, b) => a.s - b.s || b.e - a.e);
      let group = [], end = -1;
      const flush = () => { const cols = []; for (const x of group) { let c = cols.findIndex(e => e <= x.s); if (c < 0) { c = cols.length; cols.push(0); } cols[c] = x.e; x.lane = c; } group.forEach(x => { x.lanes = cols.length; out.push(x); }); group = []; };
      for (const x of sorted) { if (x.s >= end && group.length) flush(); group.push(x); end = Math.max(end, x.e); }
      if (group.length) flush();
      return out;
    };
    box.innerHTML = `
      <div class="ag-bar">
        <div class="field" style="margin:0"><label for="ag-who" class="sr-only">Agenda affiché</label>
          <select class="input" id="ag-who">
            <option value="me" ${who === 'me' ? 'selected' : ''}>Mon agenda</option>
            <option value="all" ${who === 'all' ? 'selected' : ''}>Agenda commun — tout le cabinet</option>
            <optgroup label="Agenda d’un avocat">${d.lawyers.filter(l => l.id !== d.me).map(l => `<option value="${l.id}" ${who === String(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>
          </select></div>
        <div class="ag-nav"><button class="btn btn-ghost btn-sm" data-go="-1" aria-label="Semaine précédente">‹</button><button class="btn btn-ghost btn-sm" data-go="0">Aujourd’hui</button><button class="btn btn-ghost btn-sm" data-go="1" aria-label="Semaine suivante">›</button>
          <b class="ag-week">${esc(days[0].toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }))} – ${esc(days[6].toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }))}</b></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ghost btn-sm" id="ag-conv">Convoquer un client</button><button class="btn btn-sm" id="ag-new">+ Événement</button></div>
      </div>
      ${state.who === 'all' ? `<div class="ag-legend">${d.lawyers.map(l => `<span><i class="ag-dot c${color.get(l.id)}"></i>${esc(l.name)}</span>`).join('')}<span><i class="ag-dot ev"></i>Événement du cabinet</span></div>` : ''}
      <div class="ag-grid" style="--hours:${hours.length}">
        <div class="ag-head"><span></span>${days.map(x => `<span class="${ymd(x) === today ? 'today' : ''}">${esc(dayLabel(x))}</span>`).join('')}</div>
        <div class="ag-body">
          <div class="ag-hours">${hours.map(h => `<span style="height:${HOUR}px">${hhmm(h)}</span>`).join('')}</div>
          ${days.map(x => { const ds = ymd(x); return `<div class="ag-col${ds === today ? ' today' : ''}" style="height:${hours.length * HOUR}px">${hours.map(() => `<i style="height:${HOUR}px"></i>`).join('')}
            ${lanes(items.filter(i => i.date === ds)).map(i => `<button type="button" class="${cls(i)}" data-it="${i.kind}:${i.id}" title="${esc(`${i.time} · ${label(i)}`)}" style="top:${((i.s - lo) / 60) * HOUR}px;height:${Math.max(22, ((i.e - i.s) / 60) * HOUR - 2)}px;left:calc(${(i.lane / i.lanes) * 100}% + 2px);width:calc(${100 / i.lanes}% - 4px)">
              <b>${esc(i.time)}</b> ${esc(label(i))}</button>`).join('')}</div>`; }).join('')}
        </div>
      </div>
      <div class="ag-list">${days.map(x => { const ds = ymd(x), list = items.filter(i => i.date === ds); return list.length ? `<div class="agenda-day"><h4>${esc(longDay(ds))}</h4>${list.map(i => `<button type="button" class="ag-row ${cls(i)}" data-it="${i.kind}:${i.id}"><b>${esc(i.time)}</b><span>${esc(label(i))}${i.kind === 'event' ? ` <small>${esc(i.type_label)}</small>` : ''}</span></button>`).join('')}</div>` : ''; }).join('') || '<p class="muted">Rien cette semaine.</p>'}</div>
      <p class="hint" style="margin:10px 0 0">Rappel Discord une heure avant chaque rendez-vous (avocat et client) et chaque événement, et le programme du jour chaque matin.</p>`;
    $('#ag-who', box).onchange = e => { state.who = e.target.value; save(); load(); };
    $$('[data-go]', box).forEach(b => b.onclick = () => { const n = +b.dataset.go; state.start = n ? addDays(state.start, 7 * n) : monday(new Date()); load(); });
    $('#ag-conv', box).onclick = async () => { const { convocationModal } = await import('./convocation.mjs'); if (await convocationModal()) load(); };
    $('#ag-new', box).onclick = async () => { if (await eventModal(d)) { toast('Événement ajouté à l’agenda.'); load(); } };
    $$('[data-it]', box).forEach(b => b.onclick = () => { const [k, id] = b.dataset.it.split(':'); details(d, d.items.find(x => x.kind === k && String(x.id) === id)); });
    // Ouvre la grille sur la première heure occupée (ou 14 h)
    const first = items.length ? Math.min(...items.map(i => i.s)) : 14 * 60;
    const body = $('.ag-body', box); if (body) body.scrollTop = Math.max(0, ((first - lo) / 60) * HOUR - 20);
  }

  async function details(d, x) {
    if (!x) return;
    const rows = x.kind === 'rdv'
      ? [['Quand', `${longDay(x.date)} à ${x.time} (${x.duration} min)`], ['Avocat', x.lawyer_name], ['Client', x.title], ['Motif', x.note || '—'], ...(x.pending ? [['Statut', x.pending]] : []), ...(x.case_number ? [['Dossier', `<a href="/dossier.html?n=${encodeURIComponent(x.case_number)}">${esc(x.case_number)}</a>`]] : []), ['Rappel Discord', x.reminded ? 'Envoyé' : 'Une heure avant']]
      : [['Quand', `${longDay(x.date)} à ${x.time} (${x.duration} min)`], ['Type', x.type_label], ['Lieu', x.place || '—'], ['Participants', x.participant_names || '—'], ['Note', x.note || '—'], ['Rappel Discord', x.remind ? 'Une heure avant' : 'Non'], ['Ajouté par', x.by || '—']];
    const body = `<dl class="recap" style="border:0;margin:0">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${k === 'Dossier' ? v : esc(v)}</dd></div>`).join('')}</dl>${x.can_edit ? '<button type="button" class="btn btn-quiet btn-sm" id="ag-del" style="margin-top:14px">Supprimer l’événement</button>' : ''}`;
    let deleted = false;
    const r = await modal({ title: x.kind === 'rdv' ? `Rendez-vous — ${x.title}` : x.title, body, confirm: x.can_edit ? 'Modifier' : 'Fermer', cancel: 'Fermer',
      onOpen: dlg => { $('#ag-del', dlg)?.addEventListener('click', async () => {
        if (!await confirmModal('Supprimer cet événement ?', 'Il disparaît de l’agenda de tous les participants.', { confirm: 'Supprimer', cancel: 'Garder', danger: true })) return;
        try { await api(`/agenda/events/${x.id}`, { method: 'DELETE' }); deleted = true; toast('Événement supprimé.'); $('[data-cancel]', dlg).click(); } catch (e) { toast(e.message, 'error'); }
      }); } });
    if (deleted) return load();
    if (r && x.can_edit && await eventModal(d, x)) { toast('Événement modifié.'); load(); }
  }

  await load();
}

async function eventModal(d, ev = null) {
  const sel = ev && ev.participants !== 'all' ? new Set(ev.participants) : null;
  const body = `<div class="form" style="gap:14px">
    <div class="field"><label for="ev-t">Titre</label><input class="input" id="ev-t" name="title" required maxlength="100" value="${esc(ev?.title || '')}" placeholder="Ex. : réunion d’équipe, audience du PDM"></div>
    <div class="cf-grid">
      <div class="field"><label for="ev-k">Type</label><select class="input" id="ev-k" name="kind">${Object.entries(d.kinds).map(([k, l]) => `<option value="${k}" ${ev?.type === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label for="ev-d">Date</label><input class="input" type="date" id="ev-d" name="date" required value="${esc(ev?.date || ymd(new Date()))}"></div>
      <div class="field"><label for="ev-h">Heure</label><input class="input" type="time" id="ev-h" name="time" required value="${esc(ev?.time || '20:00')}"></div>
      <div class="field"><label for="ev-du">Durée (min)</label><input class="input" type="number" id="ev-du" name="duration" min="5" max="720" step="5" value="${ev?.duration || 60}"></div>
    </div>
    <div class="field"><label for="ev-p">Lieu</label><input class="input" id="ev-p" name="place" maxlength="120" value="${esc(ev?.place || 'Cabinet, Eclipse Boulevard')}"></div>
    <div class="field"><span class="label">Participants</span><div class="chips">
      <label class="chip"><input type="radio" name="who" value="all" ${!sel ? 'checked' : ''}><span>Tout le cabinet</span></label>
      <label class="chip"><input type="radio" name="who" value="some" ${sel ? 'checked' : ''}><span>Avocats choisis</span></label></div>
      <div class="cf-checks" id="ev-ppl" style="margin-top:10px" ${sel ? '' : 'hidden'}>${d.lawyers.map(l => `<label class="check"><input type="checkbox" data-p="${l.id}" ${sel?.has(l.id) || (!sel && l.id === d.me) ? 'checked' : ''}> ${esc(l.name)}</label>`).join('')}</div></div>
    <div class="field"><label for="ev-n">Note (facultatif)</label><textarea class="input" id="ev-n" name="note" maxlength="600" style="min-height:70px">${esc(ev?.note || '')}</textarea></div>
    <label class="check"><input type="checkbox" name="remind" ${ev?.remind === false ? '' : 'checked'}> Rappel Discord une heure avant (participants + salon des rendez-vous)</label>
  </div>`;
  return modal({ title: ev ? 'Modifier l’événement' : 'Nouvel événement', confirm: ev ? 'Enregistrer' : 'Ajouter à l’agenda', body,
    onOpen: dlg => $$('input[name=who]', dlg).forEach(r => r.onchange = () => { $('#ev-ppl', dlg).hidden = $('input[name=who]:checked', dlg).value === 'all'; }),
    onSubmit: (data, form) => {
      const participants = data.who === 'all' ? 'all' : $$('[data-p]:checked', form).map(c => +c.dataset.p);
      if (participants !== 'all' && !participants.length) throw new Error('Choisissez au moins un participant.');
      const payload = { title: data.title, kind: data.kind, date: data.date, time: data.time, duration: data.duration, place: data.place, note: data.note, participants, remind: !!data.remind };
      return ev ? api(`/agenda/events/${ev.id}`, { method: 'PUT', body: payload }) : api('/agenda/events', { method: 'POST', body: payload });
    } });
}
