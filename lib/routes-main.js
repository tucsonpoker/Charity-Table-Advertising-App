'use strict';
// Dashboard, event switching, profile, tables and the live table view.
module.exports = (app) => {
  const { db, sec, ui, access, fail, render, redirect, binary } = app;
  const { esc, icon, money, form, field, button, linkBtn, pill, empty, avatar } = ui;

  const GREEN = 'linear-gradient(90deg,#14b85a,#5de08f)';
  const bar = (p, h = 14) => `<div style="height:${h}px;background:#e2f6ea;border-radius:99px;overflow:hidden" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${p}% secured"><div style="width:${p}%;height:100%;background:${GREEN};border-radius:99px"></div></div>`;
  const pctOf = (a, b) => (Number(b) ? Math.min(100, Math.round((Number(a) / Number(b)) * 100)) : 0);

  async function eventStats(eventId) {
    return db.one(`SELECT count(p.id)::int spaces,
      count(p.id) FILTER (WHERE p.status='sold')::int sold,
      count(p.id) FILTER (WHERE p.status='pending')::int pending,
      coalesce(sum(p.agreed_cents) FILTER (WHERE p.status='sold'),0)::bigint raised,
      coalesce(sum(p.asking_cents) FILTER (WHERE p.status<>'sold'),0)::bigint unsold,
      coalesce(sum(p.asking_cents) FILTER (WHERE p.status='available'),0)::bigint avail,
      coalesce(sum(p.asking_cents),0)::bigint potential,
      count(p.id) FILTER (WHERE p.status='sold' AND p.artwork_status<>'approved')::int art_open,
      count(DISTINCT t.id)::int tables
      FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=$1`, [eventId]);
  }
  app.eventStats = eventStats;
  const daysUntil = (d) => (d ? Math.ceil((new Date(ui.dateOnly(d) + 'T23:59:59-07:00') - Date.now()) / 864e5) : null);

  function noEvent(ctx) {
    const u = ctx.user;
    if (u.role === 'cactus') return render(ctx, { title: 'Welcome', active: '/', body: `<section class="hero"><p class="eyebrow">Welcome to Cactus</p><h1>Let’s set up your first charity.</h1><p>Add the charity’s name and logo, then create their event. Their lead will see a branded app from the very first visit.</p>${linkBtn('/admin', 'Set up a charity', { ic: 'plus' })}</section>` });
    if (u.role === 'manager') return render(ctx, { title: 'Create your event', active: '/', body: `<section class="card"><h1>Create your event</h1><p class="muted">Start with the name and date. You can add tables next.</p>${form(ctx, '/events/new', field('Event name', 'name', { required: true, value: 'Poker Night' }) + field('Event date', 'event_date', { type: 'date' }) + field('Sales & artwork deadline', 'deadline', { type: 'date', hint: 'A soft deadline. Late sales are still allowed and flagged for Cactus.' }) + button('Create event', { ic: 'plus' }), { cls: 'stack' })}</section>` });
    return render(ctx, { title: 'Almost there', active: '/', body: empty('You’re on the team', 'Your charity lead hasn’t added you to an event yet. Once they do, it will show up here automatically.') });
  }

  // ---------- Cactus portfolio: every charity at a glance ----------
  async function portfolio(ctx) {
    const rows = await db.all(`SELECT c.id,c.name,c.is_demo,(c.logo_data IS NOT NULL) has_logo,
        e.id event_id,e.name event_name,e.event_date,e.deadline,
        coalesce(st.tables,0)::int tables,coalesce(st.spaces,0)::int spaces,coalesce(st.sold,0)::int sold,
        coalesce(st.raised,0)::bigint raised,coalesce(st.potential,0)::bigint potential,
        coalesce(st.approvals,0)::int approvals,coalesce(st.proofs,0)::int proofs,coalesce(st.art_review,0)::int art_review
      FROM charities c
      LEFT JOIN LATERAL (SELECT x.id,x.name,x.event_date,x.deadline FROM events x WHERE x.charity_id=c.id ORDER BY x.event_date DESC NULLS LAST LIMIT 1) e ON true
      LEFT JOIN LATERAL (SELECT count(DISTINCT t.id) tables,count(p.id) spaces,
          count(p.id) FILTER (WHERE p.status='sold') sold,
          coalesce(sum(p.agreed_cents) FILTER (WHERE p.status='sold'),0) raised,
          coalesce(sum(p.asking_cents),0) potential,
          count(p.id) FILTER (WHERE p.needs_approval AND p.status='pending') approvals,
          count(DISTINCT t.id) FILTER (WHERE t.stage='proof') proofs,
          count(p.id) FILTER (WHERE p.artwork_status='submitted') art_review
        FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=e.id) st ON true
      WHERE NOT c.is_practice ORDER BY c.is_demo,c.name`);
    const real = rows.filter((r) => !r.is_demo);
    const sum = (k) => real.reduce((a, r) => a + Number(r[k]), 0);
    const raised = sum('raised'), potential = sum('potential'), sold = sum('sold'), spaces = sum('spaces'), tables = sum('tables');
    const attOf = (r) => [!r.event_id && 'Create an event', r.event_id && !r.spaces && 'Add advertising tables', r.approvals && `${r.approvals} price ${r.approvals === 1 ? 'approval' : 'approvals'} waiting`, r.proofs && `${r.proofs} ${r.proofs === 1 ? 'proof' : 'proofs'} ready`, r.art_review && `${r.art_review} artwork to review`, r.missing_art && `${r.missing_art} missing artwork`, r.payments && `${r.payments} payment records incomplete`].filter(Boolean);
    const openBtn = (r, kind) => (r.event_id ? form(ctx, '/switch-event', `<input type="hidden" name="event_id" value="${esc(r.event_id)}">` + button('Open', { kind, attrs: 'style="min-height:38px"' }), { cls: 'inline' }) : '');
    const outstanding = await db.all(`SELECT e.id event_id,e.name event_name,c.name,
      count(p.id) FILTER (WHERE p.needs_approval AND p.status='pending')::int approvals,
      count(DISTINCT t.id) FILTER (WHERE t.stage='proof')::int proofs,
      count(p.id) FILTER (WHERE p.artwork_status='submitted')::int art_review,
      count(p.id) FILTER (WHERE p.status='sold' AND p.artwork_status IN ('needed','correction'))::int missing_art,
      count(p.id) FILTER (WHERE p.status='sold' AND p.paid_cents<p.agreed_cents)::int payments,
      count(p.id)::int spaces
      FROM events e JOIN charities c ON c.id=e.charity_id LEFT JOIN tables t ON t.event_id=e.id LEFT JOIN positions p ON p.table_id=t.id
      WHERE NOT c.is_practice GROUP BY e.id,c.id ORDER BY c.name,e.event_date NULLS LAST`);
    const needs = outstanding.filter((r) => r.approvals || r.proofs || r.art_review || r.missing_art || r.payments || !r.spaces);
    const attention = needs.length ? `<section class="card attention"><h2>Needs your attention</h2><ul class="rows">${needs.map((r) => `<li class="row">${icon('bell', 'ic-warn')}<span><strong>${esc(r.name)}</strong><small>${esc(r.event_name)} · ${esc([!r.spaces && 'Add advertising tables', r.approvals && `${r.approvals} price approvals`, r.proofs && `${r.proofs} proofs ready`, r.art_review && `${r.art_review} artwork to review`, r.missing_art && `${r.missing_art} missing artwork`, r.payments && `${r.payments} payment records incomplete`].filter(Boolean).join(' · '))}</small></span>${openBtn(r, 'soft')}</li>`).join('')}</ul></section>` : '';
    const card = (r) => {
      const rs = Number(r.raised), pot = Number(r.potential), pct = pctOf(rs, pot), days = daysUntil(r.deadline), att = attOf(r);
      const logo = r.has_logo ? `<img class="av av-sm" src="/logo/${esc(r.id)}" alt="">` : `<span class="av av-sm">${esc(r.name[0])}</span>`;
      return `<article class="card rise" style="margin:0">
        <div class="row" style="padding:0 0 10px;min-height:0;align-items:flex-start">${logo}<span><strong style="white-space:normal">${esc(r.name)}</strong><small>${r.event_id ? esc(r.event_name) + (r.event_date ? ' · ' + esc(ui.fmtDate(r.event_date, { month: 'short', day: 'numeric' })) : '') : 'No event yet'}</small></span>${r.is_demo ? pill('pending', 'Demo') : ''}</div>
        <div style="font-size:2rem;font-weight:800;letter-spacing:-.03em;color:#0f9d4b;line-height:1.1;font-variant-numeric:tabular-nums">${money(rs)}</div>
        <p class="hint" style="margin:2px 0 10px">secured${pot ? ` · ${pct}% of ${money(pot)} possible` : ''}</p>
        ${bar(pct, 14)}
        <div class="tstats" style="margin:12px 0 0"><span style="--c:#14b85a">${r.sold} of ${r.spaces} spaces sold</span><span style="--c:#cfd8d2">${r.tables} ${r.tables === 1 ? 'table' : 'tables'}</span></div>
        ${days !== null ? `<p class="hint">${days < 0 ? 'Deadline has passed' : days + (days === 1 ? ' day' : ' days') + ' to deadline'}</p>` : ''}
        ${att.length ? `<p style="margin:10px 0 0;font-size:.88rem;color:var(--warn);font-weight:600">${esc(att.join(' · '))}</p>` : ''}
        <div class="row-actions" style="padding-left:0;margin-top:14px;align-items:center">${openBtn(r, 'primary')}<a class="btn btn-ghost btn-sm" style="flex:none" href="/admin/charity/${esc(r.id)}">Edit</a></div><div style="margin-top:10px">${linkBtn('/admin/charity/' + r.id + '/invite-manager' + (r.event_id ? '?event_id=' + r.event_id : ''), 'Invite charity manager', { kind: 'soft', attrs: 'style="width:100%"' })}</div></article>`;
    };
    render(ctx, { title: 'Dashboard', active: '/', body: `<section class="hero rise">
  <p class="eyebrow">All charities</p>
  <div class="hero-stats" style="margin:8px 0 14px"><div><span class="label">Sponsorships across charities</span><strong class="big" data-count="${raised}">${money(raised)}</strong></div><div><span class="label">Spaces sold</span><strong class="big">${sold}<small> / ${spaces}</small></strong></div></div>
  <div class="bar" role="progressbar" aria-valuenow="${pctOf(raised, potential)}" aria-valuemin="0" aria-valuemax="100"><span style="--w:${pctOf(raised, potential)}%"></span></div>
  <p class="bar-cap">${real.length} ${real.length === 1 ? 'charity' : 'charities'} · ${tables} ${tables === 1 ? 'table' : 'tables'} · ${pctOf(raised, potential)}% of ${money(potential)} possible</p>
</section>
<div class="quick">${linkBtn('/admin#add-charity', 'Add a charity', { ic: 'plus' })}${linkBtn('/admin', 'Accounts & settings', { kind: 'soft', ic: 'users' })}</div>
${await app.ownerActivityCard(ctx)}
${app.practiceButton(ctx)}
${attention}
${rows.length ? `<div class="tgrid">${rows.map(card).join('')}</div>` : empty('No charities yet', 'Add your first charity to get started.', linkBtn('/admin', 'Add a charity', { ic: 'plus' }))}` });
  }

  // ---------- A single charity's dashboard ----------
  async function home(ctx) {
    const u = ctx.user, e = ctx.event;
    if (!e) return noEvent(ctx);
    const s = await eventStats(e.id);
    const days = daysUntil(e.deadline);
    const pct = s.spaces ? Math.round((s.sold / s.spaces) * 100) : 0;
    const reminders = await db.all(`SELECT r.*,w.company,w.id pid FROM workspace_reminders r JOIN workspace_prospects w ON w.id=r.prospect_id WHERE r.owner_id=$1 AND w.event_id=$2 AND NOT r.done ORDER BY r.due_at LIMIT 4`, [u.id, e.id]);
    const feed = await db.all(`SELECT a.*,u.name,u.id uid,(u.photo_data IS NOT NULL) has_photo FROM activity a LEFT JOIN users u ON u.id=a.actor_id WHERE a.event_id=$1 ORDER BY a.created_at DESC LIMIT 8`, [e.id]);
    const mine = await db.one(`SELECT count(*)::int n,coalesce(sum(agreed_cents),0)::bigint c FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND p.seller_id=$2 AND p.status='sold'`, [e.id, u.id]);
    let attention = '';
    if (access.isLead(u)) {
      const a = await db.one(`SELECT
        (SELECT count(*) FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND p.needs_approval AND p.status='pending')::int approvals,
        (SELECT count(*) FROM recovery_requests r JOIN users x ON x.email=r.email WHERE NOT r.resolved AND x.charity_id=$2)::int resets,
        (SELECT count(*) FROM tables t WHERE t.event_id=$1 AND t.stage='proof')::int proofs,
        (SELECT count(*) FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND p.artwork_status='submitted')::int art_review`, [e.id, e.charity_id]);
      const items = [
        a.approvals && ['/approvals', `${a.approvals} price ${a.approvals === 1 ? 'approval' : 'approvals'} waiting`, 'bell'],
        a.proofs && ['/tables', `${a.proofs} table ${a.proofs === 1 ? 'proof' : 'proofs'} ready for your approval`, 'image'],
        a.resets && ['/team', `${a.resets} password reset ${a.resets === 1 ? 'request' : 'requests'}`, 'lock'],
        u.role === 'cactus' && a.art_review && ['/artwork', `${a.art_review} artwork ${a.art_review === 1 ? 'file' : 'files'} to review`, 'image'],
      ].filter(Boolean);
      if (items.length) attention = `<section class="card attention"><h2>Needs your attention</h2><ul class="rows">${items.map(([h, t, i]) => `<li><a class="row" href="${h}">${icon(i, 'ic-accent')}<span>${esc(t)}</span>${icon('chev')}</a></li>`).join('')}</ul></section>`;
    }
    let setup = '';
    if (access.isLead(u)) {
      const team = await db.one(`SELECT
        (SELECT count(*) FROM event_members m JOIN users u ON u.id=m.user_id WHERE m.event_id=$1 AND u.active AND u.role='sales')::int volunteers,
        (SELECT count(*) FROM account_links WHERE event_id=$1 AND kind='invite' AND role='sales' AND used_at IS NULL AND (expires_at IS NULL OR expires_at>now()))::int invited,
        (SELECT count(*) FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND t.stage='open' AND p.status='available')::int available`, [e.id]);
      const eventComplete = !!e.event_date;
      const teamStarted = team.volunteers + team.invited > 0;
      const done = Number(eventComplete) + Number(s.spaces > 0) + Number(teamStarted);
      const steps = [
        [eventComplete, '/event', 'Event details', eventComplete ? 'Date set. A sales deadline is optional.' : 'Add a date when known. A sales deadline is optional.'],
        [s.spaces > 0, s.spaces ? '/tables' : '/tables/new', 'Advertising tables', s.spaces ? `${s.tables} tables added` : 'Add tables to create spaces to sell'],
        [teamStarted, '/team', 'Invite volunteers', teamStarted ? `${team.volunteers} active · ${team.invited} invited` : 'Optional: you can also sell on your own'],
      ];
      setup = `<section class="card"><h2>${team.available ? 'Ready to sell' : s.spaces ? 'No spaces available to sell' : 'Get ready to sell'} · ${done} of 3 setup steps</h2><p class="hint">${team.available ? `${team.available} advertising spaces are available. You can start selling now.` : s.spaces ? 'Existing spaces are reserved, sold or locked for production. Check Tables before adding more.' : 'Your event is created. Add advertising tables next. Dates and volunteers can be added later.'}</p><ul class="rows">${steps.map(([complete, href, title, hint]) => `<li><a class="row" href="${href}">${icon(complete ? 'check' : 'chev', complete ? 'ic-accent' : '')}<span><strong>${complete ? 'Done: ' : ''}${title}</strong><small>${esc(hint)}</small></span></a></li>`).join('')}</ul></section>`;
    }
    let moneyCard = '';
    if (access.isLead(u)) {
      const tbl = await db.all(`SELECT t.label,coalesce(sum(p.agreed_cents) FILTER (WHERE p.status='sold'),0)::bigint raised,coalesce(sum(p.asking_cents),0)::bigint potential FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=$1 GROUP BY t.id`, [e.id]);
      tbl.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
      const mp = pctOf(s.raised, s.potential);
      moneyCard = `<section class="card money rise"><div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px"><h2 style="margin:0">Money by table</h2><strong style="color:#0f9d4b;font-variant-numeric:tabular-nums">${mp}% secured</strong></div>
        <p class="muted small" style="margin:6px 0 12px">${money(s.raised)} of ${money(s.potential)} possible · ${money(s.unsold)} still to raise</p>
        ${bar(mp, 12)}
        ${tbl.length ? `<h3 style="margin-top:18px">By table</h3>${tbl.map((t) => `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:.9rem;margin-bottom:4px"><strong>${esc(t.label)}</strong><span>${money(t.raised)}</span></div>${bar(pctOf(t.raised, t.potential), 10)}</div>`).join('')}` : ''}
        <p class="hint">Only charity leads and Cactus see this.</p>${await app.financePanel(ctx)}</section>`;
    }
    const firstName = u.name.split(' ')[0];
    const allLink = u.role === 'cactus' && !ctx.realUser ? `<a class="tap" href="/">← All charities</a>` : '';
    const body = `${allLink}
<section class="hero rise">
  <div class="hero-top"><div><p class="eyebrow">Hi, ${esc(firstName)}</p><h1>${esc(e.name)}</h1><p class="hero-sub">${e.event_date ? esc(ui.fmtDate(e.event_date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })) : 'Date to be announced'}${e.event_time ? ' · ' + esc(app.welcomeTimeLabel(e.event_time)) + ' Arizona time' : ''}${e.venue ? ' · ' + esc(e.venue) : ''}</p></div>
  ${days !== null ? `<div class="count" ${days < 0 ? 'data-late' : ''}><strong>${days < 0 ? 'Past' : days}</strong><span>${days < 0 ? 'deadline' : days === 1 ? 'day left' : 'days left'}</span><small>Deadline ${esc(ui.fmtDate(e.deadline, { month: 'short', day: 'numeric' }))}</small></div>` : ''}</div>
  <div class="hero-stats">
    <div><span class="label">Sponsorships secured</span><strong class="big" data-count="${Number(s.raised)}">${money(s.raised)}</strong></div>
    <div><span class="label">Spaces sold</span><strong class="big">${s.sold}<small> / ${s.spaces}</small></strong></div>
  </div>
  <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${pct}% of spaces sold"><span style="--w:${pct}%"></span></div>
  <p class="bar-cap">${pct}% of spaces sold${s.pending ? ` · ${s.pending} reserved` : ''}${access.isLead(u) ? '' : ` · ${money(s.avail)} still available`}</p>
</section>
<div class="quick">
  ${linkBtn('/tables?sell=1', 'Sell a sponsorship', { ic: 'table' })}
  ${linkBtn('/sponsors/new', 'Add sponsor lead', { kind: 'soft', ic: 'plus' })}
</div>
${ctx.user.role === 'cactus' && !ctx.realUser ? app.practiceButton(ctx) : ''}
${await app.teamDashboard(ctx, s)}
${setup}
${attention}
${moneyCard}
<div class="grid2">
<section class="card"><div class="card-h"><h2>My follow-ups</h2><a href="/my">See all</a></div>
  ${reminders.length ? `<ul class="rows">${reminders.map((r) => `<li><a class="row" href="/sponsors/${esc(r.pid)}">${icon('bell', new Date(r.due_at) < new Date() ? 'ic-warn' : 'ic-accent')}<span><strong>${esc(r.title)}</strong><small>${esc(r.company)} · ${esc(ui.fmtWhen(r.due_at))}</small></span>${icon('chev')}</a></li>`).join('')}</ul>` : `<p class="muted">No follow-ups scheduled. Add one from any sponsor lead.</p>`}
  <div class="mini-stat"><span>Your sales</span><strong>${mine.n} · ${money(mine.c)}</strong></div>
</section>
<section class="card"><h2>Team activity</h2>
  ${feed.length ? `<ul class="feed">${feed.map((f) => `<li>${(f.name ? avatar({ id: f.uid, name: f.name, has_photo: f.has_photo }) : `<span class="av av-sm av-sys" aria-hidden="true">${icon('image')}</span>`)}<p>${f.name ? `<strong>${esc(f.name)}</strong> ${esc(f.text)}` : esc(feedText(f.text))}<small>${esc(ui.ago(f.created_at))}</small></p></li>`).join('')}</ul>` : `<p class="muted">Sales and new teammates will appear here.</p>`}
</section></div>`;
    render(ctx, { title: 'Dashboard', active: '/', body });
  }

  app.get('/', async (ctx) => {
    if (await db.one('SELECT 1 FROM welcome_drafts WHERE user_id=$1 AND completed_at IS NULL', [ctx.user.id])) return redirect(ctx, '/welcome');
    return ctx.user.role === 'cactus' && !ctx.realUser ? portfolio(ctx) : home(ctx);
  });
  app.get('/charity', async (ctx) => home(ctx));

  app.post('/switch-event', async (ctx) => {
    const e = await access.event(ctx.user, ctx.form.event_id);
    if (!e) fail(403, 'That event isn’t available to you.');
    ctx.setCookies.push(`ev=${e.id}; Path=/; Secure; SameSite=Lax; HttpOnly; Max-Age=31536000`);
    redirect(ctx, ctx.user.role === 'cactus' && !ctx.realUser ? '/charity' : '/');
  }, { viewAsOk: true });

  app.post('/events/new', async (ctx) => {
    access.needLead(ctx.user);
    const f = ctx.form, charityId = ctx.user.role === 'cactus' ? f.charity_id : ctx.user.charity_id;
    if (!sec.isUuid(charityId) || !(await db.one('SELECT 1 FROM charities WHERE id=$1', [charityId]))) fail(400, 'Choose a charity first.');
    const name = String(f.name || '').trim().slice(0, 120);
    if (!name) fail(400, 'Please give the event a name.');
    const d = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x : null);
    const id = db.uid();
    await db.q('INSERT INTO events(id,charity_id,name,event_date,deadline,venue) VALUES($1,$2,$3,$4,$5,$6)', [id, charityId, name, d(f.event_date), d(f.deadline), String(f.venue || '').slice(0, 120) || null]);
    ctx.setCookies.push(`ev=${id}; Path=/; Secure; SameSite=Lax; HttpOnly; Max-Age=31536000`);
    redirect(ctx, '/tables', 'Event created. Now add your tables.');
  });

  app.post('/events/edit', async (ctx) => {
    access.needLead(ctx.user);
    const e = await access.event(ctx.user, ctx.form.event_id); if (!e) fail(403, 'Not available.');
    const d = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x || '') ? x : null), f = ctx.form;
    if (f.event_time && !app.welcomeTime(f.event_time)) fail(400, 'Choose a valid event time.');
    if (f.participants && app.welcomeAttendance(f.participants) === null) fail(400, 'Enter a whole number of participants from 1 to 100,000.');
    await db.q('UPDATE events SET name=$1,event_date=$2,deadline=$3,venue=$4,event_time=$6,participants=$7 WHERE id=$5', [String(f.name || e.name).trim().slice(0, 120) || e.name, d(f.event_date), d(f.deadline), String(f.venue || '').slice(0, 120) || null, e.id, app.welcomeTime(f.event_time), app.welcomeAttendance(f.participants)]);
    redirect(ctx, '/more', 'Event details saved.');
  });

  // ---------- welcome / add to home screen ----------
  app.get('/install', async (ctx) => render(ctx, { title: 'Welcome', body: `<section class="hero rise"><p class="eyebrow">You’re in</p><h1>Welcome, ${esc(ctx.user.name.split(' ')[0])}.</h1><p class="hero-sub">Put this app on your home screen so it’s one tap away.</p></section>
    <section class="card"><h2>Add to your home screen</h2>
      <div class="install" data-install><button class="btn btn-primary" data-install-btn hidden>${icon('plus')}<span>Install app</span></button></div>
      <div class="howto"><div><h3>iPhone (Safari)</h3><ol><li>Tap the <strong>Share</strong> button ${icon('share')}</li><li>Choose <strong>Add to Home Screen</strong></li><li>Tap <strong>Add</strong></li></ol></div>
      <div><h3>Android (Chrome)</h3><ol><li>Tap the <strong>⋮</strong> menu</li><li>Choose <strong>Add to Home screen</strong> or <strong>Install app</strong></li><li>Confirm</li></ol></div></div>
      <p class="hint">Your phone asks you to confirm — the app never installs itself.</p>
      ${linkBtn('/', 'Go to my dashboard', { kind: 'soft' })}</section>` }));

  // ---------- More (mobile menu) ----------
  app.get('/more', async (ctx) => {
    const u = ctx.user;
    const items = [['/profile', 'My profile', 'users'], ['/artwork', 'Artwork', 'image'], u.role !== 'sales' && ['/team', 'Team & invitations', 'shield'], u.role !== 'sales' && ['/approvals', 'Price approvals', 'bell'], u.role !== 'sales' && ctx.event && ['/event', 'Event details & deadline', 'cal'], (u.role === 'cactus' || ctx.realUser) && ['/admin', 'Cactus admin', 'star'], ['/install', 'Add to home screen', 'phone']].filter(Boolean);
    render(ctx, { title: 'More', active: '/more', body: `<h1 class="page-h">More</h1>${ctx.events && ctx.events.length > 1 ? `<section class="card"><h2>Event</h2>${form(ctx, '/switch-event', ui.select('Working on', 'event_id', ctx.events.map((x) => [x.id, x.charity_name + ' — ' + x.name]), ctx.event?.id, { attrs: 'data-autosubmit' }) + '<noscript><button class="btn btn-soft">Switch</button></noscript>')}</section>` : ''}<section class="card"><ul class="rows">${items.map(([h, t, i]) => `<li><a class="row" href="${h}">${icon(i, 'ic-accent')}<span>${t}</span>${icon('chev')}</a></li>`).join('')}</ul></section>${form(ctx, '/logout', button('Sign out', { kind: 'ghost', ic: 'out' }))}` });
  });

  // ---------- profile ----------
  app.get('/profile', async (ctx) => {
    const u = ctx.user;
    render(ctx, { title: 'My profile', active: '/profile', body: `<h1 class="page-h">My profile</h1>
    <section class="card profile-card">${avatar(u, 'lg')}<div><h2>${esc(u.name)}</h2><p class="muted">${esc(u.email)} · ${ui.ROLE[u.role]}</p></div></section>
    <section class="card"><h2>Name & photo</h2>${form(ctx, '/profile', field('Full name', 'name', { value: u.name, required: true, attrs: 'autocomplete="name" maxlength="120"' }) + `<div class="field"><label for="pp">Profile photo <span class="opt">optional</span></label><input id="pp" type="file" name="photo" accept="image/png,image/jpeg,image/webp"></div>` + button('Save profile'), { cls: 'stack', multipart: true })}</section>
    <section class="card"><h2>Change password</h2>${form(ctx, '/profile/password', `<input type="email" name="username" value="${esc(u.email)}" autocomplete="username" aria-label="Email" hidden>` + field('Current password', 'current', { type: 'password', required: true, attrs: 'autocomplete="current-password"' }) + field('New password', 'next', { type: 'password', required: true, attrs: 'minlength="10" autocomplete="new-password"', hint: 'At least 10 characters.' }) + button('Update password', { kind: 'soft' }), { cls: 'stack' })}</section>
    ${form(ctx, '/logout', button('Sign out', { kind: 'ghost', ic: 'out' }))}` });
  });
  app.post('/profile', async (ctx) => {
    const name = String(ctx.form.name || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    if (name.length < 3) fail(400, 'Please enter your full name.');
    const photo = (ctx.files || []).find((x) => x.name === 'photo' && ['image/png', 'image/jpeg', 'image/webp'].includes(x.mime) && !x.truncated && x.data.length < 5e6);
    if (photo) await db.q('UPDATE users SET name=$1,photo_mime=$2,photo_data=$3 WHERE id=$4', [name, photo.mime, photo.data, ctx.user.id]);
    else await db.q('UPDATE users SET name=$1 WHERE id=$2', [name, ctx.user.id]);
    redirect(ctx, '/profile', 'Profile saved.');
  });
  app.post('/profile/password', async (ctx) => {
    const r = await db.one('SELECT password_hash FROM users WHERE id=$1', [ctx.user.id]);
    if (!sec.verifyPassword(String(ctx.form.current || ''), r.password_hash)) fail(400, 'Your current password wasn’t right.');
    if (String(ctx.form.next || '').length < 10) fail(400, 'Your new password needs at least 10 characters.');
    await db.q('UPDATE users SET password_hash=$1 WHERE id=$2', [sec.hashPassword(ctx.form.next), ctx.user.id]);
    await db.q('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [ctx.user.id, ctx.sid]);
    redirect(ctx, '/profile', 'Password updated. Other devices were signed out.');
  });
  app.get(/^\/photo\/([0-9a-f-]{36})$/, async (ctx) => {
    const p = await db.one('SELECT photo_mime,photo_data,charity_id FROM users WHERE id=$1', [ctx.params[0]]);
    if (!p?.photo_data || (ctx.user.role !== 'cactus' && ctx.realUser?.role !== 'cactus' && p.charity_id !== ctx.user.charity_id)) fail(404, 'No photo.');
    binary(ctx, p.photo_mime, p.photo_data);
  });

  // Older sponsor-link entries were stored as "uploaded artwork for X (via sponsor link)" with no person.
  function feedText(t) { const m = /^uploaded artwork for (.+) \(via sponsor link\)$/.exec(t || ''); return m ? `${m[1]} uploaded their artwork` : (t || '').charAt(0).toUpperCase() + (t || '').slice(1); }

  // ---------- tables ----------
  const TYPES = { platinum: 'Platinum · 10 edge spaces + center', center: 'Center only', standard: 'Standard · no sponsor spaces' };
  app.get('/tables', async (ctx) => {
    const e = ctx.event; if (!e) return noEvent(ctx);
    const u = ctx.user;
    const tables = await db.all(`SELECT t.*,count(p.id)::int spaces,count(p.id) FILTER (WHERE p.status='sold')::int sold,coalesce(sum(p.agreed_cents) FILTER (WHERE p.status='sold'),0)::bigint raised FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=$1 GROUP BY t.id ORDER BY t.created_at`, [e.id]);
    const pos = await db.all(`SELECT p.id,p.table_id,p.code,p.status,p.asking_cents,p.filler FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1`, [e.id]);
    tables.sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }));
    const selling = ctx.url.searchParams.get('sell') === '1';
    const visibleTables = selling ? tables.filter(t => t.stage === 'open' && pos.some(p => p.table_id === t.id && p.status === 'available')) : tables;
    const cards = visibleTables.map((t) => {
      const res = pos.filter((p) => p.table_id === t.id && p.status === 'pending').length;
      const open = Math.max(0, t.spaces - t.sold - res);
      const pct = (n) => (t.spaces ? (n / t.spaces) * 100 : 0).toFixed(1);
      const sub = t.kind === 'standard' ? 'Standard table' : t.kind === 'center' ? 'Center only' : `Platinum · ${t.spaces} spaces`;
      const tag = t.stage !== 'open' ? pill('locked', ui.STAGE[t.stage]) : t.spaces && t.sold === t.spaces ? pill('sold', 'Sold out') : '';
      return `<a class="tcard rise" href="/tables/${esc(t.id)}"><div class="tcard-art">${ui.tableSVG(pos.filter((p) => p.table_id === t.id), t.kind, { small: true })}</div>
        <div class="tcard-h"><div><strong>${esc(t.label)}</strong><small>${sub}</small></div><div class="amt">${money(t.raised)}<small>secured</small></div></div>
        ${t.spaces ? `<div class="tbar" aria-hidden="true"><i class="s" style="width:${pct(t.sold)}%"></i><i class="r" style="width:${pct(res)}%"></i></div>
        <div class="tstats"><span style="--c:var(--brand)">${t.sold} sold</span>${res ? `<span style="--c:#f6b93b">${res} reserved</span>` : ''}<span style="--c:#cfd8d2">${open} open</span>${tag}</div>` : tag ? `<div class="tstats">${tag}</div>` : ''}</a>`;
    }).join('');
    const lead = access.isLead(u);
    render(ctx, { title: 'Tables', active: '/tables', body: `<div class="page-head"><h1 class="page-h">Tables</h1>${lead ? linkBtn('/tables/new', 'Add table', { ic: 'plus', cls: 'btn-sm' }) : ''}</div>
      ${selling ? '<p class="hint">Choose a table with available advertising spaces. <a href="/tables">Show all tables</a></p>' : ''}
      ${visibleTables.length ? `<div class="tgrid">${cards}</div>` : selling ? empty('No spaces available', 'There are no open advertising spaces to sell right now.', linkBtn('/tables', 'View all tables', { kind: 'soft' })) : empty('No tables yet', lead ? 'Tap “Add table” to start selling spaces.' : 'Your charity lead will add tables soon.')}` });
  });

  app.get('/tables/new', async (ctx) => {
    access.needLead(ctx.user);
    const e = ctx.event; if (!e) return noEvent(ctx);
    const n = (await db.one('SELECT count(*)::int n FROM tables WHERE event_id=$1', [e.id])).n;
    const counts = Array.from({ length: 20 }, (_, i) => [i + 1, i === 0 ? '1 table' : `${i + 1} tables`]);
    render(ctx, { title: 'Add tables', active: '/tables', back: '/tables', body: `<h1 class="page-h">Add tables</h1><section class="card">${form(ctx, '/tables/new', `<input type="hidden" name="event_id" value="${esc(e.id)}">`
      + ui.select('How many tables?', 'count', counts, 1)
      + ui.select('Table type', 'kind', Object.entries(TYPES), 'platinum')
      + `<div data-show-when="kind=platinum">${ui.select('Center space', 'center_parts', [[1, 'One full center ($1,999)'], [2, 'Split into two halves'], [4, 'Split into four quarters']], 1)}
         <div data-show-when="center_parts=2,4">${field('Price for each center piece ($)', 'piece_price', { type: 'number', required: true, attrs: 'min="1" step="1" inputmode="numeric"', hint: 'Required when the center is split. Edge spaces start at $299.' })}</div></div>`
      + field('First table number', 'start', { type: 'number', required: true, value: String(n + 1), attrs: 'min="1" max="999" inputmode="numeric"', hint: `Tables are named “Table ${n + 1}”, “Table ${n + 2}” and so on. You can rename any table later.` })
      + button('Add tables', { ic: 'plus' }), { cls: 'stack' })}</section>` });
  });

  app.get('/event', async (ctx) => {
    access.needLead(ctx.user);
    const e = ctx.event; if (!e) return noEvent(ctx);
    render(ctx, { title: 'Event details', active: '/more', back: '/more', body: `<h1 class="page-h">Event details</h1><section class="card">${form(ctx, '/events/edit', `<input type="hidden" name="event_id" value="${esc(e.id)}">` + field('Event name', 'name', { value: e.name, required: true }) + field('Event date', 'event_date', { type: 'date', value: ui.dateOnly(e.event_date) }) + field('Event time (Arizona)', 'event_time', { type: 'time', value: String(e.event_time || '').slice(0,5) }) + field('Approximate participants', 'participants', { type: 'number', value: e.participants ?? '', attrs: 'min="1" max="100000" step="1"' }) + field('Sales & artwork deadline', 'deadline', { type: 'date', value: ui.dateOnly(e.deadline), hint: 'Soft deadline — late sales are allowed and flagged.' }) + field('Venue', 'venue', { value: e.venue || '' }) + button('Save details'), { cls: 'stack' })}</section>` });
  });

  app.post('/tables/new', async (ctx) => {
    access.needLead(ctx.user);
    const f = ctx.form, e = await access.event(ctx.user, f.event_id); if (!e) fail(403, 'Not available.');
    const kind = f.kind || 'platinum';
    if (!['standard', 'center', 'platinum'].includes(kind)) fail(400, 'Choose a table type.');
    const count = Number(f.count || 1);
    if (!Number.isInteger(count) || count < 1 || count > 20) fail(400, 'Choose between 1 and 20 tables.');
    // Center splits apply to Platinum tables only (center-only splits are not confirmed).
    const parts = kind === 'platinum' ? Number(f.center_parts || 1) : 1;
    if (![1, 2, 4].includes(parts)) fail(400, 'Choose how the center is split.');
    let piece = 0;
    if (parts > 1) {
      piece = Math.round(Number(String(f.piece_price || '').replace(/[$,\s]/g, '')) * 100);
      if (!Number.isFinite(piece) || piece < 100 || piece > 10000000) fail(400, 'Enter the price for each center piece. There is no default for split centers.');
    }
    const existing = (await db.one('SELECT count(*)::int n FROM tables WHERE event_id=$1', [e.id])).n;
    if (existing + count > 200) fail(400, 'That would be more than 200 tables for one event.');
    let start = Number(f.start || existing + 1); if (!Number.isInteger(start) || start < 1 || start > 999) start = existing + 1;
    await db.tx(async (t) => {
      for (let k = 0; k < count; k++) {
        const id = db.uid();
        await t.q('INSERT INTO tables(id,event_id,label,kind,center_parts) VALUES($1,$2,$3,$4,$5)', [id, e.id, 'Table ' + (start + k), kind, parts]);
        if (kind === 'standard') continue;
        const codes = [...(kind === 'platinum' ? Array.from({ length: 10 }, (_, i) => 'P' + (i + 1)) : []), ...(parts === 1 ? ['CENTER'] : Array.from({ length: parts }, (_, i) => 'CENTER-' + (i + 1)))];
        for (const code of codes) await t.q('INSERT INTO positions(id,table_id,code,asking_cents) VALUES($1,$2,$3,$4)', [db.uid(), id, code, code.startsWith('P') ? 29900 : parts === 1 ? 199900 : piece]);
      }
    });
    redirect(ctx, '/tables', count === 1 ? 'Table added.' : `${count} tables added.`);
  });

  async function tableFor(u, id) {
    if (!sec.isUuid(id)) return null;
    const t = await db.one('SELECT t.*,e.charity_id FROM tables t JOIN events e ON e.id=t.event_id WHERE t.id=$1', [id]);
    return t && (await access.event(u, t.event_id)) ? t : null;
  }
  app.tableFor = tableFor;

  app.get(/^\/tables\/([0-9a-f-]{36})$/, async (ctx) => {
    const u = ctx.user, t = await tableFor(u, ctx.params[0]);
    if (!t) fail(404, 'That table isn’t available to you.');
    await app.useEvent(ctx, t.event_id);
    const pos = await db.all(`SELECT p.*,s.company,x.name seller FROM positions p LEFT JOIN sponsors s ON s.id=p.sponsor_id LEFT JOIN users x ON x.id=p.seller_id WHERE p.table_id=$1 ORDER BY (p.code LIKE 'P%') DESC,length(p.code),p.code`, [t.id]);
    const raised = pos.filter((p) => p.status === 'sold').reduce((a, p) => a + p.agreed_cents, 0);
    const list = pos.map((p) => `<li><a class="row" href="/position/${esc(p.id)}"><span class="code code-${esc(p.status)}">${esc(p.code === 'CENTER' ? 'C' : p.code.startsWith('CENTER-') ? 'C' + p.code.slice(7) : p.code.slice(1))}</span><span><strong>${esc(p.company || (p.filler ? 'Filler: ' + p.filler : ui.spaceName(p.code)))}</strong><small>${p.status === 'available' ? 'Asking ' + money(p.asking_cents) : `${ui.STATUS[p.status]} · ${money(p.agreed_cents)}${p.seller ? ' · ' + esc(p.seller) : ''}`}${p.needs_approval && p.status === 'pending' ? ' · awaiting price approval' : ''}</small></span>${pill(p.status, p.needs_approval && p.status === 'pending' ? 'Awaiting approval' : ui.STATUS[p.status])}</a></li>`).join('');
    const proof = await db.one('SELECT id,decision,decision_note,created_at FROM table_proofs WHERE table_id=$1 ORDER BY created_at DESC LIMIT 1', [t.id]);
    render(ctx, { title: t.label, active: '/tables', back: '/tables', body: `<div class="page-head"><div><h1 class="page-h">${esc(t.label)}</h1><p class="muted">${esc(TYPES[t.kind])}</p></div><div class="raised"><span class="label">Secured</span><strong>${money(raised)}</strong></div></div>
      ${t.stage !== 'open' ? `<div class="lockbar">${icon('lock')}<span><strong>${esc(ui.STAGE[t.stage])}.</strong> Spaces and artwork are locked${t.stage === 'production' ? '' : ' while Cactus reviews'}.</span></div>` : ''}
      <section class="card table-stage">${ui.tableSVG(pos, t.kind)}${t.stage && t.stage !== 'open' ? '' : '<p class="hint center">Tap any space to sell it or see who bought it.</p>'}</section>
      ${await require('./production').panel(app, ctx, t, pos, proof)}
      ${pos.length ? `<section class="card"><h2>All spaces</h2><ul class="rows">${list}</ul></section>` : ''}` });
  });
};
