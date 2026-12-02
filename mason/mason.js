/* Mason — the MasterCallers homepage greeter and Mastervoice demonstration.
   Voice in: Web Speech API recognition (where the browser offers it).
   Voice out: speech synthesis. Brain: answers only from what MasterCallers
   publishes on this site. Anything else routes to a person. */
(function () {
  'use strict';

  var CALENDLY = 'https://calendly.com/mastercallers--speakerrealm/consultation';

  var INTENTS = [
    {
      name: 'greeting',
      test: /\b(hi|hello|hey|who are you|your name|introduce)\b/,
      answer: "I'm Mason. I work on the systems side of MasterCallers, the same work I do inside BusinessRealm, where I advise owners building a business. Here I answer questions about what MasterCallers builds and teaches, and I point you to the right first step. Ask me about websites, Mastervoice, custom applications, or the training side."
    },
    {
      name: 'price',
      test: /(price|pricing|cost|how much|quote|rate|fee)/,
      answer: "There is no rate card, because the work is scoped. What a system costs depends on what it has to do. The honest way in is the diagnostic or a thirty-minute consultation. You get a scoped proposal before you commit to anything. I will not invent a number for you.",
      cta: { label: 'Book a consultation', href: CALENDLY }
    },
    {
      name: 'mastervoice',
      test: /(mastervoice|master voice|\bvoice\b|phone|answering|receptionist|front desk|missed call)/,
      answer: "Mastervoice is our voice system. It answers your calls, qualifies the caller, and hands the call to a person or a record, so nothing falls on the floor. This page is a small demonstration of the idea: you are talking with a voice front door right now. The real system runs on your phones.",
      cta: { label: 'Start with a diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'websites',
      test: /(website|web site|\bsite\b|webpage|landing page)/,
      answer: "We build websites that are tied to the work behind them. The site is the front of a system, not a brochure. If yours is not capturing leads, or no longer reflects the business, the Websites diagnostic reads your situation and writes you a detailed report in about two minutes.",
      cta: { label: 'Take the Websites diagnostic', href: '/diagnostics/websites.html' }
    },
    {
      name: 'custom-applications',
      test: /(custom app|application|software|\bapp\b|tool|spreadsheet|database|records)/,
      answer: "Custom applications take the records, decisions, and handoffs your team already makes and put them in one tool, built around how you actually work. If your operation runs on spreadsheets and group chats, that is usually the conversation.",
      cta: { label: 'Start with a diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'launchathon',
      test: /(launchathon|hackathon)/,
      answer: "Launchathon is our hackathon format. One day. Your team leaves with something working, a real piece of a system and not a demo. It is the fastest way to find out what AI can actually do inside your operation.",
      cta: { label: 'See the training', href: '/train.html' }
    },
    {
      name: 'classes',
      test: /(class|classes|training|teach|course(?!s written)|learn)/,
      answer: "Training is the other half of MasterCallers. Classes are ongoing sessions where your team builds and runs with AI, not a slide deck. There are also Launchathon days and written curriculum. Which one fits depends on whether your team needs a rhythm, a push, or something they can keep teaching from after we leave.",
      cta: { label: 'See the training', href: '/train.html' }
    },
    {
      name: 'curriculum',
      test: /(curriculum|license|licensing)/,
      answer: "Curriculum is a course written for your organization: your work, your examples, your standards. You teach it, or you license it, so the teaching continues after we are gone.",
      cta: { label: 'See the training', href: '/train.html' }
    },
    {
      name: 'diagnostics',
      test: /(diagnostic|diagnose|report|assess|audit)/,
      answer: "There are six diagnostics, one for each thing we do. Each takes about two minutes, asks about your situation as it is, and writes you a detailed report on the spot: what we see, what we would do first, and what MasterCallers can do for exactly that. The Websites diagnostic is live now. The other five are on the way.",
      cta: { label: 'See the diagnostics', href: '/diagnostics/index.html' }
    },
    {
      name: 'platforms',
      test: /(platform|realm|speakerrealm|businessrealm|ministryrealm|sterling|eventrealm|disciplerealm|products)/,
      answer: "MasterCallers runs the Realm platforms: SpeakerRealm for speakers, Sterling Stages for rehearsal, EventRealm for events, MinistryRealm for churches, BusinessRealm for founders, which is where I spend most of my time, and DiscipleRealm for study and gatherings. Each one is a working system. That is the point: we build what we sell."
    },
    {
      name: 'ministry',
      test: /(church|ministry|pastor)/,
      answer: "For churches, the system is MinistryRealm: people, ministry, and stewardship in one place. MasterCallers built it and runs it.",
      cta: { label: 'Visit MinistryRealm', href: 'https://ministryrealm.com' }
    },
    {
      name: 'timeline',
      test: /(how long|timeline|when|deadline|fast)/,
      answer: "Timelines are set in the scope before work starts, and they depend on the size of the system. What I can promise is that you will know the timeline before you commit, not after."
    },
    {
      name: 'process',
      test: /(how does it work|how do we start|get started|first step|next step|process|begin|start)/,
      answer: "It starts with a diagnostic or a short conversation, so we work from your situation and not from a pitch. Then the work is scoped with you, built, and handed off with the training to run it. You leave with a system, and a team that can run it.",
      cta: { label: 'Start with a diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'book',
      test: /(book|schedule|consultation|appointment|talk to (a|someone)|speak to|human|person|call me|meeting)/,
      answer: "Book thirty minutes with us on the calendar, or write to support@mastercallers.ai. If it is about a build, bring the problem as it is. We will take it from there.",
      cta: { label: 'Book a consultation', href: CALENDLY }
    },
    {
      name: 'contact',
      test: /(contact|email|reach|support)/,
      answer: "Write to support@mastercallers.ai, or use the contact page. A person reads it.",
      cta: { label: 'Open the contact page', href: '/contact.html' }
    },
    {
      name: 'build',
      test: /(build|develop|create|make|design)/,
      answer: "We build three things. Websites tied to the work behind them. Mastervoice, the voice system that answers and qualifies your calls. And custom applications that hold your records, decisions, and handoffs in one tool. Tell me which one is closest to your problem, or take the two-minute diagnostic and I will point you.",
      cta: { label: 'Start with a diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'thanks',
      test: /(thank|thanks|great|awesome|cool|nice)/,
      answer: "You are welcome. If you want the next step, the diagnostics take two minutes, or book the consultation and bring the real problem."
    }
  ];

  var FALLBACK = {
    answer: "That one is beyond what I have in front of me, and I would rather say so than guess. Two good moves: take the diagnostic that fits your question, or book thirty minutes and ask a person directly.",
    cta: { label: 'See the diagnostics', href: '/diagnostics/index.html' }
  };

  function answerFor(raw) {
    var q = ' ' + String(raw || '').toLowerCase() + ' ';
    for (var i = 0; i < INTENTS.length; i++) {
      if (INTENTS[i].test.test(q)) return INTENTS[i];
    }
    return FALLBACK;
  }

  /* ---------- DOM ---------- */
  var canvas = document.getElementById('mason-orb');
  var micBtn = document.getElementById('mason-mic');
  var statusEl = document.getElementById('mason-status');
  var logEl = document.getElementById('mason-log');
  var form = document.getElementById('mason-form');
  var input = document.getElementById('mason-input');
  var chipsEl = document.getElementById('mason-chips');
  if (!canvas || !form || !input || !logEl) return;

  var state = 'idle'; // idle | listening | thinking | speaking
  function setState(next, statusText) {
    state = next;
    if (statusEl && typeof statusText === 'string') statusEl.textContent = statusText;
    if (micBtn) micBtn.classList.toggle('is-live', next === 'listening');
  }

  /* ---------- Orb ---------- */
  var ctx = canvas.getContext('2d');
  var W = 320, H = 320, CX = W / 2, CY = H / 2;
  var particles = [];
  var i, p;
  for (i = 0; i < 110; i++) {
    var ang = Math.random() * Math.PI * 2;
    var rad = 26 + Math.pow(Math.random(), 0.7) * 96;
    particles.push({
      a: ang,
      r: rad,
      baseR: rad,
      speed: (Math.random() * 0.5 + 0.15) * (Math.random() < 0.5 ? 1 : -1),
      size: Math.random() * 1.9 + 0.7,
      amber: Math.random() < 0.42,
      wob: Math.random() * Math.PI * 2
    });
  }
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var visible = true;
  var t = 0;

  function drawOrb() {
    t += 0.016;
    ctx.clearRect(0, 0, W, H);

    var speedMul = state === 'thinking' ? 2.6 : state === 'listening' ? 1.5 : 1;
    var breathe = 1 + Math.sin(t * 1.1) * 0.03;
    var amp = state === 'speaking'
      ? 1 + (Math.sin(t * 9.2) * 0.5 + Math.sin(t * 5.7) * 0.5) * 0.09
      : state === 'listening'
        ? 1 + Math.sin(t * 3.4) * 0.045
        : breathe;
    var tighten = state === 'listening' ? 0.88 : 1;

    // outer rings
    ctx.beginPath();
    ctx.arc(CX, CY, 128 * amp, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(226,177,90,0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(CX, CY, 104 * amp, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(246,241,232,0.08)';
    ctx.stroke();

    // core glow
    var glow = ctx.createRadialGradient(CX, CY, 0, CX, CY, 74 * amp);
    glow.addColorStop(0, 'rgba(226,177,90,0.30)');
    glow.addColorStop(0.55, 'rgba(226,177,90,0.10)');
    glow.addColorStop(1, 'rgba(226,177,90,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(CX, CY, 74 * amp, 0, Math.PI * 2);
    ctx.fill();

    for (i = 0; i < particles.length; i++) {
      p = particles[i];
      p.a += 0.0016 * p.speed * speedMul * (120 / Math.max(30, p.baseR));
      var rr = p.baseR * tighten * amp + Math.sin(t * 1.7 + p.wob) * 3.2;
      var x = CX + Math.cos(p.a) * rr;
      var y = CY + Math.sin(p.a) * rr * 0.96;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.amber ? 'rgba(226,177,90,0.85)' : 'rgba(243,238,230,0.62)';
      ctx.fill();
    }

    if (!reduced && visible) requestAnimationFrame(drawOrb);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      var was = visible;
      visible = entries[0].isIntersecting;
      if (visible && !was && !reduced) requestAnimationFrame(drawOrb);
    }).observe(canvas);
  }
  drawOrb();

  /* ---------- Speech out ---------- */
  var synth = window.speechSynthesis || null;
  var voice = null;
  function pickVoice() {
    if (!synth) return;
    var voices = synth.getVoices();
    var prefs = ['Daniel', 'Aaron', 'Google US English', 'Guy', 'Christopher', 'Eric'];
    for (var k = 0; k < prefs.length; k++) {
      for (var j = 0; j < voices.length; j++) {
        if (voices[j].name.indexOf(prefs[k]) !== -1) { voice = voices[j]; return; }
      }
    }
    for (var m = 0; m < voices.length; m++) {
      if (/^en[-_]US/i.test(voices[m].lang)) { voice = voices[m]; return; }
    }
  }
  if (synth) {
    pickVoice();
    if (typeof synth.onvoiceschanged !== 'undefined') synth.onvoiceschanged = pickVoice;
  }

  function speak(text) {
    if (!synth) return;
    try {
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      if (voice) u.voice = voice;
      u.rate = 1.0;
      u.pitch = 0.92;
      u.onstart = function () { setState('speaking', 'Mason is speaking.'); };
      u.onend = function () { if (state === 'speaking') setState('idle', 'Tap the microphone and talk, or type below.'); };
      u.onerror = function () { if (state === 'speaking') setState('idle', 'Tap the microphone and talk, or type below.'); };
      synth.speak(u);
    } catch (e) { /* speech is an enhancement; text carries the answer */ }
  }

  /* ---------- Speech in ---------- */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  var recog = null;
  var greeted = false;

  function startListening() {
    if (!SR) {
      if (input) input.focus();
      return;
    }
    if (synth) synth.cancel();
    try {
      recog = new SR();
      recog.lang = 'en-US';
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      recog.onstart = function () { setState('listening', 'Listening. Ask away.'); };
      recog.onresult = function (ev) {
        var finalText = '';
        var interim = '';
        for (var k = 0; k < ev.results.length; k++) {
          if (ev.results[k].isFinal) finalText += ev.results[k][0].transcript;
          else interim += ev.results[k][0].transcript;
        }
        if (interim && statusEl) statusEl.textContent = 'Listening. ' + interim;
        if (finalText) ask(finalText);
      };
      recog.onerror = function () { if (state === 'listening') setState('idle', 'I did not catch that. Try again, or type below.'); };
      recog.onend = function () { if (state === 'listening') setState('idle', 'Tap the microphone and talk, or type below.'); };
      recog.start();
    } catch (e) {
      setState('idle', 'Voice input is not available here. Type below.');
    }
  }

  function greet() {
    var text = "I'm Mason. Ask me what MasterCallers builds, how the training works, or where to start.";
    addTurn('mason', 'Mason', text, null);
    speak(text);
  }

  /* ---------- Conversation ---------- */
  function addTurn(kind, who, text, cta) {
    var wrap = document.createElement('div');
    wrap.className = 'mason-turn ' + kind;
    var pEl = document.createElement('p');
    var whoEl = document.createElement('span');
    whoEl.className = 'who';
    whoEl.textContent = who;
    pEl.appendChild(whoEl);
    pEl.appendChild(document.createTextNode(text));
    wrap.appendChild(pEl);
    if (cta) {
      var a = document.createElement('a');
      a.className = 'mason-cta';
      a.href = cta.href;
      a.textContent = cta.label;
      if (/^https?:\/\//.test(cta.href)) { a.target = '_blank'; a.rel = 'noreferrer'; }
      wrap.appendChild(a);
    }
    logEl.appendChild(wrap);
    while (logEl.children.length > 6) logEl.removeChild(logEl.firstChild);
  }

  function ask(raw) {
    var q = String(raw || '').trim();
    if (!q) return;
    if (recog) { try { recog.stop(); } catch (e) {} }
    addTurn('you', 'You', q, null);
    setState('thinking', 'Mason is thinking.');
    var intent = answerFor(q);
    window.setTimeout(function () {
      addTurn('mason', 'Mason', intent.answer, intent.cta || null);
      speak(intent.answer);
      if (state === 'thinking') setState('idle', 'Tap the microphone and talk, or type below.');
    }, 420);
  }

  /* ---------- Wiring ---------- */
  if (!SR && micBtn) {
    micBtn.classList.add('is-hidden');
    if (statusEl) statusEl.textContent = 'Mason is here. Type a question below.';
  }
  if (micBtn) {
    micBtn.addEventListener('click', function () {
      if (state === 'listening' && recog) { try { recog.stop(); } catch (e) {} setState('idle', 'Tap the microphone and talk, or type below.'); return; }
      if (!greeted) { greeted = true; greet(); window.setTimeout(startListening, 2600); }
      else startListening();
    });
  }
  canvas.addEventListener('click', function () {
    if (!greeted) { greeted = true; greet(); if (SR) window.setTimeout(startListening, 2600); }
    else if (SR) startListening();
    else if (input) input.focus();
  });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var v = input.value;
    input.value = '';
    greeted = true;
    ask(v);
  });
  if (chipsEl) {
    chipsEl.addEventListener('click', function (ev) {
      var btn = ev.target.closest ? ev.target.closest('button[data-q]') : null;
      if (!btn) return;
      greeted = true;
      ask(btn.getAttribute('data-q'));
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (synth) synth.cancel();
      if (recog) { try { recog.stop(); } catch (e) {} }
      setState('idle', 'Tap the microphone and talk, or type below.');
    }
  });
})();
