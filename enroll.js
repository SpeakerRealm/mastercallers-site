// MasterCallers enrollment: reads the Training Office seat ledger, posts a
// plain form to the office, which holds a seat and redirects to Stripe
// Checkout. Payment is confirmed only by the office's verified webhook.
(async () => {
  const office = 'https://mastercallers-training-office.realmops.workers.dev';
  const title = document.getElementById('enroll-title');
  const body = document.getElementById('enroll-body');
  const q = new URLSearchParams(location.search);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (n) => '$' + Number(n).toLocaleString('en-US');
  const when = (iso) => new Date(iso).toLocaleString('en-US', {timeZone:'America/Los_Angeles', weekday:'short', month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) + ' PT';
  const show = (h, html) => { title.textContent = h; body.innerHTML = html; };
  const get = async (path) => {
    const r = await fetch(office + path, {cache:'no-store', signal:AbortSignal.timeout(8000)});
    if (!r.ok) throw new Error('unavailable');
    return r.json();
  };

  if (q.get('cs')) {
    // Returned from Stripe. Poll the office until the webhook has confirmed.
    for (let i = 0; i < 20; i++) {
      let s;
      try { s = await get('/api/checkout/status?cs=' + encodeURIComponent(q.get('cs'))); } catch { s = {status:'unknown'}; }
      if (s.status === 'confirmed') return show('You are enrolled', `<p><strong>${esc(s.title)}</strong></p><p>${s.meetings.map(when).join('<br>')}</p><p>${esc(s.location)}</p><p>Payment received: ${money(s.amount)} for ${s.attendees} attendee${s.attendees === 1 ? '' : 's'}${s.format ? ` (${s.format === 'online' ? 'online' : s.inPersonAttendees && s.inPersonAttendees < s.attendees ? `${s.inPersonAttendees} in person, ${s.attendees - s.inPersonAttendees} online` : s.format})` : ''}. ${esc(s.classroom)}</p>`);
      if (s.status === 'review') return show('Payment received, seat under review', '<p>Your payment arrived after the last seat was taken or did not match the listed price. We will contact you to transfer or refund it. You have not been charged twice.</p>');
      if (s.status === 'released' || s.status === 'refunded') return show('Checkout not completed', '<p>No seat was confirmed for this checkout. <a href="/train#vacaville">Return to the schedule</a>.</p>');
      show('Confirming your payment', '<p>Stripe has returned you here. We confirm your seat only after Stripe verifies the payment with us. This usually takes a few seconds.</p>');
      await new Promise((r) => setTimeout(r, 3000));
    }
    return show('Still confirming', '<p>Your payment has not been confirmed yet. You will receive a confirmation in the Training Office once it is. Do not pay again.</p>');
  }

  if (q.get('checkout') === 'cancelled' && q.get('hold')) {
    try { await fetch(office + '/api/checkout/cancel', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({hold:q.get('hold')})}); } catch {}
  }

  let session;
  try { session = (await get('/api/catalog')).sessions.find((s) => s.id === q.get('session')); } catch {
    return show('Registration temporarily unavailable', '<p>We could not reach the enrollment office. No payment was taken. Try again shortly or <a href="/contact">contact us</a>.</p>');
  }
  if (!session || !session.paidOpen) return show('Registration not open', '<p>This class is not open for paid registration right now. <a href="/train#vacaville">See the schedule</a>.</p>');
  if (!session.remaining) return show(session.title + ' is full', '<p>All seats are taken. <a href="/contact">Ask about the next class</a>.</p>');

  const option = session.options.find((o) => o.id === q.get('option')) || session.options[0];
  const notice = q.get('checkout') === 'cancelled' ? '<p class="notice">Checkout cancelled. Your held seat was released and nothing was charged.</p>' : q.get('error') ? `<p class="notice" role="alert">${esc(q.get('error'))}</p>` : '';
  const addOnCap = session.addOn?.max ?? null; // null = no limit on add-ons (Terrence, Jan 1 2027)
  const addOn = session.addOn ? `<label>Additional teammates (${money(session.addOn.amount)} each)<input type="number" name="addOn" min="0"${addOnCap == null ? '' : ` max="${addOnCap}"`} value="${addOnCap == null ? (Number(q.get('addOn')) || 0) : Math.min(Number(q.get('addOn')) || 0, addOnCap)}"></label>` : '';
  const options = session.options.length > 1 ? `<fieldset><legend>Registration option</legend>${session.options.map((o) => `<label><input type="radio" name="option" value="${esc(o.id)}" ${o.id === option.id ? 'checked' : ''}> ${esc(o.label)}, ${money(o.amount)}</label>`).join('')}</fieldset>` : `<input type="hidden" name="option" value="${esc(option.id)}">`;
  const formats = session.formats && session.formats.length ? session.formats : ['in-person'];
  const formatField = formats.length > 1 ? `<fieldset><legend>How will you attend?</legend>${formats.map((f) => `<label><input type="radio" name="format" value="${f}" ${f === 'in-person' ? 'checked' : ''}> ${f === 'in-person' ? 'In person' : 'Online (live)'}</label>`).join('')}${session.inPersonRemaining != null ? `<p>${session.inPersonRemaining} in-person seat${session.inPersonRemaining === 1 ? '' : 's'} remaining. Online seats are not capped; if in-person seats fill, additional teammates attend online.</p>` : ''}</fieldset>` : `<input type="hidden" name="format" value="${formats[0]}">`;
  show(session.title, `${notice}
    <p>${session.meetings.map(when).join('<br>')}</p>
    <p>${esc(session.location)} · ${esc(session.format === 'online' ? 'Live online' : 'In person')}</p>
    <p><strong>${money(option.amount)}</strong> ${esc(option.label.toLowerCase())} · ${session.remaining} ${esc(session.unit)}${session.remaining === 1 ? '' : 's'} remaining</p>
    <form method="POST" action="${office}/api/checkout/start" class="enroll-form">
      <input type="hidden" name="session" value="${esc(session.id)}">
      <input type="hidden" name="returnOrigin" value="${location.origin}">
      <input type="hidden" name="returnPath" value="/enroll">
      <input type="hidden" name="source" value="mastercallers">
      ${options}
      ${formatField}
      <label>Full name<input name="name" required maxlength="120" autocomplete="name"></label>
      <label>Email<input type="email" name="email" required maxlength="200" autocomplete="email"></label>
      ${session.unit === 'business' ? '<label>Business name<input name="organization" maxlength="160" autocomplete="organization"></label>' : ''}
      ${addOn}
      <p>Your seat is held for 30 minutes while you pay on Stripe's secure checkout. It is confirmed only after Stripe verifies payment.</p>
      <button class="btn" type="submit">Continue to secure payment</button>
    </form>`);
})();
