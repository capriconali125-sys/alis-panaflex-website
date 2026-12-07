/* ============================================================
   ALI'S PANAFLEX — site.js
   Rounded navbar, mobile drawer, 20% OFF popup, scroll reveals,
   counters, portfolio filter + lightbox, EmailJS contact & quote,
   Supabase form log. Loaded once per page. No jQuery.
   ============================================================ */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  /* ---------- global email send rate limit (client-side) ---------- */
  var EMAIL_LOG_KEY = 'apEmailSends';
  var EMAIL_COOLDOWN_MS = 60000;
  var EMAIL_DAILY_MAX = 6;

  function emailSendCheck() {
    var now = Date.now();
    var log = [];
    try { log = JSON.parse(localStorage.getItem(EMAIL_LOG_KEY) || '[]'); } catch (err) {}
    if (!Array.isArray(log)) log = [];
    log = log.filter(function (t) { return typeof t === 'number' && now - t < 86400000; });
    var last = log.length ? Math.max.apply(null, log) : 0;
    var wait = last ? Math.ceil((EMAIL_COOLDOWN_MS - (now - last)) / 1000) : 0;
    if (wait > 0) return { ok: false, wait: wait, reason: 'cooldown' };
    if (log.length >= EMAIL_DAILY_MAX) return { ok: false, wait: 0, reason: 'daily' };
    return { ok: true, log: log };
  }
  function emailSendMark(res) {
    if (!res || !res.log) return;
    res.log.push(Date.now());
    try { localStorage.setItem(EMAIL_LOG_KEY, JSON.stringify(res.log)); } catch (err) {}
  }
  function emailLimitMessage(res) {
    if (!res) return '';
    if (res.reason === 'daily') return 'Too many emails sent from this device today. Please call 0315-3281391 or WhatsApp us.';
    return 'Please wait ' + res.wait + 's before sending another message.';
  }

  /* ---------- Supabase form log ---------- */
  var SUPABASE_URL = 'https://vobbexpahxbheysbnxsq.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_TdCwOJ1iD-AfZi5BUE_npQ_WvwyHCGZ';

  /* Fire-and-forget: never blocks or breaks the email flow. */
  function saveSubmission(data) {
    if (typeof window.fetch !== 'function') return;
    try {
      window.fetch(SUPABASE_URL + '/rest/v1/form_submissions', {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: 'Bearer ' + SUPABASE_KEY,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(data),
        keepalive: true
      }).catch(function () {});
    } catch (err) {}
  }

  /* One voucher per email: the database returns the existing code if already claimed. */
  function claimVoucher(email) {
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('fetch-unavailable'));
    return window.fetch(SUPABASE_URL + '/rest/v1/rpc/claim_voucher', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_email: email })
    }).then(function (res) {
      if (!res.ok) throw new Error('claim-' + res.status);
      return res.json();
    }).then(function (rows) {
      var row = rows && rows[0];
      if (!row || !row.voucher_code) throw new Error('claim-empty');
      return { code: row.voucher_code, reused: !!row.already_claimed };
    });
  }
  /* Check a voucher code against the database (returns true/false). */
  function verifyVoucher(code) {
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('fetch-unavailable'));
    return window.fetch(SUPABASE_URL + '/rest/v1/rpc/verify_voucher', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ p_code: code })
    }).then(function (res) {
      if (!res.ok) throw new Error('verify-' + res.status);
      return res.json();
    }).then(function (found) { return found === true; });
  }
  function postMail(data) {
    if (typeof window.fetch !== 'function') return Promise.reject(new Error('fetch-unavailable'));
    return window.fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (res) {
      if (!res.ok) throw new Error('mail-api-' + res.status);
      return res;
    });
  }
  function deliverMail(apiData, templateId, templateData) {
    return postMail(apiData).catch(function (err) {
      if (templateId && window.emailjs && typeof window.emailjs.send === 'function') {
        return window.emailjs.send('service_alipanaflex', templateId, templateData);
      }
      throw err;
    });
  }

  /* ---------- branded page loader ---------- */
  function initLoader() {
    var el = document.getElementById('siteLoader');
    var root = document.documentElement;
    if (!el) { root.classList.remove('is-loading'); return; }
    if (root.classList.contains('no-loader')) {
      if (el.parentNode) el.parentNode.removeChild(el);
      return;
    }
    var done = false;
    function finish() {
      if (done) return;
      done = true;
      el.classList.add('is-done');
      /* Keep the scroll lock until the slide has fully finished, so the site
         underneath never flashes or jumps while the panel is leaving. */
      setTimeout(function () {
        root.classList.remove('is-loading');
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 1000);
    }
    /* Wordmark rises in on white, flips to white-on-red, then slides away. */
    if (reduceMotion) {
      el.classList.add('is-red');
      setTimeout(finish, 800);
    } else {
      setTimeout(function () { el.classList.add('is-red'); }, 1100);
      setTimeout(finish, 1800);
    }
    /* Safety net if a timer is delayed by a background tab. */
    setTimeout(finish, 3200);
  }

  /* ---------- navbar + drawer ---------- */
  function initNav() {
    var header = $('.site-head');
    var burger = $('.burger');
    var drawer = $('#mobileDrawer');
    var closeBtn = drawer && $('.drawer__close', drawer);
    var open = false;

    function setDrawer(state) {
      if (!drawer || !burger) return;
      open = state;
      drawer.classList.toggle('active', state);
      drawer.setAttribute('aria-hidden', String(!state));
      burger.setAttribute('aria-expanded', String(state));
      burger.setAttribute('aria-label', state ? 'Close menu' : 'Open menu');
      document.body.classList.toggle('is-locked', state);
      if (state) {
        var first = drawer.querySelector('a, button');
        if (first) setTimeout(function () { first.focus(); }, 140);
      } else if (document.activeElement && drawer.contains(document.activeElement)) {
        burger.focus();
      }
    }

    if (burger && drawer) {
      burger.addEventListener('click', function () { setDrawer(!open); });
      if (closeBtn) closeBtn.addEventListener('click', function () { setDrawer(false); });
      $$('a', drawer).forEach(function (a) { a.addEventListener('click', function () { setDrawer(false); }); });
    }

    if (header) {
      var onScroll = function () {
        header.classList.toggle('is-scrolled', window.scrollY > 100);
      };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && open) setDrawer(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1040 && open) setDrawer(false);
    });
  }

  /* ---------- 20% OFF popup ---------- */
  function initDiscountPopup() {
    var popup = $('#discountPopup');
    if (!popup) return;
    var triggers = $$('[data-discount-open]');
    var closeBtn = $('.discount-popup__close', popup);
    var doneBtns = $$('[data-discount-close]', popup);
    var emailForm = $('#discountForm', popup);
    var emailInput = $('#discountEmail', popup);
    var emailNote = $('#discountNote', popup);
    var codeForm = $('#discountCodeForm', popup);
    var codeInput = $('#discountCode', popup);
    var codeNote = $('#discountCodeNote', popup);
    var sentTo = $('#discountSentTo', popup);
    var resendBtn = $('#discountResend', popup);
    var changeBtn = $('#discountChangeEmail', popup);
    var winCode = $('#discountWinCode', popup);
    var winLabel = $('#discountWinLabel', popup);
    var waBtn = $('#discountWa', popup);
    var lastFocus = null;
    var shown = false;
    var state = { email: '', code: '' };
    var STORE_EMAIL = 'apDiscountEmail';
    var STORE_CODE = 'apDiscountCode';
    var TEMPLATE = 'template_discount_code';

    function readStore() {
      try {
        state.email = localStorage.getItem(STORE_EMAIL) || '';
        state.code = localStorage.getItem(STORE_CODE) || '';
      } catch (err) {}
    }
    function saveStore() {
      try {
        localStorage.setItem(STORE_EMAIL, state.email);
        localStorage.setItem(STORE_CODE, state.code);
      } catch (err) {}
    }

    function step(name) {
      $$('.discount-step', popup).forEach(function (el) {
        el.hidden = el.getAttribute('data-step') !== name;
      });
    }

    /* Fallback code if the claim service is unreachable. */
    function makeCode(email) {
      var s = String(email || '').toLowerCase();
      var h = 2166136261;
      for (var i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      var alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      var out = '';
      for (var j = 0; j < 4; j++) {
        out += alphabet.charAt(h % alphabet.length);
        h = Math.floor(h / alphabet.length);
      }
      return 'AP20-' + out;
    }

    function sendVoucher(email, code) {
      return deliverMail({
        kind: 'voucher',
        email: email,
        code: code
      }, TEMPLATE, {
        to_email: email,
        email: email,
        to_name: email.split('@')[0],
        voucher_code: code,
        code: code,
        subject: 'Your 20% voucher from Ali\'s Panaflex',
        reply_to: 'capriconali125@gmail.com'
      });
    }

    function goToCode(email, code, sent) {
      state.email = email;
      state.code = code;
      saveStore();
      if (sentTo) sentTo.textContent = email;
      if (codeInput) codeInput.value = '';
      if (codeNote) codeNote.textContent = '';
      step('code');
      setTimeout(function () { if (codeInput) codeInput.focus(); }, 140);
    }

    function open() {
      if (popup.classList.contains('is-open')) return;
      lastFocus = document.activeElement;
      popup.hidden = false;
      popup.classList.add('is-open');
      document.body.classList.add('is-locked');
      readStore();
      if (state.code) {
        showWin(state.code, true, false);
      } else {
        if (emailInput && state.email) emailInput.value = state.email;
        step('email');
        setTimeout(function () { if (emailInput) emailInput.focus(); }, 140);
      }
    }
    function close() {
      popup.classList.remove('is-open');
      popup.hidden = true;
      document.body.classList.remove('is-locked');
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }

    triggers.forEach(function (t) {
      t.addEventListener('click', function (e) { e.preventDefault(); open(); });
    });
    if (closeBtn) closeBtn.addEventListener('click', close);
    doneBtns.forEach(function (b) { b.addEventListener('click', close); });
    popup.addEventListener('click', function (e) { if (e.target === popup) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && popup.classList.contains('is-open')) close();
    });

    if (emailForm) {
      emailForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var email = (emailInput && emailInput.value || '').trim();
        var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        if (!emailRe.test(email)) {
          if (emailNote) emailNote.textContent = 'Enter a valid email address so we can send the code.';
          if (emailInput) emailInput.focus();
          return;
        }
        var limit = emailSendCheck();
        if (!limit.ok) {
          if (emailNote) emailNote.textContent = emailLimitMessage(limit);
          return;
        }
        var submit = emailForm.querySelector('button[type="submit"]');
        if (emailNote) emailNote.textContent = '';
        if (submit) { submit.disabled = true; submit.textContent = 'Sending…'; }
        claimVoucher(email).catch(function () {
          /* Claim service unreachable: fall back to a local code. */
          return { code: makeCode(email), reused: false };
        }).then(function (v) {
          saveSubmission({ form_type: 'voucher', email: email, payload: { voucher_code: v.code, reused: v.reused } });
          return sendVoucher(email, v.code).then(function () {
            emailSendMark(limit);
            if (v.reused) {
              state.email = email;
              state.code = v.code;
              saveStore();
              showWin(v.code, true, false);
            } else {
              goToCode(email, v.code, true);
            }
          }).catch(function () {
            /* Email service missing or template not set up: still let the visitor redeem. */
            if (window.emailjs && typeof window.emailjs.send === 'function') {
              try {
                window.emailjs.send('service_alipanaflex', 'template_contact_form', {
                  from_name: 'Voucher request',
                  email: email,
                  service: '20% voucher',
                  message: 'Voucher code ' + v.code + ' requested for ' + email
                });
                emailSendMark(limit);
              } catch (err) {}
            }
            goToCode(email, v.code, false);
            if (codeNote) codeNote.textContent = 'We could not send the email just now. Your code is ' + v.code + ' - save it and enter it below.';
          });
        }).then(function () {
          if (submit) { submit.disabled = false; submit.textContent = 'Email my code'; }
        });
      });
    }

    if (resendBtn) {
      resendBtn.addEventListener('click', function () {
        if (!state.email || !state.code) { step('email'); return; }
        var limit = emailSendCheck();
        if (!limit.ok) {
          if (codeNote) codeNote.textContent = emailLimitMessage(limit);
          return;
        }
        resendBtn.disabled = true;
        if (codeNote) codeNote.textContent = 'Sending again…';
        sendVoucher(state.email, state.code).then(function () {
          emailSendMark(limit);
          if (codeNote) codeNote.textContent = 'Sent again to ' + state.email + '.';
        }).catch(function () {
          if (codeNote) codeNote.textContent = 'We still could not send it. Your code is ' + state.code + '.';
        }).then(function () { resendBtn.disabled = false; });
      });
    }

    if (changeBtn) {
      changeBtn.addEventListener('click', function () {
        state.code = '';
        saveStore();
        if (codeInput) codeInput.value = '';
        if (codeNote) codeNote.textContent = '';
        if (emailInput && state.email) emailInput.value = state.email;
        step('email');
        setTimeout(function () {
          if (emailInput) { emailInput.focus(); emailInput.select(); }
        }, 140);
      });
    }

    if (codeForm) {
      codeForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var value = (codeInput && codeInput.value || '').trim().toUpperCase().replace(/\s+/g, '');
        if (!value) {
          if (codeNote) codeNote.textContent = 'Enter the code from your email.';
          if (codeInput) codeInput.focus();
          return;
        }
        function accept(code) {
          state.code = code;
          saveStore();
          if (codeNote) codeNote.textContent = '';
          reveal(code);
        }
        if (state.code && value === state.code) { accept(value); return; }
        verifyVoucher(value).then(function (found) {
          if (found) { accept(value); return; }
          if (codeNote) codeNote.textContent = 'That code was not found. Check the email and try again.';
          if (codeInput) codeInput.focus();
        }).catch(function () {
          if (/^AP20-[A-Z0-9]{4}$/.test(value)) { accept(value); return; }
          if (codeNote) codeNote.textContent = 'Could not check the code right now. Please try again.';
        });
      });
    }

    function waHref(code) {
      return 'https://wa.me/923153281391?text=' + encodeURIComponent(
        "Hi Ali's Panaflex, I have voucher " + code + ' for 20% off. Can I use it on my order?'
      );
    }
    function showWin(code, reused, withConfetti) {
      if (winCode) winCode.textContent = code;
      if (winLabel) winLabel.textContent = reused ? 'You already claimed your voucher' : 'Voucher unlocked';
      if (waBtn) waBtn.href = waHref(code);
      step('win');
      if (withConfetti) celebrate();
    }
    function reveal(code) { showWin(code, false, true); }

    /* ---------- gift pop sound (WebAudio, no files) ---------- */
    function playPop() {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx;
      try { ctx = new AudioCtx(); } catch (err) { return; }
      var t0 = ctx.currentTime;
      function tone(freq, at, dur, type, vol) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t0 + at);
        gain.gain.setValueAtTime(0.0001, t0 + at);
        gain.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0 + at);
        osc.stop(t0 + at + dur + 0.03);
      }
      /* cork pop, then a small rising sparkle */
      tone(170, 0, 0.16, 'sine', 0.32);
      tone(430, 0, 0.09, 'triangle', 0.16);
      tone(1046, 0.12, 0.18, 'triangle', 0.13);
      tone(1318, 0.2, 0.18, 'triangle', 0.11);
      tone(1568, 0.28, 0.24, 'triangle', 0.09);
      setTimeout(function () { try { ctx.close(); } catch (err) {} }, 1200);
    }

    /* ---------- confetti sparks ---------- */
    function celebrate() {
      playPop();
      var canvas = $('#confettiLayer');
      if (!canvas || reduceMotion) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = window.innerWidth;
      var h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas.classList.add('is-live');

      var colors = ['#ed0b14', '#22c55e', '#3b82f6', '#ec4899', '#f59e0b', '#a855f7', '#14b8a6', '#ffffff'];
      var parts = [];
      var cx = w / 2;
      var cy = h * 0.44;
      var count = w < 520 ? 90 : 150;
      for (var i = 0; i < count; i++) {
        var angle = Math.random() * Math.PI * 2;
        var speed = 3 + Math.random() * 9;
        parts.push({
          x: cx + (Math.random() - 0.5) * 70,
          y: cy + (Math.random() - 0.5) * 44,
          vx: Math.cos(angle) * speed * (0.7 + Math.random()),
          vy: Math.sin(angle) * speed - 5 - Math.random() * 4,
          w: 4 + Math.random() * 7,
          h: 6 + Math.random() * 10,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          color: colors[(Math.random() * colors.length) | 0],
          round: Math.random() < 0.3
        });
      }

      var start = null;
      function frame(ts) {
        if (!start) start = ts;
        var elapsed = ts - start;
        ctx.clearRect(0, 0, w, h);
        var fade = Math.max(0, 1 - elapsed / 2600);
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          p.vy += 0.22;
          p.vx *= 0.985;
          p.vy *= 0.99;
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vr;
          ctx.save();
          ctx.globalAlpha = fade;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          if (p.round) {
            ctx.beginPath();
            ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          }
          ctx.restore();
        }
        if (elapsed < 2800) {
          requestAnimationFrame(frame);
        } else {
          ctx.clearRect(0, 0, w, h);
          canvas.classList.remove('is-live');
        }
      }
      requestAnimationFrame(frame);
    }

    var seen = false;
    try { seen = sessionStorage.getItem('apDiscountSeen') === '1'; } catch (err) {}
    if (!seen) {
      setTimeout(function () {
        if (!shown) {
          shown = true;
          open();
          try { sessionStorage.setItem('apDiscountSeen', '1'); } catch (err) {}
        }
      }, 9000);
    }
  }

  /* ---------- scroll reveals ---------- */
  function initReveals() {
    var items = $$('[data-reveal]');
    if (!items.length) return;
    if (reduceMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -5% 0px' });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ---------- counters ---------- */
  function initCounters() {
    var counters = $$('[data-count]');
    if (!counters.length) return;

    function run(el) {
      var target = parseFloat(el.getAttribute('data-count')) || 0;
      var suffix = el.getAttribute('data-suffix') || '';
      var prefix = el.getAttribute('data-prefix') || '';
      var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
      var numEl = el.querySelector('.stat__num');

      function format(v) {
        return prefix + v.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        }) + suffix;
      }
      if (!numEl) return;
      if (reduceMotion) { numEl.textContent = format(target); return; }
      var duration = 1300, start = null;
      function tick(ts) {
        if (!start) start = ts;
        var p = Math.min((ts - start) / duration, 1);
        numEl.textContent = format(target * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }

    if (!('IntersectionObserver' in window)) { counters.forEach(run); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { run(entry.target); io.unobserve(entry.target); }
      });
    }, { threshold: 0.35 });
    counters.forEach(function (el) { io.observe(el); });
  }

  /* ---------- portfolio filter ---------- */
  function initFilters() {
    var buttons = $$('.filter-btn');
    var items = $$('[data-cat]');
    var counter = $('#filterCount');
    if (!buttons.length || !items.length) return;

    function apply(filter) {
      var shown = 0;
      items.forEach(function (item) {
        var cats = (item.getAttribute('data-cat') || '').split(/\s+/);
        var match = filter === 'all' || cats.indexOf(filter) !== -1;
        item.classList.toggle('is-hidden', !match);
        if (match) shown++;
      });
      if (counter) counter.textContent = shown;
      buttons.forEach(function (b) {
        var active = b.getAttribute('data-filter') === filter;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', String(active));
      });
    }

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () { apply(btn.getAttribute('data-filter') || 'all'); });
    });
    apply('all');
  }

  /* ---------- lightbox ---------- */
  function initLightbox() {
    var dialog = $('#lightbox');
    if (!dialog || typeof dialog.showModal !== 'function') return;
    var img = $('#lightboxImg');
    var cap = $('#lightboxCap');
    var closeBtn = $('#lightboxClose');

    $$('[data-lightbox]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var src = btn.getAttribute('data-lightbox');
        var caption = btn.getAttribute('data-caption') || '';
        if (!src || !img) return;
        img.setAttribute('src', src);
        img.setAttribute('alt', caption);
        if (cap) cap.textContent = caption;
        dialog.showModal();
      });
    });
    function close() { if (dialog.open) dialog.close(); }
    if (closeBtn) closeBtn.addEventListener('click', close);
    dialog.addEventListener('click', function (e) { if (e.target === dialog) close(); });
  }

  /* ---------- form helpers ---------- */
  function setFieldError(id, message) {
    var input = document.getElementById(id);
    var span = document.getElementById(id + '-error');
    if (input) {
      input.setAttribute('aria-invalid', 'true');
      var f = input.closest('.field');
      if (f) f.classList.add('has-error');
    }
    if (span) { span.textContent = message || ''; span.style.display = 'block'; }
  }
  function clearFieldError(id) {
    var input = document.getElementById(id);
    var span = document.getElementById(id + '-error');
    if (input) {
      input.removeAttribute('aria-invalid');
      var f = input.closest('.field');
      if (f) f.classList.remove('has-error');
    }
    if (span) { span.style.display = 'none'; span.textContent = ''; }
  }
  function setStatus(el, message, isError) {
    if (!el) return;
    el.textContent = message;
    el.classList.add('is-visible');
    el.classList.toggle('form-status--ok', !isError);
    el.classList.toggle('form-status--err', !!isError);
    el.setAttribute('role', isError ? 'alert' : 'status');
  }
  function buttonLoading(btn, loading, label) {
    if (!btn) return;
    if (loading) {
      btn.dataset.label = btn.innerHTML;
      btn.disabled = true;
      btn.style.opacity = '.72';
      btn.textContent = label || 'Sending…';
    } else {
      btn.disabled = false;
      btn.style.opacity = '';
      if (btn.dataset.label) btn.innerHTML = btn.dataset.label;
    }
  }
  function trackLead(service, source) {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'generate_lead', {
        event_category: 'form',
        event_label: service || 'general',
        form_source: source
      });
    }
  }

  /* ---------- contact form (EmailJS preserved) ---------- */
  function initContactForm() {
    var form = document.getElementById('contactForm');
    if (!form) return;
    var status = document.getElementById('formStatus');
    var submit = form.querySelector('[type="submit"]');
    var phoneRe = /^(\+92|0)?3[0-9]{9}$/;

    ['contactName', 'contactPhone', 'contactMessage'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () { clearFieldError(id); });
      el.addEventListener('change', function () { clearFieldError(id); });
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (status) { status.classList.remove('is-visible'); status.textContent = ''; }
      var name = ((document.getElementById('contactName') || {}).value || '').trim();
      var phone = ((document.getElementById('contactPhone') || {}).value || '').trim();
      var service = (document.getElementById('contactService') || {}).value || '';
      var message = ((document.getElementById('contactMessage') || {}).value || '').trim();
      var honeypot = document.getElementById('contactWebsite');
      if (honeypot && honeypot.value) return;

      var valid = true;
      if (name.length < 2) { setFieldError('contactName', 'Please enter your name (at least 2 characters).'); valid = false; }
      if (!phoneRe.test(phone.replace(/[-\s]/g, ''))) { setFieldError('contactPhone', 'Enter a valid Pakistani mobile number, e.g. 0315-3281391.'); valid = false; }
      if (message.length < 10) { setFieldError('contactMessage', 'Tell us a little more — at least 10 characters.'); valid = false; }
      if (!valid) {
        var firstBad = form.querySelector('[aria-invalid="true"]');
        if (firstBad) firstBad.focus();
        return;
      }
      if (typeof window.fetch !== 'function' && typeof window.emailjs === 'undefined') {
        setStatus(status, 'The message service could not load. Please call 0315-3281391 or WhatsApp us instead.', true);
        return;
      }
      var limit = emailSendCheck();
      if (!limit.ok) {
        setStatus(status, emailLimitMessage(limit), true);
        return;
      }

      buttonLoading(submit, true);
      try {
        await deliverMail({
          kind: 'contact',
          name: name,
          phone: phone,
          service: service || 'General enquiry',
          message: message
        }, 'template_contact_form', {
          from_name: name,
          phone: phone,
          service: service || 'General enquiry',
          message: message
        });
        setStatus(status, 'Thanks, ' + name.split(' ')[0] + '. Your message is with us — we usually reply within one working day.', false);
        emailSendMark(limit);
        saveSubmission({
          form_type: 'contact',
          name: name,
          phone: phone,
          subject: service || 'General enquiry',
          message: message
        });
        form.reset();
        trackLead(service, 'contact');
      } catch (err) {
        console.error('Contact send error:', err);
        setStatus(status, 'Something went wrong while sending. Please call 0315-3281391 or message us on WhatsApp.', true);
      } finally {
        buttonLoading(submit, false);
      }
    });
  }

  /* ---------- quote form (EmailJS preserved) ---------- */
  function initQuoteForm() {
    var form = document.getElementById('quoteForm');
    if (!form) return;
    var status = document.getElementById('formStatus');
    var submit = form.querySelector('[type="submit"]');
    var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    var phoneRe = /^(\+92|0)?3[0-9]{9}$/;

    var fileInput = document.getElementById('dropzone-file');
    var dropzone = document.getElementById('dropzone');
    var preview = document.getElementById('filePreview');
    var fileName = document.getElementById('fileName');
    var fileClear = document.getElementById('fileClear');
    var selectedFile = null;

    function renderFile(file) {
      selectedFile = file || null;
      if (preview && fileName) {
        if (file) { fileName.textContent = file.name; preview.classList.add('is-visible'); }
        else { fileName.textContent = ''; preview.classList.remove('is-visible'); }
      }
      if (dropzone) dropzone.classList.remove('is-drag');
    }
    if (fileInput) fileInput.addEventListener('change', function () { renderFile(fileInput.files && fileInput.files[0]); });
    if (fileClear) fileClear.addEventListener('click', function () { if (fileInput) fileInput.value = ''; renderFile(null); });
    if (dropzone) {
      ['dragenter', 'dragover'].forEach(function (ev) {
        dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.add('is-drag'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.remove('is-drag'); });
      });
      dropzone.addEventListener('drop', function (e) {
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0] && fileInput) {
          try { fileInput.files = e.dataTransfer.files; } catch (err) {}
          renderFile(e.dataTransfer.files[0]);
        }
      });
    }

    ['fullName', 'emailAddress', 'phoneNumber', 'serviceNeeded', 'quantitySize'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', function () { clearFieldError(id); });
      el.addEventListener('change', function () { clearFieldError(id); });
    });

    var params = new URLSearchParams(window.location.search);
    var wanted = params.get('service');
    var select = document.getElementById('serviceNeeded');
    if (wanted && select) {
      var match = Array.prototype.find.call(select.options, function (opt) {
        return opt.value.toLowerCase() === wanted.toLowerCase() ||
          opt.textContent.toLowerCase().indexOf(wanted.toLowerCase()) !== -1;
      });
      if (match) select.value = match.value;
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (status) { status.classList.remove('is-visible'); status.textContent = ''; }
      var fullName = ((document.getElementById('fullName') || {}).value || '').trim();
      var email = ((document.getElementById('emailAddress') || {}).value || '').trim();
      var phone = ((document.getElementById('phoneNumber') || {}).value || '').trim();
      var business = ((document.getElementById('businessName') || {}).value || '').trim();
      var service = ((document.getElementById('serviceNeeded') || {}).value || '').trim();
      var quantity = ((document.getElementById('quantitySize') || {}).value || '').trim();
      var notes = ((document.getElementById('additionalInstructions') || {}).value || '').trim();
      var honeypot = document.getElementById('quoteWebsite');
      if (honeypot && honeypot.value) return;

      var valid = true;
      if (fullName.length < 2) { setFieldError('fullName', 'Please enter your full name.'); valid = false; }
      if (!emailRe.test(email)) { setFieldError('emailAddress', 'Enter a valid email address, e.g. name@example.com.'); valid = false; }
      if (!phoneRe.test(phone.replace(/[-\s]/g, ''))) { setFieldError('phoneNumber', 'Enter a valid Pakistani mobile number, e.g. 0300-3065993.'); valid = false; }
      if (!service) { setFieldError('serviceNeeded', 'Please choose the service you need.'); valid = false; }
      if (quantity.length < 2) { setFieldError('quantitySize', 'Add a size or quantity, e.g. 10 × 5 ft or 500 cards.'); valid = false; }
      if (!valid) {
        var firstBad = form.querySelector('[aria-invalid="true"]');
        if (firstBad) firstBad.focus();
        return;
      }
      if (typeof window.fetch !== 'function' && typeof window.emailjs === 'undefined') {
        setStatus(status, 'The quote service could not load. Please call 0315-3281391 or WhatsApp us instead.', true);
        return;
      }
      var limit = emailSendCheck();
      if (!limit.ok) {
        setStatus(status, emailLimitMessage(limit), true);
        return;
      }

      var message = notes || 'No additional instructions.';
      if (selectedFile) message += '\n\nDesign file selected: ' + selectedFile.name + ' (to be shared on WhatsApp).';
      buttonLoading(submit, true, 'Sending brief…');
      try {
        await deliverMail({
          kind: 'quote',
          name: fullName,
          email: email,
          phone: phone,
          service: service,
          quantity: quantity,
          business: business,
          design_file: selectedFile ? selectedFile.name : '',
          message: message
        }, 'template_contact_form', {
          from_name: fullName,
          email: email,
          phone: phone,
          business: business || 'Not provided',
          service: service,
          quantity: quantity,
          message: message
        });
        setStatus(status, 'Brief received. We will come back with a quote — usually within one working day.', false);
        emailSendMark(limit);
        saveSubmission({
          form_type: 'quote',
          name: fullName,
          email: email,
          phone: phone,
          subject: service,
          message: message,
          payload: {
            business: business || null,
            quantity: quantity,
            design_file: selectedFile ? selectedFile.name : null
          }
        });
        form.reset();
        renderFile(null);
        trackLead(service, 'quote');
      } catch (err) {
        console.error('Quote send error:', err);
        setStatus(status, 'We could not send the brief. Please call 0315-3281391 or WhatsApp us.', true);
      } finally {
        buttonLoading(submit, false);
      }
    });
  }

  /* ---------- carousel ---------- */
  function initCarousels() {
    $$('[data-carousel]').forEach(function (root) {
      var track = $('.carousel__track', root);
      if (!track) return;
      var prev = $('[data-carousel-prev]', root);
      var next = $('[data-carousel-next]', root);

      function step() {
        var card = track.querySelector('.svc, .work');
        if (!card) return Math.round(track.clientWidth * 0.8);
        var cs = getComputedStyle(track);
        var gap = parseFloat(cs.columnGap || cs.gap) || 16;
        return card.getBoundingClientRect().width + gap;
      }
      function update() {
        if (!prev || !next) return;
        var max = track.scrollWidth - track.clientWidth - 2;
        prev.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= max;
      }
      if (prev) prev.addEventListener('click', function () {
        track.scrollBy({ left: -step(), behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      if (next) next.addEventListener('click', function () {
        track.scrollBy({ left: step(), behavior: reduceMotion ? 'auto' : 'smooth' });
      });
      track.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      update();
    });
  }

  /* ---------- misc ---------- */
  function initMisc() {
    $$('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
    $$('[data-open-status]').forEach(function (openEl) {
      var day = new Date().getDay();
      /* Only Friday is closed. Any other day shows Open now. */
      var closed = day === 5;
      openEl.textContent = closed ? 'Closed today' : 'Open now';
      openEl.classList.toggle('is-open', !closed);
    });
  }

  /* ---------- cursor-lit grid on inner page heroes ---------- */
  function initHeroGrid() {
    var heroes = document.querySelectorAll('.page-hero');
    if (!heroes.length || reduceMotion) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    Array.prototype.forEach.call(heroes, function (hero) {
      var raf = 0;
      function paint() {
        raf = 0;
        var r = hero.getBoundingClientRect();
        hero.style.setProperty('--mx', (lastX - r.left) + 'px');
        hero.style.setProperty('--my', (lastY - r.top) + 'px');
      }
      var lastX = 0, lastY = 0;
      hero.addEventListener('pointermove', function (e) {
        lastX = e.clientX; lastY = e.clientY;
        if (!hero.classList.contains('is-pointer')) hero.classList.add('is-pointer');
        if (!raf) raf = requestAnimationFrame(paint);
      }, { passive: true });
      hero.addEventListener('pointerleave', function () {
        hero.classList.remove('is-pointer');
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initLoader();
    initNav();
    initHeroGrid();
    initDiscountPopup();
    initReveals();
    initCounters();
    initFilters();
    initLightbox();
    initCarousels();
    initContactForm();
    initQuoteForm();
    initMisc();
    if (window.emailjs) {
      try { window.emailjs.init('2Uagr3zNM5bZu3Oe7'); } catch (e) {}
    }
  });
})();
