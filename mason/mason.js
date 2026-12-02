/* Mason on the MasterCallers homepage — dark hero design.
   Mason is a Mastervoice live demonstration and the front door to the
   diagnostic. He opens with one question ("Where did work get stuck this
   week?"), routes what he hears, and otherwise answers only from what
   MasterCallers publishes on this site. Every spoken line is pre-rendered
   with Cartesia (Daniel) under /mason/audio/; the browser voice is a
   fallback only if an audio file fails to load. */
(function () {
  'use strict';

  var CALENDLY = 'https://calendly.com/mastercallers--speakerrealm/consultation';

  var LINES = {
    greet: "I'm Mason. Tell me where work gets stuck, and we will find the first change worth making.",
    opening: 'Where did work get stuck this week?',
    clarify: "I hear you, and that is exactly the kind of thing we scope before we solve. Let me ask it this way. Is it closest to your website, your phones, the tools your team works in every day, or your team's skills?",
    closing: 'Two ways forward. Run the two-minute diagnostic and get the report, or book thirty minutes and bring the problem as it is. Which one works for you?'
  };

  var INTENTS = [
    {
      name: 'greeting',
      test: /\b(hi|hello|hey)\b/,
      answer: "I'm Mason. I work on the systems side of MasterCallers, the same work I do inside BusinessRealm, where I advise owners building a business. Here I answer questions about what MasterCallers builds and teaches, and I point you to the right first step. Ask me about websites, Mastervoice, custom applications, or the training side."
    },
    {
      name: 'mastervoice',
      test: /(mastervoice|voice|phone|call|answering|receptionist)/,
      answer: "Mastervoice is our voice system. It answers your calls, qualifies the caller, and hands the call to a person or a record, so nothing falls on the floor. This page is a small demonstration of the idea: you are talking with a voice front door right now. The real system runs on your phones.",
      cta: { label: 'Take the Mastervoice diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'websites',
      test: /(website|web site|site|webpage|landing page)/,
      answer: "We build websites that are tied to the work behind them. The site is the front of a system, not a brochure. If yours is not capturing leads, or no longer reflects the business, the Websites diagnostic reads your situation and writes you a detailed report in about two minutes.",
      cta: { label: 'Take the Websites diagnostic', href: '/diagnostics/websites.html' }
    },
    {
      name: 'custom-applications',
      test: /(app|application|software|tool|platform|dashboard|portal)/,
      answer: "Custom applications take the records, decisions, and handoffs your team already makes and put them in one tool, built around how you actually work. If your operation runs on spreadsheets and group chats, that is usually the conversation.",
      cta: { label: 'Take the Custom applications diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'launchathon',
      test: /(launchathon|hackathon)/,
      answer: "Launchathon is our hackathon format. One day. Your team leaves with something working, a real piece of a system and not a demo. It is the fastest way to find out what AI can actually do inside your operation.",
      cta: { label: 'Take the Hackathons diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'classes',
      test: /(class|classes|course|courses|teach|teaching|learn|training session)/,
      answer: "Training is the other half of MasterCallers. Classes are ongoing sessions where your team builds and runs with AI, not a slide deck. There are also Launchathon days and written curriculum. Which one fits depends on whether your team needs a rhythm, a push, or something they can keep teaching from after we leave.",
      cta: { label: 'Take the Classes diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'curriculum',
      test: /(curriculum|licens|lesson|program)/,
      answer: "Curriculum is a course written for your organization: your work, your examples, your standards. You teach it, or you license it, so the teaching continues after we are gone.",
      cta: { label: 'Take the Curriculum diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'diagnostics',
      test: /(diagnostic|assessment|audit|quiz|questionnaire)/,
      answer: "There are six diagnostics, one for each thing we do. Each takes about two minutes, asks about your situation as it is, and writes you a detailed report on the spot: what we see, what we would do first, and what MasterCallers can do for exactly that. The Websites diagnostic is live now. The other five are on the way.",
      cta: { label: 'See the diagnostics', href: '/diagnostics/index.html' }
    },
    {
      name: 'price',
      test: /(price|pricing|cost|how much|expensive|quote|budget)/,
      answer: "There is no rate card, because the work is scoped. What a system costs depends on what it has to do. The honest way in is the diagnostic or a thirty-minute consultation. You get a scoped proposal before you commit to anything. I will not invent a number for you.",
      cta: { label: 'Start with a diagnostic', href: '/diagnostics/index.html' }
    },
    {
      name: 'platforms',
      test: /(speakerrealm|sterling|eventrealm|ministryrealm|businessrealm|disciplerealm|portfolio|platforms|proof|clients|work)/,
      answer: "MasterCallers runs the Realm platforms: SpeakerRealm for speakers, Sterling Stages for rehearsal, EventRealm for events, MinistryRealm for churches, BusinessRealm for founders, which is where I spend most of my time, and DiscipleRealm for study and gatherings. Each one is a working system. That is the point: we build what we sell."
    },
    {
      name: 'ministry',
      test: /(church|ministry|pastor|congregation)/,
      answer: "For churches, the system is MinistryRealm: people, ministry, and stewardship in one place. MasterCallers built it and runs it.",
      cta: { label: 'Visit MinistryRealm', href: 'https://ministryrealm.com' }
    },
    {
      name: 'timeline',
      test: /(how long|timeline|when|deadline|fast|quick)/,
      answer: "Timelines are set in the scope before work starts, and they depend on the size of the system. What I can promise is that you will know the timeline before you commit, not after.",
      cta: { label: 'Book a consultation', href: CALENDLY }
    },
    {
      name: 'process',
      test: /(process|how does it work|how do you work|method|approach|steps)/,
      answer: "It starts with a diagnostic or a short conversation, so we work from your situation and not from a pitch. Then the work is scoped with you, built, and handed off with the training to run it. You leave with a system, and a team that can run it."
    },
    {
      name: 'book',
      test: /(book|schedule|appointment|meeting|talk to (a )?(person|human|someone)|consultation|call me)/,
      answer: "Book thirty minutes with us on the calendar, or write to support@mastercallers.ai. If it is about a build, bring the problem as it is. We will take it from there.",
      cta: { label: 'Book a consultation', href: CALENDLY }
    },
    {
      name: 'contact',
      test: /(contact|email|reach|address|phone number)/,
      answer: "Write to support@mastercallers.ai, or use the contact page. A person reads it.",
      cta: { label: 'Book a consultation', href: CALENDLY }
    },
    {
      name: 'build',
      test: /(build|develop|create|make|design)/,
      answer: "We build three things. Websites tied to the work behind them. Mastervoice, the voice system that answers and qualifies your calls. And custom applications that hold your records, decisions, and handoffs in one tool. Tell me which one is closest to your problem, or take the two-minute diagnostic and I will point you."
    },
    {
      name: 'thanks',
      test: /(thank|thanks|great|awesome|cool)/,
      answer: "You are welcome. If you want the next step, the diagnostics take two minutes, or book the consultation and bring the real problem."
    }
  ];

  var FALLBACK = {
    name: 'fallback',
    answer: "That one is beyond what I have in front of me, and I would rather say so than guess. Two good moves: take the diagnostic that fits your question, or book thirty minutes and ask a person directly.",
    cta: { label: 'Book a consultation', href: CALENDLY }
  };

  /* Diagnostic routing: what a visitor says about stuck work maps to an
     area; Mason answers with that area and offers the two ways forward. */
  var AREAS = [
    { intent: 'websites', label: 'Websites diagnostic', href: '/diagnostics/websites.html',
      test: /(website|web site|\bsite\b|webpage|online|google|search|traffic|landing|leads?\s+(online|from)|presence)/ },
    { intent: 'mastervoice', label: 'Mastervoice diagnostic', href: '/diagnostics/index.html',
      test: /(phone|call|calls|answering|voicemail|receptionist|front desk|missed|after hours)/ },
    { intent: 'custom-applications', label: 'Custom applications diagnostic', href: '/diagnostics/index.html',
      test: /(app|software|tool|spreadsheet|excel|records?|process|manual|paperwork|crm|data|handoff|tracking|quotes?|follow.?up|invoice)/ },
    { intent: 'classes', label: 'Classes diagnostic', href: '/diagnostics/index.html',
      test: /(team|training|teach|staff|employees|skills?|class|course|learn|onboard)/ }
  ];

  var panel = document.querySelector('.mason-panel');
  var log = document.getElementById('mason-log');
  var choicesEl = document.getElementById('mason-choices');
  var chipsEl = document.getElementById('mason-chips');
  var form = document.getElementById('mason-form');
  var input = document.getElementById('mason-input');
  var startBtn = document.getElementById('mason-start');
  var typeBtn = document.getElementById('mason-type');
  var idMic = document.getElementById('mason-id-mic');
  var statusText = document.getElementById('mason-status-text');
  var canvas = document.getElementById('mason-orb');
  if (!panel || !log || !form || !input || !canvas) return;

  var stage = 'new'; // new | awaiting-stuck | awaiting-clarify | open
  var started = false;

  function setStatus(text) {
    if (statusText) statusText.textContent = text;
  }

  function setState(state) {
    panel.classList.toggle('is-listening', state === 'listening');
    panel.classList.toggle('is-speaking', state === 'speaking');
    orbState.mode = state;
  }

  function addTurn(who, text, cta) {
    var turn = document.createElement('div');
    turn.className = 'mason-turn ' + (who === 'You' ? 'you' : 'mason');
    var label = document.createElement('span');
    label.className = 'who';
    label.textContent = who;
    var p = document.createElement('p');
    p.textContent = text;
    turn.appendChild(label);
    turn.appendChild(p);
    if (cta) {
      var a = document.createElement('a');
      a.className = 'mason-cta';
      a.href = cta.href;
      a.textContent = cta.label;
      if (/^https?:/.test(cta.href)) { a.target = '_blank'; a.rel = 'noopener'; }
      turn.appendChild(a);
    }
    log.appendChild(turn);
  }

  function showChoices(items) {
    choicesEl.innerHTML = '';
    items.forEach(function (item, i) {
      var a = document.createElement('a');
      a.className = 'mason-choice' + (i > 0 ? ' secondary' : '');
      a.href = item.href;
      a.textContent = item.label;
      if (/^https?:/.test(item.href)) { a.target = '_blank'; a.rel = 'noopener'; }
      choicesEl.appendChild(a);
    });
  }

  function clearChoices() { choicesEl.innerHTML = ''; }

  /* ---------- Voice out: Cartesia audio first, browser voice as backup ---------- */

  var player = new Audio();
  player.preload = 'auto';
  var afterAudio = null;

  function speakLine(key, text) {
    stopListening();
    setState('speaking');
    setStatus('Mason is speaking');
    var done = function () {
      setState('idle');
      setStatus(started ? 'Ready' : 'Ready to start');
      var next = afterAudio; afterAudio = null;
      if (next) next();
    };
    if (key) {
      var fellBack = false;
      var fallbackOnce = function () {
        if (fellBack) return;
        fellBack = true;
        synthSpeak(text, done);
      };
      player.onended = done;
      player.onerror = fallbackOnce;
      player.src = 'https://mastercallers-diagnostics.realmops.workers.dev/audio/' + key + '.mp3';
      var promise = player.play();
      if (promise && promise.catch) promise.catch(fallbackOnce);
    } else {
      synthSpeak(text, done);
    }
  }

  var chosenVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    var voices = window.speechSynthesis.getVoices();
    var prefs = ['Daniel', 'Aaron', 'Google US English', 'Guy', 'Christopher', 'Eric'];
    for (var i = 0; i < prefs.length; i++) {
      for (var j = 0; j < voices.length; j++) {
        if (voices[j].name.indexOf(prefs[i]) !== -1) return voices[j];
      }
    }
    return null;
  }
  if ('speechSynthesis' in window) {
    chosenVoice = pickVoice();
    window.speechSynthesis.onvoiceschanged = function () { chosenVoice = pickVoice(); };
  }

  function synthSpeak(text, done) {
    if (!('speechSynthesis' in window)) { done(); return; }
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    if (chosenVoice) u.voice = chosenVoice;
    u.rate = 1.0;
    u.pitch = 0.92;
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  }

  function stopSpeaking() {
    try { player.pause(); } catch (e) {}
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    afterAudio = null;
    setState('idle');
  }

  /* ---------- Voice in (Chrome/Edge) ---------- */

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognition = null;
  var listening = false;

  function startListening() {
    if (!SR) {
      setStatus('Voice input is not available in this browser. Type below.');
      form.hidden = false;
      input.focus();
      return;
    }
    if (listening) return;
    recognition = new SR();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.onresult = function (event) {
      var finalText = '';
      var interim = '';
      for (var i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) finalText += event.results[i][0].transcript;
        else interim += event.results[i][0].transcript;
      }
      if (interim) setStatus('Listening: ' + interim);
      if (finalText) {
        stopListening();
        handleUserText(finalText.trim());
      }
    };
    recognition.onerror = function () {
      stopListening();
      setStatus('I did not catch that. Tap the mic and try again, or type below.');
    };
    recognition.onend = function () {
      listening = false;
      panel.classList.remove('is-listening');
      if (orbState.mode === 'listening') setState('idle');
    };
    try {
      recognition.start();
      listening = true;
      setState('listening');
      setStatus('Listening. Tell me where work gets stuck.');
    } catch (e) { /* already running */ }
  }

  function stopListening() {
    if (recognition && listening) {
      try { recognition.stop(); } catch (e) {}
    }
    listening = false;
    panel.classList.remove('is-listening');
  }

  /* ---------- The diagnostic flow ---------- */

  function beginDiagnostic(withVoice) {
    stopSpeaking();
    started = true;
    stage = 'awaiting-stuck';
    chipsEl.classList.add('is-hidden');
    clearChoices();
    if (!withVoice) { form.hidden = false; }
    addTurn('Mason', LINES.greet);
    addTurn('Mason', LINES.opening);
    afterAudio = function () {
      speakLine('opening', LINES.opening);
      if (withVoice) {
        afterAudio = function () { startListening(); };
      } else {
        input.focus();
      }
    };
    speakLine('greet', LINES.greet);
  }

  function matchArea(text) {
    var t = ' ' + text.toLowerCase() + ' ';
    for (var i = 0; i < AREAS.length; i++) {
      if (AREAS[i].test.test(t)) return AREAS[i];
    }
    return null;
  }

  function intentByName(name) {
    for (var i = 0; i < INTENTS.length; i++) {
      if (INTENTS[i].name === name) return INTENTS[i];
    }
    return FALLBACK;
  }

  function answerIntent(intent) {
    addTurn('Mason', intent.answer, intent.cta);
    speakLine(intent.name, intent.answer);
  }

  function offerClosing(area) {
    addTurn('Mason', LINES.closing);
    showChoices([
      { label: 'Take the ' + area.label, href: area.href },
      { label: 'Book a consultation', href: CALENDLY }
    ]);
  }

  function handleUserText(text) {
    if (!text) return;
    addTurn('You', text);
    clearChoices();

    if (stage === 'awaiting-stuck' || stage === 'awaiting-clarify') {
      var area = matchArea(text);
      if (area) {
        stage = 'open';
        var intent = intentByName(area.intent);
        afterAudio = function () {
          speakLine('closing', LINES.closing);
        };
        addTurn('Mason', intent.answer);
        speakLine(intent.name, intent.answer);
        offerClosing(area);
        return;
      }
      if (stage === 'awaiting-stuck') {
        stage = 'awaiting-clarify';
        addTurn('Mason', LINES.clarify);
        afterAudio = function () { if (SR) startListening(); };
        speakLine('clarify', LINES.clarify);
        return;
      }
      stage = 'open';
      answerIntent(FALLBACK);
      showChoices([
        { label: 'See the diagnostics', href: '/diagnostics/index.html' },
        { label: 'Book a consultation', href: CALENDLY }
      ]);
      return;
    }

    var t = ' ' + text.toLowerCase() + ' ';
    var matched = FALLBACK;
    if (/(price|pricing|cost|how much)/.test(t)) {
      matched = intentByName('price');
    } else {
      for (var i = 0; i < INTENTS.length; i++) {
        if (INTENTS[i].test.test(t)) { matched = INTENTS[i]; break; }
      }
    }
    answerIntent(matched);
  }

  /* ---------- Wiring ---------- */

  startBtn.addEventListener('click', function () { beginDiagnostic(true); });
  typeBtn.addEventListener('click', function () { beginDiagnostic(false); });
  idMic.addEventListener('click', function () {
    if (!started) { beginDiagnostic(true); return; }
    if (listening) { stopListening(); setStatus('Ready'); }
    else { stopSpeaking(); startListening(); }
  });
  canvas.addEventListener('click', function () {
    if (!started) beginDiagnostic(true);
  });

  chipsEl.addEventListener('click', function (event) {
    var btn = event.target.closest('button[data-q]');
    if (!btn) return;
    started = true;
    stage = 'open';
    chipsEl.classList.add('is-hidden');
    handleUserText(btn.getAttribute('data-q'));
  });

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    started = true;
    if (stage === 'new') stage = 'awaiting-stuck';
    handleUserText(text);
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { stopSpeaking(); stopListening(); setStatus('Ready'); }
  });

  /* ---------- The orb: a turning sphere of gold particles with light waves ---------- */

  var orbState = { mode: 'idle', visible: true };
  var ctx = canvas.getContext('2d');
  var W = canvas.width, H = canvas.height;
  var CX = W / 2, CY = H / 2, R = 118;
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var POINTS = [];
  (function buildSphere() {
    var n = 340, golden = Math.PI * (3 - Math.sqrt(5));
    for (var i = 0; i < n; i++) {
      var y = 1 - (i / (n - 1)) * 2;
      var rad = Math.sqrt(Math.max(0, 1 - y * y));
      var theta = golden * i;
      POINTS.push({ x: Math.cos(theta) * rad, y: y, z: Math.sin(theta) * rad, s: 0.6 + Math.random() * 0.9 });
    }
  })();

  function drawOrb(t) {
    ctx.clearRect(0, 0, W, H);
    var speed = orbState.mode === 'thinking' ? 0.0035 : 0.0016;
    var rot = t * speed;
    var tilt = 0.42 + Math.sin(t * 0.0004) * 0.06;
    var pulse = orbState.mode === 'speaking'
      ? 1 + (Math.sin(t * 0.011) * 0.5 + Math.sin(t * 0.023) * 0.5) * 0.045
      : 1 + Math.sin(t * 0.0016) * 0.015;
    var radius = R * pulse * (orbState.mode === 'listening' ? 0.95 : 1);

    // soft glow
    var glow = ctx.createRadialGradient(CX, CY, radius * 0.2, CX, CY, radius * 1.5);
    glow.addColorStop(0, 'rgba(226,177,90,0.16)');
    glow.addColorStop(1, 'rgba(226,177,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // flowing light waves through the sphere
    for (var wv = 0; wv < 2; wv++) {
      ctx.beginPath();
      var baseY = CY + (wv === 0 ? -14 : 22);
      var amp = (orbState.mode === 'speaking' ? 17 : 11) + wv * 3;
      for (var x = CX - radius - 34; x <= CX + radius + 34; x += 6) {
        var dx = (x - CX) / (radius + 34);
        var fade = Math.max(0, 1 - dx * dx);
        var y = baseY + Math.sin(x * 0.028 + t * 0.0022 + wv * 2.1) * amp * fade;
        if (x === CX - radius - 34) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(226,177,90,' + (wv === 0 ? 0.4 : 0.26) + ')';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

    // sphere particles
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    var cosR = Math.cos(rot), sinR = Math.sin(rot);
    var f = 340;
    for (var i = 0; i < POINTS.length; i++) {
      var p = POINTS[i];
      var x1 = p.x * cosR - p.z * sinR;
      var z1 = p.x * sinR + p.z * cosR;
      var y2 = p.y * cosT - z1 * sinT;
      var z2 = p.y * sinT + z1 * cosT;
      var scale = f / (f + z2 * radius);
      var px = CX + x1 * radius * scale;
      var py = CY + y2 * radius * scale;
      var depth = (z2 + 1) / 2; // 0 back, 1 front
      var alpha = 0.14 + depth * 0.66;
      var size = p.s * (0.7 + depth * 0.9);
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fillStyle = depth > 0.72
        ? 'rgba(246,241,232,' + alpha + ')'
        : 'rgba(226,177,90,' + alpha + ')';
      ctx.fill();
    }
  }

  var rafId = null;
  function loop(t) {
    if (orbState.visible) drawOrb(t || 0);
    rafId = requestAnimationFrame(loop);
  }
  if (reduced) {
    drawOrb(1200);
  } else {
    rafId = requestAnimationFrame(loop);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        orbState.visible = entries[0].isIntersecting;
      }).observe(canvas);
    }
  }
})();
