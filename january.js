// Live seat status from the Training Office. Fails closed: if the office is
// unreachable, the session is missing, or paid registration is not open, the
// row shows that registration is unavailable and no purchase link remains.
(async () => {
  const office = 'https://mastercallers-training-office.realmops.workers.dev';
  const calendar = document.querySelector('.winter');
  if (!calendar) return;
  const rows = [...calendar.querySelectorAll('[data-session]')];
  function closed(row, text) {
    const action = row.querySelector('.session-action');
    action.querySelector('.availability').textContent = text;
    for (const link of action.querySelectorAll('a')) {
      link.removeAttribute('href');
      link.setAttribute('aria-disabled', 'true');
      link.classList.add('is-disabled');
      link.textContent = 'Registration unavailable';
    }
  }
  async function refresh() {
    let sessions = null;
    try {
      const response = await fetch(office + '/api/catalog', {cache:'no-store', signal:AbortSignal.timeout(7000)});
      if (response.ok) sessions = (await response.json()).sessions || [];
    } catch {
      sessions = null;
    }
    for (const row of rows) {
      const session = sessions && sessions.find(s => s.id === row.dataset.session);
      if (!sessions) { closed(row, 'Registration temporarily unavailable'); continue; }
      if (!session || !session.paidOpen || !Number.isInteger(session.remaining)) { closed(row, 'Registration not open yet'); continue; }
      const action = row.querySelector('.session-action');
      action.querySelector('.availability').textContent = session.remaining
        ? session.remaining + (session.remaining === 1 ? ' seat left' : ' seats left')
        : 'Class full';
      for (const link of action.querySelectorAll('a')) {
        const target = new URL(link.dataset.enroll || link.getAttribute('href') || '/enroll?session=' + session.id, location.href);
        link.dataset.enroll = target.pathname + target.search;
        if (!session.remaining) { link.removeAttribute('href'); link.setAttribute('aria-disabled', 'true'); link.textContent = 'Class full'; continue; }
        link.href = link.dataset.enroll;
        link.removeAttribute('aria-disabled');
        link.classList.remove('is-disabled');
      }
    }
  }
  // Keep the verified enrollment target before any link is disabled.
  for (const a of calendar.querySelectorAll('.session-action a[href^="/enroll"]')) a.dataset.enroll = a.getAttribute('href');
  await refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
})();
