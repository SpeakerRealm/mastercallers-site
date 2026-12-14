// An unavailable office leaves the published inquiry links intact.
(async () => {
  const office = 'https://mastercallers-training-office.realmops.workers.dev';
  const calendar = document.querySelector('.winter');
  if (!calendar) return;
  const member = calendar.id === 'january';
  const rows = [...calendar.querySelectorAll('[data-session]')];
  const original = rows.map(row => row.querySelector('.session-action').innerHTML);
  async function refresh() {
    let sessions = [];
    try {
      const response = await fetch(office + '/api/catalog', {cache:'no-store', signal:AbortSignal.timeout(7000)});
      if (response.ok) sessions = (await response.json()).sessions || [];
    } catch {
      // A schedule never implies an available seat.
    }
    rows.forEach((row, i) => {
      const action = row.querySelector('.session-action');
      const session = sessions.find(s => s.id === row.dataset.session);
      if (!session || !(member ? session.memberOpen : session.paidOpen) || !Number.isInteger(session.remaining)) {
        if (action.dataset.active) {
          action.innerHTML = original[i];
          delete action.dataset.active;
        }
        return;
      }
      action.dataset.active = 'yes';
      const link = action.querySelector('a');
      action.querySelector('.availability').textContent = session.remaining ? session.remaining + (session.remaining === 1 ? ' seat left' : ' seats left') : 'Class full';
      if (!member) action.querySelector('b').textContent = '$' + session.fee + ' per person';
      link.href = member ? 'https://members.iconicchurch.org/connect/events?class=' + session.id :
        office + '/login?return_to=' + encodeURIComponent('/#Find%20a%20class/' + session.course);
      link.textContent = !session.remaining ? 'Join waitlist' : member ? 'Reserve in Iconic One' : 'Enroll with MasterCallers';
      link.setAttribute('aria-label', link.textContent + ' — ' + row.querySelector('h3').textContent);
    });
  }
  await refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
})();
