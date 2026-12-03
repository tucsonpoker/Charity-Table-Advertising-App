'use strict';
// The real welcome flow and practice flow share these screens and handlers.
const KEYS = [[], ['name', 'event_date', 'event_time'], ['participants'], ['total'], ['sponsored'], ['premium'], ['center_price'], ['seat_price'], ['helpers'], []];
const TITLES = ['', 'What is your event?', 'About how many people are coming?', 'How many poker tables do you want?', 'How many tables will have advertising?', 'How many will be premium tables?', 'What will you charge for a center advertisement?', 'What will you charge for each seat advertisement?', 'How many people will help you sell?', 'Everything look right?'];
const integer = (v, lo, hi) => String(v ?? '').trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi;
const price = v => /^\d+(\.\d{1,2})?$/.test(String(v)) && Number(v) >= 1 && Number(v) <= 100000;
const time = v => !v ? null : /^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(v) ? String(v).slice(0, 5) : null;
const attendance = v => !v ? null : integer(v, 1, 100000) ? Number(v) : null;
const timeLabel = v => { const [h,m] = String(v).split(':'); return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`; };
function validate(d, step) {
  if (step === 1) {
    if (!String(d.name || '').trim()) return 'Please give your event a name.';
    if (d.event_date && (!/^\d{4}-\d{2}-\d{2}$/.test(d.event_date) || !Number.isFinite(Date.parse(d.event_date + 'T00:00:00Z')) || new Date(d.event_date + 'T00:00:00Z').toISOString().slice(0, 10) !== d.event_date)) return 'Choose a valid date, or leave it blank for now.';
    if (d.event_time && !time(d.event_time)) return 'Choose a valid time, or leave it blank for now.';
  }
  if (step === 2 && d.participants && attendance(d.participants) === null) return 'Enter a whole number from 1 to 100,000, or leave it blank.';
  if (step === 3 && !integer(d.total, 1, 200)) return 'Choose from 1 to 200 tables.';
  if (step === 4 && !integer(d.sponsored, 0, Number(d.total))) return `Choose from 0 to ${Number(d.total)} advertising tables.`;
  if (step === 5 && !integer(d.premium, 0, Number(d.sponsored))) return `Choose from 0 to ${Number(d.sponsored)} premium tables.`;
  if (step === 6 && Number(d.sponsored) > 0 && !price(d.center_price)) return 'Enter a price from $1 to $100,000, with no more than two decimal places.';
  if (step === 7 && Number(d.premium) > 0 && !price(d.seat_price)) return 'Enter a price from $1 to $100,000, with no more than two decimal places.';
  if (step === 8 && !integer(d.helpers, 0, 12)) return 'Choose from 0 to 12 helpers. You can invite them later.';
  return '';
}
function totals(d) {
  const center = Math.round(Number(d.center_price) * 100), seat = Math.round(Number(d.seat_price) * 100);
  return { centers: Number(d.sponsored) * center, seats: Number(d.premium) * 10 * seat, perPremium: center + 10 * seat, gross: Number(d.sponsored) * center + Number(d.premium) * 10 * seat,
    recommended: Number(d.sponsored) * 199900 + Number(d.premium) * 299000 };
}
module.exports = app => {
  const { db, sec, ui, access, fail, render, redirect, send } = app;
  const { esc, money, form, field, button, linkBtn } = ui;
  app.welcomeTime = time; app.welcomeAttendance = attendance; app.welcomeTimeLabel = timeLabel;
  app.practiceButton = () => `<section class="card"><h2>Try the welcome experience</h2><p class="muted">Walk through the same screens your manager and salespeople will see. Practice records stay separate from real events.</p>${linkBtn('/practice', 'Try the welcome experience', { kind: 'soft', ic: 'eye' })}</section>`;
  const finishForm = ctx => form(ctx, '/welcome/finish', button('Open my dashboard'), { cls: 'stack' });
  async function draft(ctx) {
    return db.one('SELECT * FROM welcome_drafts WHERE user_id=$1', [ctx.user.id]);
  }
  async function existingTables(w) {
    return w.event_id && !!(await db.one('SELECT 1 FROM tables WHERE event_id=$1 LIMIT 1', [w.event_id]));
  }
  async function initial(ctx, w) {
    const e = w.event_id ? await access.event(ctx.user, w.event_id) : null;
    return { name: e?.name || 'Poker Night', event_date: ui.dateOnly(e?.event_date), event_time: String(e?.event_time || '').slice(0,5), participants: e?.participants || '', total: '4', sponsored: '4', premium: '4', center_price: '1999', seat_price: '299', helpers: '0', ...w.data };
  }
  function examples() {
    const pos = kind => [...(kind === 'platinum' ? Array.from({ length: 10 }, (_,i) => ({ code: 'P' + (i + 1), status: 'available', asking_cents: 29900 })) : []), { code: 'CENTER', status: 'available', asking_cents: 199900 }];
    return `<details><summary class="tap">Show me the table options</summary><div class="grid2"><div><h3>Sponsored table</h3>${ui.tableSVG(pos('center'), 'center', { small: true })}<p>One advertisement in the center.</p></div><div><h3>Premium sponsored table (Platinum)</h3>${ui.tableSVG(pos('platinum'), 'platinum', { small: true })}<p>One center advertisement plus 10 smaller advertisements, one in front of each seat.</p></div></div><p class="hint">More advertising spaces give your charity more opportunities to raise money. Buying an advertisement does not automatically include event admission.</p></details>`;
  }
  function summary(d) {
    const n = totals(d);
    return `<ul class="rows"><li class="row"><span><strong>${esc(d.name)}</strong><small>${d.event_date ? esc(ui.fmtDate(d.event_date)) : 'Date to be decided'}${d.event_time ? ' · ' + esc(timeLabel(d.event_time)) + ' Arizona time' : ''}</small></span></li><li class="row"><span>Approximately ${d.participants ? esc(d.participants) : 'an undecided number of'} participants</span></li><li class="row"><span>${esc(d.total)} total tables: ${Number(d.total) - Number(d.sponsored)} without advertising, ${Number(d.sponsored) - Number(d.premium)} center only, ${esc(d.premium)} premium</span></li><li class="row"><span>${esc(d.sponsored)} centers at ${money(Math.round(Number(d.center_price) * 100))} each</span><strong>${money(n.centers)}</strong></li><li class="row"><span>${Number(d.premium) * 10} seat advertisements at ${money(Math.round(Number(d.seat_price) * 100))} each</span><strong>${money(n.seats)}</strong></li></ul><h2>Potential advertising revenue: ${money(n.gross)}</h2><p class="hint">If every advertising space sells at these prices, before expenses. This is a possibility, not a promise.</p><p>${esc(d.helpers)} helpers planned. Invite them now or later from Team.</p>`;
  }
  function wizard(ctx, w, d, step, error = '') {
    let inputs = '', help = '';
    const num = (label, key, max, min = 0) => field(label, key, { type: 'number', value: d[key], required: true, attrs: `min="${min}" max="${max}" step="1" inputmode="numeric"` });
    if (step === 1) inputs = field('Event name', 'name', { value: d.name, required: true, attrs: 'maxlength="120"' }) + field('Date', 'event_date', { type: 'date', value: d.event_date, hint: 'Not sure yet? Leave it blank.' }) + field('Time (Arizona)', 'event_time', { type: 'time', value: d.event_time, hint: 'You can add this later.' });
    if (step === 2) inputs = field('Approximate participants', 'participants', { type: 'number', value: d.participants, attrs: 'min="1" max="100000" step="1" inputmode="numeric"', hint: 'A rough estimate is fine. Leave this blank if you do not know yet.' });
    if (step === 3) { inputs = num('Total poker tables', 'total', 200, 1); help = 'Include every poker table, with or without advertising. You can add more tables later.'; }
    if (step === 4) { inputs = num('Tables with advertising', 'sponsored', d.total); help = `Out of your ${d.total} tables, how many should offer advertising? The rest will have no advertising.`; }
    if (step === 5) { inputs = Number(d.sponsored) ? num('Premium tables', 'premium', d.sponsored) : '<p>You chose no advertising tables. Continue to finish your setup.</p>'; help = `Of your ${d.sponsored} advertising tables, how many should have a center plus 10 seat advertisements? The rest will have a center advertisement only.`; if (!Number(d.sponsored)) inputs += '<input type="hidden" name="premium" value="0">'; }
    if (step === 6 || step === 7) {
      const center = step === 6, quantity = center ? Number(d.sponsored) : Number(d.premium) * 10, key = center ? 'center_price' : 'seat_price', rec = center ? 1999 : 299;
      help = center ? 'This is the price for one full center advertisement. It applies to both center-only and premium tables.' : 'Each premium table has 10 seat advertising spaces. This is the price for one space.';
      inputs = quantity ? `<p>Recommended price: <strong>${money(rec * 100)}</strong></p>${field(center ? 'Your price per center ($)' : 'Your price per seat advertisement ($)', key, { type: 'number', value: d[key], required: true, attrs: 'min="1" max="100000" step="0.01" inputmode="decimal" data-welcome-price' })}<div data-welcome-calculation data-quantity="${quantity}" data-premium="${Number(d.premium)}" data-center="${Number(d.center_price)}" data-price-kind="${center ? 'center' : 'seat'}" aria-live="polite"><p>Your price could bring in <strong data-price-total>${money(Math.round(Number(d[key]) * 100) * quantity)}</strong> from ${quantity} ${center ? 'center' : 'seat'} advertisements.</p>${center ? '' : `<p>Seat advertisements per premium table: <strong data-price-per-table>${money(Math.round(Number(d.seat_price) * 100) * 10)}</strong></p><p>Center plus seats per premium table: <strong data-price-full-table>${money(totals(d).perPremium)}</strong></p>`}</div><p class="muted">At our recommended price: ${money(rec * 100 * quantity)}${center ? '' : ' from seat advertisements'}.</p><p class="hint">If every space sells, before expenses. You can change prices or offer discounts later. Existing sales keep their agreed price.</p>` : '<p>You have no ' + (center ? 'center' : 'seat') + ' advertisements to price. Continue when ready.</p>';
    }
    if (step === 8) { inputs = num('Helpers', 'helpers', 12); help = 'Choose up to 12 people to help you sell advertising. You can also sell on your own. From Team, enter each helper’s email, copy their personal invitation link and text it to them. They open it and create their own account. Invite them after setup, whenever you are ready.'; }
    if (step === 9) inputs = summary(d) + app.setupCharges(d);
    const body = `<div class="welcome-flow" style="max-width:680px;margin:0 auto"><section class="card"><p class="eyebrow">Event setup · Step ${step} of 9</p><progress max="9" value="${step}" aria-label="Event setup progress" style="width:100%;accent-color:var(--brand)"></progress><h1>${TITLES[step]}</h1>${help ? `<p class="muted">${esc(help)}</p>` : ''}${step === 4 || step === 5 ? examples() : ''}${error ? `<p class="alert" role="alert">${esc(error)}</p>` : ''}${form(ctx, '/welcome/step', `<input type="hidden" name="step" value="${step}"><input type="hidden" name="revision" value="${w.revision}">${inputs}<p class="hint" data-welcome-save role="status">Your progress is saved when you continue. You can finish later.</p><div class="two">${step > 1 ? `<a class="btn btn-soft" data-welcome-back href="/welcome?step=${step - 1}">Back</a>` : ''}${button(step === 9 ? 'Open my dashboard' : 'Continue')}</div>`, { cls: 'stack welcome-form' })}</section></div>`;
    // Focus the choice, not dashboard navigation, before setup is finished.
    const banner = ctx.practice ? `<section class="card"><strong>Practice mode</strong><p>Test records only.</p><div class="two">${form(ctx, '/practice/start', '<input type="hidden" name="role" value="manager">' + button('Start over', { kind: 'soft' }))}${form(ctx, '/practice/exit', button('Return to my dashboard', { kind: 'soft' }))}</div></section>` : '';
    const flash = ctx.flash?.text ? `<p class="alert" role="alert">${esc(ctx.flash.text)}</p>` : '';
    send(ctx, error ? 400 : 200, ui.page({ title: 'Set up your event', theme: ctx.charity?.brand_color, body: `<main id="main" class="content" style="max-width:760px;margin:auto">${banner}<p class="eyebrow">${esc(ctx.charity?.name || 'Your charity')}</p>${flash}${body}</main>` }));
  }
  app.get('/welcome', async ctx => {
    const w = await draft(ctx);
    if (!w || w.completed_at) return redirect(ctx, '/install');
    if (w.event_id) await app.useEvent(ctx, w.event_id);
    if (ctx.user.role === 'sales') {
      const step = Math.max(1, Math.min(3, Number(ctx.url.searchParams.get('step')) || w.step));
      const content = [null,
        ['Welcome to your team', 'You’ll help your charity find businesses and families who want to buy advertising. Your dashboard shows your personal goal, team progress and a ready-to-share sponsorship message. Each person uses their own account, so your sales stay under your name.'],
        ['Selling an advertisement is simple', 'Open Tables, choose a table, then tap an available advertising space. Add the sponsor’s details and the agreed price. A price below the asking price goes to your manager for approval.'],
        ['Keep track of your next step', 'Use Sponsors to save people you want to contact. Use My list for your follow-ups. After a sale, you can share a private link so the sponsor can upload their logo. Your manager can help if you get stuck.']][step];
      return render(ctx, { title: 'Welcome to your team', body: `<div style="max-width:680px;margin:auto"><section class="card"><p class="eyebrow">Getting started · Step ${step} of 3</p><h1>${content[0]}</h1><p>${esc(content[1])}</p>${ctx.event ? `<p class="hint">${esc(ctx.charity?.name)} · ${esc(ctx.event.name)}</p>` : ''}${form(ctx, '/welcome/sales', `<input type="hidden" name="step" value="${step}"><div class="two">${step > 1 ? linkBtn('/welcome?step=' + (step - 1), 'Back', { kind: 'soft' }) : ''}${button(step === 3 ? 'Open my dashboard' : 'Continue')}</div>`, { cls: 'stack' })}</section></div>` });
    }
    if (ctx.user.role !== 'manager') return redirect(ctx, '/');
    if (await existingTables(w)) return render(ctx, { title: 'Welcome', body: `<section class="card"><h1>Your event is already set up</h1><p>Your existing tables, prices and sales are ready in your dashboard. They will stay as they are.</p><p>Use Tables to see advertising spaces. Use Team to create a personal invitation link for each helper, up to 12. Copy the link and text it to them.</p><p>You can adjust asking prices for unsold spaces later. Existing sales keep their agreed prices.</p>${finishForm(ctx)}</section>` });
    const requested = Number(ctx.url.searchParams.get('step'));
    const step = Number.isInteger(requested) && requested > 0 ? Math.min(9, requested) : w.step;
    const data = await initial(ctx, w), target = Math.min(step, w.step);
    for (let previous = 1; previous < target; previous++) {
      const error = validate(data, previous);
      if (error) return wizard(ctx, w, data, previous, error);
    }
    wizard(ctx, w, data, target);
  });
  async function save(ctx, auto) {
    const f = ctx.form, step = Number(f.step);
    if (!Number.isInteger(step) || step < 1 || step > 9) fail(400, 'Please reopen your welcome screen.');
    const out = await db.tx(async t => {
      const w = await t.one('SELECT * FROM welcome_drafts WHERE user_id=$1 FOR UPDATE', [ctx.user.id]);
      if (!w || w.completed_at || ctx.user.role !== 'manager') fail(400, 'Your welcome setup is already finished.');
      if (Number(f.revision) !== w.revision) fail(409, 'Your setup changed in another tab. Refresh this page to see the latest saved answers.');
      if (step > w.step) fail(400, 'Please finish the current step first.');
      const d = await initial(ctx, w);
      for (const k of KEYS[step]) if (k in f) d[k] = String(f[k]).trim().slice(0, 120);
      // A smaller total cannot leave hidden advertising counts above the new total.
      if (step === 3 && integer(d.total, 1, 200)) { d.sponsored = String(Math.min(Number(d.sponsored), Number(d.total))); d.premium = String(Math.min(Number(d.premium), Number(d.sponsored))); }
      if (step === 4 && integer(d.sponsored, 0, 200)) d.premium = String(Math.min(Number(d.premium), Number(d.sponsored)));
      if (!auto) {
        const error = validate(d, step);
        if (error) return { w, d, error };
      }
      if (step === 9 && !auto) {
        for (let s = 1; s <= 8; s++) { const error = validate(d, s); if (error) return { w, d, error, step: s }; }
        // Commit event + tables once. Retrying after a lost response cannot duplicate tables.
        let eid = w.event_id;
        if (eid) {
          const e = await t.one('SELECT * FROM events WHERE id=$1 FOR UPDATE', [eid]);
          if (!e || e.charity_id !== ctx.user.charity_id) fail(403, 'This event is not available.');
          if (await t.one('SELECT 1 FROM tables WHERE event_id=$1 LIMIT 1', [eid])) fail(409, 'Tables were added while you were setting up. Reopen Welcome to review the existing event.');
          await t.q('UPDATE events SET name=$1,event_date=$2,event_time=$3,participants=$4,planned_helpers=$5 WHERE id=$6', [d.name, d.event_date || null, time(d.event_time), attendance(d.participants), Number(d.helpers), eid]);
        } else {
          eid = db.uid();
          await t.q('INSERT INTO events(id,charity_id,name,event_date,event_time,participants,planned_helpers) VALUES($1,$2,$3,$4,$5,$6,$7)', [eid, ctx.user.charity_id, d.name, d.event_date || null, time(d.event_time), attendance(d.participants), Number(d.helpers)]);
        }
        for (let i = 0; i < Number(d.total); i++) {
          const id = db.uid(), kind = i < Number(d.premium) ? 'platinum' : i < Number(d.sponsored) ? 'center' : 'standard';
          await t.q('INSERT INTO tables(id,event_id,label,kind) VALUES($1,$2,$3,$4)', [id, eid, 'Table ' + (i + 1), kind]);
          const codes = kind === 'standard' ? [] : [...(kind === 'platinum' ? Array.from({ length: 10 }, (_, j) => 'P' + (j + 1)) : []), 'CENTER'];
          for (const code of codes) await t.q('INSERT INTO positions(id,table_id,code,asking_cents) VALUES($1,$2,$3,$4)', [db.uid(), id, code, Math.round(Number(code === 'CENTER' ? d.center_price : d.seat_price) * 100)]);
        }
        await t.q('UPDATE welcome_drafts SET event_id=$1,data=$2,completed_at=now(),revision=revision+1,updated_at=now() WHERE user_id=$3', [eid, d, ctx.user.id]);
        return { eid, done: true };
      }
      const next = auto ? w.step : Math.max(w.step, Math.min(step + 1, 9));
      await t.q('UPDATE welcome_drafts SET data=$1,step=$2,revision=revision+1,updated_at=now() WHERE user_id=$3', [d, next, ctx.user.id]);
      return { revision: w.revision + 1, next: step + 1 };
    });
    if (out.error) return wizard(ctx, out.w, out.d, out.step || step, out.error);
    if (auto) return send(ctx, 200, JSON.stringify({ revision: out.revision }), { 'Content-Type': 'application/json; charset=utf-8' });
    if (out.done) {
      ctx.setCookies.push(`ev=${out.eid}; Path=/; Secure; SameSite=Lax; HttpOnly; Max-Age=31536000`);
      return redirect(ctx, '/', 'Your event is ready. Invite your helpers from Team whenever you are ready.');
    }
    redirect(ctx, '/welcome?step=' + out.next);
  }
  app.post('/welcome/save', ctx => save(ctx, true));
  app.post('/welcome/step', async ctx => {
    const w = await draft(ctx);
    if (w?.completed_at) return redirect(ctx, '/'); // safe replay after a completed final save
    return save(ctx, false);
  });
  app.post('/welcome/sales', async ctx => {
    if (ctx.user.role !== 'sales') fail(403, 'Only salespeople use this welcome screen.');
    const s = Number(ctx.form.step), w = await draft(ctx);
    if (!w || w.completed_at) return redirect(ctx, '/');
    if (!Number.isInteger(s) || s < 1 || s > 3 || s > w.step) fail(400, 'Please continue from your saved welcome screen.');
    await db.q('UPDATE welcome_drafts SET step=greatest(step,$1),completed_at=CASE WHEN $2 THEN now() ELSE completed_at END WHERE user_id=$3', [Math.min(s + 1, 3), s === 3, ctx.user.id]);
    redirect(ctx, s === 3 ? '/' : '/welcome?step=' + (s + 1));
  });
  app.post('/welcome/finish', async ctx => {
    const w = await draft(ctx);
    if (ctx.user.role !== 'manager' || !w || !(await existingTables(w))) fail(400, 'Please finish setting up your event first.');
    await db.q('UPDATE welcome_drafts SET completed_at=now() WHERE user_id=$1', [ctx.user.id]);
    redirect(ctx, '/');
  });

  // Practice uses separate charities, users, events and a separate cookie. Real data is never reused.
  app.get('/practice', async ctx => {
    access.needCactus(ctx.user);
    render(ctx, { title: 'Try the welcome experience', back: '/', body: `<section class="card"><h1>Try the welcome experience</h1><p>Choose a role. You’ll start with the same invitation and welcome screens that person will see.</p><p class="hint">Use made-up details and a practice password. Each try gets a fresh practice event. Your real account stays signed in.</p><details><summary class="tap">Have someone test it</summary><p>Create a fresh practice invitation, then copy its link and send it to your tester. They should use made-up details and a practice password.</p><ol><li>Join and complete the welcome screens without coaching.</li><li>Find their goal and the team’s progress.</li><li>Add a sponsor and record a practice sale.</li><li>Find the sponsorship message and logo upload link.</li><li>As manager, set a helper’s goal and download the event report.</li></ol><p>Ask: Where did you hesitate? What did you expect to happen? Nothing here changes a real event.</p></details><div class="two">${['manager','sales'].map(role => form(ctx, '/practice/start', `<input type="hidden" name="role" value="${role}">` + button(role === 'manager' ? 'Try as manager' : 'Try as salesperson'))).join('')}</div></section>` });
  });
  app.post('/practice/start', async ctx => {
    if (ctx.user.role !== 'cactus' && !ctx.practice) fail(403, 'Only Cactus can start a practice event.');
    const owner = ctx.practice ? ctx.user.practice_owner_id : ctx.user.id;
    if (!owner) fail(403, 'Practice is not available.');
    if (sec.limited('practice:' + owner, 30, 3600000)) fail(429, 'You have started several practice events. Please try again later.');
    const role = ctx.form.role === 'sales' ? 'sales' : 'manager', cid = db.uid(), eid = db.uid(), token = sec.token();
    await db.tx(async t => {
      await t.q("INSERT INTO charities(id,name,slug,is_demo,is_practice,practice_owner_id,brand_color) VALUES($1,'Practice Charity',$2,true,true,$3,'#166546')", [cid, 'practice-' + cid, owner]);
      await t.q("INSERT INTO events(id,charity_id,name) VALUES($1,$2,'Practice Poker Night')", [eid, cid]);
      if (role === 'sales') {
        for (let n = 0; n < 4; n++) {
          const tid = db.uid(); await t.q("INSERT INTO tables(id,event_id,label,kind) VALUES($1,$2,$3,'platinum')", [tid, eid, 'Table ' + (n + 1)]);
          for (const code of ['CENTER', ...Array.from({ length: 10 }, (_,i) => 'P' + (i + 1))]) await t.q('INSERT INTO positions(id,table_id,code,asking_cents) VALUES($1,$2,$3,$4)', [db.uid(), tid, code, code === 'CENTER' ? 199900 : 29900]);
        }
      }
      if (role === 'sales') await app.seedPracticeTeam(t, eid, cid);
      await t.q("INSERT INTO account_links(id,token_hash,kind,email,charity_id,role,created_by,event_id,expires_at) VALUES($1,$2,'invite',$3,$4,$5,$6,$7,now()+interval '14 days')", [db.uid(), sec.digest(token), role + '.' + cid + '@practice.cactuspoker.invalid', cid, role, owner, eid]);
    });
    redirect(ctx, '/join?token=' + token);
  });
  app.post('/practice/exit', async ctx => {
    ctx.setCookies.push('practice_sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0', 'practice_ev=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    redirect(ctx, '/');
  });
};
module.exports.validate = validate;
module.exports.totals = totals;
