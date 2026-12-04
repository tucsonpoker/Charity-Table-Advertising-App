// Cactus Charity Tables — small progressive enhancements. Everything works without JavaScript.
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (location.hash === '#add-charity') { var addCharity = $('#add-charity'); if (addCharity) addCharity.open = true; }

  // Guard unfinished work without storing passwords, contacts or notes in browser storage.
  var dirtyForms = new Set(), pendingSaves = 0, leavingAfterSave = false;
  var lastInteraction = Date.now(), pinging = false;
  function rememberEdit(e) {
    lastInteraction = Date.now();
    var f = e.target.closest && e.target.closest('form');
    if (f && !f.matches('.switch')) dirtyForms.add(f);
  }
  document.addEventListener('input', rememberEdit);
  document.addEventListener('change', rememberEdit);
  ['pointerdown','keydown'].forEach(function (name) { document.addEventListener(name, function () { lastInteraction = Date.now(); }, {passive:true}); });
  window.addEventListener('beforeunload', function (e) {
    if (!leavingAfterSave && (dirtyForms.size || pendingSaves)) { e.preventDefault(); e.returnValue = ''; }
  });
  function updateNotice() {
    if ($('[data-update-notice]')) return;
    var box = document.createElement('section'); box.className = 'card'; box.dataset.updateNotice = '1'; box.setAttribute('role','status');
    var text = document.createElement('p'); text.textContent = 'An update is available. Finish and save your work, then refresh when you’re ready.';
    var refresh = document.createElement('button'); refresh.className = 'btn btn-soft'; refresh.type = 'button'; refresh.textContent = 'Refresh when ready';
    refresh.addEventListener('click', function () {
      if (pendingSaves) { text.textContent = 'A save or upload is still in progress. Please wait for it to finish.'; return; }
      if (dirtyForms.size) { text.textContent = 'You have unfinished work. Save it first, then refresh.'; return; }
      location.reload();
    });
    box.append(text,refresh); ($('#main') || document.body).prepend(box);
  }
  var activityToken = $('meta[name="activity-token"]'), version = $('meta[name="app-version"]');
  function ping() {
    if (!activityToken || pinging || document.hidden || (Date.now()-lastInteraction>300000 && !pendingSaves)) return;
    pinging = true;
    fetch('/activity/ping', {method:'POST',credentials:'same-origin',body:new URLSearchParams({csrf:activityToken.content,busy:pendingSaves?'1':'0'}),headers:{Accept:'application/json'},signal:window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined})
      .then(function(r){if (!r.ok) throw Error('Unavailable');return r.json();})
      .then(function(data){if(version && data.version && data.version!==version.content)updateNotice();})
      .catch(function(){/* Presence is approximate; a failed heartbeat never interrupts work. */}).finally(function(){pinging=false;});
  }
  if (activityToken) { ping(); setInterval(ping,30000); document.addEventListener('visibilitychange', function(){if(!document.hidden)ping();}); }
  var activityBox = $('[data-owner-activity]');
  if (activityBox) {
    var loadingActivity = false;
    setInterval(function(){
      if(document.hidden || loadingActivity)return; loadingActivity=true;
      fetch('/admin/team-activity/data'+(activityBox.dataset.ownerActivity==='details'?'?detail=1':''),{credentials:'same-origin',signal:window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined})
        .then(function(r){if(!r.ok)throw Error('Unavailable');return r.json();})
        .then(function(d){activityBox.innerHTML=d.html;var status=$('[data-activity-status]');if(status)status.textContent='Updated just now. Activity is approximate; demo and practice accounts are excluded.';})
        .catch(function(){var status=$('[data-activity-status]');if(status)status.textContent='Activity could not refresh. These figures may be out of date.';}).finally(function(){loadingActivity=false;});
    },30000);
  }

  // Recoverable forms keep entries only in this page's memory, never in browser storage.
  function unlock(f) {
    delete f.dataset.sent;
    $$('button[type=submit],button:not([type])', f).forEach(function (b) { b.disabled = false; b.removeAttribute('aria-busy'); });
  }
  function formError(f, message) {
    var box = $('[data-form-error]', f);
    if (!box) { box = document.createElement('p'); box.className = 'alert'; box.dataset.formError = '1'; box.setAttribute('role', 'alert'); box.tabIndex = -1; f.prepend(box); }
    box.textContent = message; box.focus();
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f.dataset.sent) { e.preventDefault(); return; }
    if (f.dataset.confirm && !window.confirm(f.dataset.confirm)) { e.preventDefault(); return; }
    if (f.matches('[action$="/sell"]')) {
      var phone = $('[name=phone]', f), email = $('[name=email]', f), existing = $('[name=lead_id]', f);
      if (!existing.value && !phone.value.trim() && !email.value.trim()) {
        e.preventDefault(); formError(f, 'Add a phone number or email so your team can reach the sponsor.'); phone.focus(); return;
      }
    }
    var multipart = f.enctype === 'multipart/form-data';
    var data = multipart ? new FormData(f) : new URLSearchParams(new FormData(f));
    f.dataset.sent = '1';
    $$('button[type=submit],button:not([type])', f).forEach(function (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); });
    if ((!f.hasAttribute('data-recover') && (!multipart || /^\/(join|reset)(\?|$)/.test(new URL(f.action).pathname))) || !window.fetch) { dirtyForms.delete(f); leavingAfterSave = true; setTimeout(function () { leavingAfterSave = false; unlock(f); }, 15000); return; }
    e.preventDefault();
    pendingSaves++; ping();
    var controller = window.AbortController ? new AbortController() : null;
    var timeout = controller ? setTimeout(function () { controller.abort(); }, multipart ? 120000 : 20000) : null;
    fetch(f.action, { signal: controller ? controller.signal : undefined, method: 'POST', body: data, credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { if (multipart && !(r.headers.get('content-type') || '').includes('application/json')) return r.text().then(function(html){return {ok:r.ok,html:html};}); return r.json().then(function (body) { return { ok: r.ok, body: body }; }); })
      .then(function (r) {
        clearTimeout(timeout);
        if (r.html !== undefined) {
          if (!r.ok) { formError(f, 'Upload not confirmed. Your file selection is still here. Check whether it arrived before retrying.'); unlock(f); return; }
          dirtyForms.delete(f); leavingAfterSave = true;
          document.open(); document.write(r.html); document.close(); return;
        }
        if (r.ok && r.body.redirect) {
          var to = new URL(r.body.redirect, location.origin);
          if (to.origin === location.origin) { dirtyForms.delete(f); leavingAfterSave = true; location.assign(to.href); return; }
        }
        formError(f, r.body.error || 'We could not confirm the save. Check your list before trying again. Your entries are still here.'); unlock(f);
      }).catch(function () {
        clearTimeout(timeout);
        formError(f, multipart ? 'Upload interrupted. Your selected file is still here while this page stays open. Check whether it arrived before trying again.' : 'Connection interrupted. Your entries are still here while this page stays open. Reconnect and try again. For a sponsorship, retrying this save safely checks whether it already completed. For notes or leads, check your list first.'); unlock(f);
      }).finally(function () { pendingSaves = Math.max(0, pendingSaves-1); ping(); });
  });
  window.addEventListener('pageshow', function () { leavingAfterSave = false; $$('form[data-sent]').forEach(function (f) { delete f.dataset.sent; }); $$('[aria-busy]').forEach(function (b) { b.disabled = false; b.removeAttribute('aria-busy'); }); });

  // Show a block only when another field has one of the listed values, e.g. data-show-when="kind=platinum".
  var showBoxes = $$('[data-show-when]');
  var syncShow = function () {
    showBoxes.forEach(function (box) {
      var rule = box.getAttribute('data-show-when').split('='), f = box.closest('form');
      var input = f && f.querySelector('[name="' + rule[0] + '"]');
      var on = !!input && rule[1].split(',').indexOf(input.value) !== -1 && !(box.parentElement && box.parentElement.closest('[hidden]'));
      box.hidden = !on;
      box.querySelectorAll('input,select').forEach(function (el) { el.disabled = !on; if (el.name === 'piece_price') el.required = on; });
    });
  };
  if (showBoxes.length) { document.addEventListener('change', syncShow); syncShow(); }
  $$('select[data-autosubmit]').forEach(function (s) { s.addEventListener('change', function () { s.form.requestSubmit ? s.form.requestSubmit() : s.form.submit(); }); });

  // Sell form: show new-sponsor fields only when "New sponsor" is chosen.
  $$('select[data-toggle-new]').forEach(function (s) {
    var box = $('[data-new]', s.form);
    var sync = function () { var isNew = !s.value; box.hidden = !isNew; $$('input', box).forEach(function (i) { i.disabled = !isNew; }); var c = $('input[name=company]', box); if (c) c.required = isNew; };
    s.addEventListener('change', sync); sync();
  });

  $$('[data-sponsor-search]').forEach(function (input) {
    var select = $('[name=lead_id]', input.form), options = Array.from(select.options).map(function (o) { return { value: o.value, text: o.text }; });
    input.addEventListener('input', function () {
      var selected = select.value, q = input.value.trim().toLowerCase();
      select.replaceChildren();
      options.filter(function (o) { return !o.value || o.value === selected || o.text.toLowerCase().includes(q); }).forEach(function (o) { select.add(new Option(o.text, o.value, false, o.value === selected)); });
    });
  });

  // Instant search filter.
  $$('input[data-filter]').forEach(function (inp) {
    var list = $(inp.dataset.filter);
    inp.addEventListener('input', function () { var q = inp.value.trim().toLowerCase(); $$('li', list).forEach(function (li) { li.hidden = q && (li.dataset.name || li.textContent.toLowerCase()).indexOf(q) < 0; }); });
  });

  // Share / copy links (Web Share works on iPhone and Android).
  document.addEventListener('click', function (e) {
    var sh = e.target.closest('[data-share]');
    if (sh) {
      e.preventDefault();
      if (navigator.share) navigator.share({ title: sh.dataset.shareText || 'Link', text: sh.dataset.shareText || '', url: sh.dataset.share }).catch(function () {});
      else copy(sh.dataset.share, sh);
    }
    var cp = e.target.closest('[data-copy]');
    if (cp) { e.preventDefault(); var i = $(cp.dataset.copy); copy(i.value, cp); }
    var cal = e.target.closest('[data-cal-preview]');
    if (cal && !window.confirm('Google Calendar will receive only:\n\n' + cal.dataset.calPreview + '\n\nNo notes or contact details are sent. Continue?')) e.preventDefault();
  });
  function copy(text, btn) {
    var done = function () { var s = $('span', btn) || btn, t = s.textContent; s.textContent = 'Copied'; setTimeout(function () { s.textContent = t; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {}); else { var i = document.createElement('textarea'); i.value = text; document.body.appendChild(i); i.select(); document.execCommand('copy'); i.remove(); done(); }
  }

  // Smooth count-up for money totals.
  if (!reduce) $$('[data-count]').forEach(function (el) {
    var end = Number(el.dataset.count) / 100; if (!end) return;
    var fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: end * 100 % 100 ? 2 : 0 });
    var t0 = null;
    var step = function (t) { t0 = t0 || t; var p = Math.min(1, (t - t0) / 1100), e2 = 1 - Math.pow(1 - p, 3); el.textContent = fmt.format(end * e2); if (p < 1) requestAnimationFrame(step); else el.textContent = fmt.format(end); };
    requestAnimationFrame(step);
  });

  // Gentle celebration after a sale.
  var conf = $('.confetti');
  if (conf && !reduce) {
    var colors = ['#ffd36a', '#ffffff', getComputedStyle(document.body).getPropertyValue('--brand') || '#166546', '#9be7b8', '#ff9f80'];
    for (var i = 0; i < 46; i++) { var p = document.createElement('i'); p.style.left = Math.random() * 100 + '%'; p.style.background = colors[i % colors.length]; p.style.animationDelay = Math.random() * 0.5 + 's'; p.style.animationDuration = 1.4 + Math.random() * 1.2 + 's'; conf.appendChild(p); }
    setTimeout(function () { conf.remove(); }, 3600);
    if (history.replaceState) history.replaceState(null, '', location.pathname);
  }
  setTimeout(function () { var t = $('[data-toast]'); if (t) t.remove(); }, 4600);

  // Logo → brand color: pick the most vivid, common color in the uploaded logo.
  $$('input[data-logo-color]').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; if (!f) return;
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        try {
          var c = document.createElement('canvas'), n = 64; c.width = n; c.height = n;
          var x = c.getContext('2d'); x.drawImage(img, 0, 0, n, n);
          var d = x.getImageData(0, 0, n, n).data, buckets = {};
          for (var i = 0; i < d.length; i += 4) {
            var r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
            if (a < 200) continue;
            var mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
            if (sat < 0.25 || mx < 40 || mn > 235) continue;
            var k = (r >> 4) + ',' + (g >> 4) + ',' + (b >> 4);
            var e = buckets[k] || (buckets[k] = { n: 0, r: 0, g: 0, b: 0, s: 0 }); e.n++; e.r += r; e.g += g; e.b += b; e.s += sat;
          }
          var best = null; Object.keys(buckets).forEach(function (k) { var e = buckets[k], score = e.n * (0.5 + e.s / e.n); if (!best || score > best.score) best = { score: score, e: e }; });
          if (best) { var e = best.e, hex = '#' + [e.r, e.g, e.b].map(function (v) { return Math.round(v / e.n).toString(16).padStart(2, '0'); }).join(''); var t = $(inp.dataset.logoColor); if (t) t.value = hex; document.body.style.setProperty('--brand', hex); }
        } catch (err) { /* SVGs from some tools can't be read; keep manual color */ }
        URL.revokeObjectURL(url);
      };
      img.src = url;
    });
  });

  // Install button (Android/Chrome). iPhone uses Share → Add to Home Screen.
  var deferred; window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; var b = $('[data-install-btn]'); if (b) b.hidden = false; });
  var ib = $('[data-install-btn]'); if (ib) ib.addEventListener('click', function () { if (deferred) { deferred.prompt(); deferred = null; ib.hidden = true; } });
  // Guided setup saves only event choices, never passwords or account details.
  var welcome = document.querySelector('form.welcome-form');
  if (welcome) {
    var saveStatus = welcome.querySelector('[data-welcome-save]');
    var saveTimer, savedChoices = '', saveQueue = Promise.resolve();
    function welcomeChoices() {
      var values = new URLSearchParams(new FormData(welcome));
      values.delete('revision'); values.delete('csrf');
      return values.toString();
    }
    savedChoices = welcomeChoices();
    function saveWelcome() {
      saveQueue = saveQueue.catch(function () {}).then(async function () {
        var choices = welcomeChoices();
        if (choices === savedChoices) return;
        saveStatus.textContent = 'Saving your progress…';
        var controller = new AbortController();
        var timer = setTimeout(function () { controller.abort(); }, 12000);
        try {
          var response = await fetch('/welcome/save', { method: 'POST', body: new URLSearchParams(new FormData(welcome)), credentials: 'same-origin', headers: { Accept: 'application/json' }, signal: controller.signal });
          var result = await response.json();
          if (!response.ok || !Number.isInteger(result.revision)) throw new Error(result.error || 'Please sign in again to save your progress.');
          welcome.elements.revision.value = result.revision;
          savedChoices = choices;
          if (welcomeChoices() === choices) dirtyForms.delete(welcome);
          saveStatus.textContent = 'Progress saved. You can finish later.';
        } catch (error) {
          saveStatus.textContent = error.name === 'AbortError' || error instanceof TypeError ? 'Progress not confirmed. Keep this page open and reconnect, then try Continue. If it still fails, refresh to load your last saved answers.' : error.message;
          throw error;
        } finally { clearTimeout(timer); }
      });
      return saveQueue;
    }
    welcome.addEventListener('input', function () {
      clearTimeout(saveTimer);
      saveStatus.textContent = 'Unsaved changes…';
      saveTimer = setTimeout(function () { saveWelcome().catch(function () {}); }, 400);
      var calc = welcome.querySelector('[data-welcome-calculation]');
      var input = welcome.querySelector('[data-welcome-price]');
      if (calc && input) {
        var cents = Math.round(Number(input.value) * 100);
        var fmt = function (v) { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: v % 100 ? 2 : 0 }).format(v / 100); };
        calc.querySelector('[data-price-total]').textContent = input.value && input.validity.valid ? fmt(cents * Number(calc.dataset.quantity)) : 'Enter a valid price';
        var per = calc.querySelector('[data-price-per-table]');
        var full = calc.querySelector('[data-price-full-table]');
        if (per) per.textContent = input.value && input.validity.valid ? fmt(cents * 10) : 'Enter a valid price';
        if (full) full.textContent = input.value && input.validity.valid ? fmt(cents * 10 + Math.round(Number(calc.dataset.center) * 100)) : 'Enter a valid price';
      }
    });
    // Finish any save before changing screens; revision checks protect other tabs.
    welcome.addEventListener('submit', function (event) {
      event.preventDefault(); event.stopPropagation(); clearTimeout(saveTimer);
      var submitButton = welcome.querySelector('button[type=submit],button:not([type])');
      if (submitButton) submitButton.disabled = true;
      saveWelcome().then(function () { dirtyForms.delete(welcome); leavingAfterSave = true; HTMLFormElement.prototype.submit.call(welcome); }).catch(function () { if (submitButton) submitButton.disabled = false; });
    }, true);
    var back = welcome.querySelector('[data-welcome-back]');
    if (back) back.addEventListener('click', function (event) {
      event.preventDefault(); clearTimeout(saveTimer);
      saveWelcome().then(function () { dirtyForms.delete(welcome); leavingAfterSave = true; location.assign(back.href); }).catch(function () {});
    });
  }
  // Early duplicate-outreach warning. Contacts travel in protected POST bodies, not URLs.
  document.querySelectorAll('form[action="/sponsors/new"],form[action$="/sell"]').forEach(function (form) {
    var company = form.querySelector('[name=company]');
    if (!company) return;
    var feedback = document.createElement('p'); feedback.className = 'hint';
    feedback.setAttribute('aria-live', 'polite'); feedback.setAttribute('data-duplicate-feedback', '');
    company.closest('.field').after(feedback);
    var timer, sequence = 0;
    function check() {
      var current = ++sequence;
      var values = new URLSearchParams();
      ['csrf','event_id','company','email','phone'].forEach(function (name) { var el = form.querySelector('[name="' + name + '"]'); if (el) values.set(name, el.value); });
      if (company.disabled || company.value.trim().length < 2) { feedback.replaceChildren(); return; }
      fetch('/sponsors/check', { method: 'POST', body: values, credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw new Error('Check unavailable'); return r.json(); })
        .then(function (data) {
          if (current !== sequence) return;
          feedback.replaceChildren();
          if (data.match) {
            feedback.append(document.createTextNode(data.match.owner + ' is already working with ' + data.match.company + '. '));
            var link = document.createElement('a'); link.href = '/sponsors/' + data.match.id; link.textContent = 'Open existing sponsor'; feedback.append(link);
          }
        }).catch(function () { /* Server-side duplicate checks still protect the save. */ });
    }
    ['company','email','phone'].forEach(function (name) { var input = form.querySelector('[name="' + name + '"]'); if (input) input.addEventListener('input', function () { sequence++; clearTimeout(timer); timer = setTimeout(check, 350); }); });
  });
  document.querySelectorAll('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });
  var goalForm = document.querySelector('form[action="/team/goals"]');
  if (goalForm) {
    var goalKind = goalForm.querySelector('[name=kind]'), goalAmount = goalForm.querySelector('[name=amount]'), goalPreview = goalForm.querySelector('[data-goal-preview]');
    function updateGoalPreview() {
      var isMoney = goalKind.value === 'dollars', amount = Number(goalAmount.value);
      goalAmount.step = isMoney ? '0.01' : '1'; goalAmount.min = isMoney ? '0.01' : '1'; goalAmount.max = isMoney ? '10000000' : '200';
      goalForm.querySelector('label[for="' + goalAmount.id + '"]').textContent = isMoney ? 'Dollar goal ($)' : 'Number of ' + (goalKind.value === 'platinum' ? 'premium' : 'center-only') + ' tables';
      var target = isMoney ? Math.round(amount * 100) : amount * Number(goalPreview.dataset[goalKind.value]);
      goalPreview.textContent = goalAmount.value && goalAmount.validity.valid ? 'Goal: secure ' + new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: target % 100 ? 2 : 0 }).format(target / 100) + ' in sponsorships.' : '';
    }
    goalKind.addEventListener('change', updateGoalPreview); goalAmount.addEventListener('input', updateGoalPreview); updateGoalPreview();
  }
})();
