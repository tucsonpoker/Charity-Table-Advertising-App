'use strict';
// Lightweight first-party presence: timestamps only, never entered form contents.
module.exports = (app) => {
  const {db, ui, access, send, render} = app;
  const {esc, linkBtn, pill} = ui;
  app.touchActivity = async (ctx, busy, explicit) => {
    if (!ctx.user || ctx.realUser) return;
    await db.q(`UPDATE users SET last_seen_at=now() WHERE id=$1 AND (last_seen_at IS NULL OR last_seen_at<now()-interval '30 seconds')`, [ctx.user.id]);
    await db.q(`UPDATE sessions SET last_seen_at=now(),busy_until=CASE WHEN $2 THEN now()+interval '90 seconds' WHEN $3 THEN NULL ELSE busy_until END WHERE id=$1 AND user_id=$4`, [ctx.sid, busy, explicit, ctx.user.id]);
  };
  const json = (ctx, data) => send(ctx, 200, JSON.stringify(data), {'Content-Type':'application/json; charset=utf-8'});
  app.post('/activity/ping', async ctx => {
    await app.touchActivity(ctx, ctx.form.busy === '1', true);
    json(ctx, {version: ui.RELEASE_V});
  });
  async function data() {
    const charities = await db.all(`SELECT c.id,c.name,
      (SELECT count(*)::int FROM users u WHERE u.charity_id=c.id AND u.active AND u.role='manager') managers,
      (SELECT count(*)::int FROM users u WHERE u.charity_id=c.id AND u.active AND u.role='sales') sales,
      (SELECT count(*)::int FROM account_links a WHERE a.charity_id=c.id AND a.kind='invite' AND a.role='manager' AND a.used_at IS NULL AND (a.expires_at IS NULL OR a.expires_at>now())) pending_managers,
      (SELECT count(*)::int FROM account_links a WHERE a.charity_id=c.id AND a.kind='invite' AND a.role='sales' AND a.used_at IS NULL AND (a.expires_at IS NULL OR a.expires_at>now())) pending_sales
      FROM charities c WHERE NOT c.is_practice AND NOT c.is_demo ORDER BY c.name`);
    const people = await db.all(`SELECT u.id,u.name,u.role,u.charity_id,u.last_seen_at,c.name charity,
      EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.expires_at>now() AND s.view_as IS NULL AND s.last_seen_at>now()-interval '5 minutes') recently_active,
      EXISTS(SELECT 1 FROM sessions s WHERE s.user_id=u.id AND s.expires_at>now() AND s.view_as IS NULL AND s.busy_until>now()) busy
      FROM users u JOIN charities c ON c.id=u.charity_id WHERE u.active AND u.role IN ('manager','sales') AND NOT c.is_practice AND NOT c.is_demo ORDER BY c.name,u.role,u.name`);
    return {charities,people};
  }
  const total = (d, k) => d.charities.reduce((n,c)=>n+c[k],0);
  function summary(d) {
    const active = d.people.filter(p=>p.recently_active).length, busy = d.people.filter(p=>p.busy).length;
    return `<p><strong>${total(d,'managers')} managers · ${total(d,'sales')} salespeople</strong></p><p class="hint">${total(d,'pending_managers')} manager invitations · ${total(d,'pending_sales')} salesperson invitations waiting</p><p>${pill(active ? 'sold' : 'available', active + ' active in the last 5 minutes')}${busy ? ' ' + pill('pending', busy + ' uploading or saving') : ''}</p>`;
  }
  app.ownerActivityCard = async ctx => {
    if (ctx.user.role !== 'cactus' || ctx.realUser || ctx.practice) return '';
    const d = await data();
    return `<section class="card"><h2>Team activity</h2><div data-owner-activity="summary">${summary(d)}</div><p class="hint" data-activity-status>Approximate activity. Demo and practice accounts are excluded.</p>${linkBtn('/admin/team-activity','View teams & activity',{kind:'soft',ic:'users'})}</section>`;
  };
  function details(d) {
    return summary(d) + d.charities.map(c=>`<section class="card" data-charity-id="${esc(c.id)}"><h2>${esc(c.name)}</h2><p>${c.managers} managers · ${c.pending_managers} invited</p><p>${c.sales} of ${db.VOLUNTEER_LIMIT} salesperson accounts · ${c.pending_sales} invited</p><p class="hint">Pending salesperson invitations reserve team spots.</p>${d.people.some(p=>p.charity_id===c.id) ? `<ul class="rows">${d.people.filter(p=>p.charity_id===c.id).map(p=>`<li class="row"><span><strong>${esc(p.name)}</strong><small>${p.role==='manager'?'Charity manager':'Salesperson'} · ${p.last_seen_at ? 'Last seen ' + esc(ui.ago(p.last_seen_at)) + ' (' + esc(ui.fmtWhen(p.last_seen_at)) + ' Arizona)' : 'No activity recorded yet'}</small></span>${p.busy?pill('pending','Uploading or saving'):p.recently_active?pill('sold','Recently active'):''}</li>`).join('')}</ul>` : '<p class="muted">No team accounts have joined yet.</p>'}</section>`).join('');
  }
  app.get('/admin/team-activity', async ctx => {
    access.needCactus(ctx.user);
    const d = await data();
    render(ctx,{title:'Team activity',active:'/admin',back:'/',body:`<h1 class="page-h">Team activity</h1><p class="hint">Owner only. Activity means a visit or recent interaction within 5 minutes. An idle tab does not stay active forever. Updates here refresh every 30 seconds; your page stays open.</p><p class="hint" data-activity-status>Demo and practice accounts are excluded. “Uploading or saving” is an approximate signal, not a guarantee that deploying is safe.</p><div data-owner-activity="details">${details(d)}</div>`});
  });
  app.get('/admin/team-activity/data', async ctx=> {
    access.needCactus(ctx.user);
    const d = await data();
    json(ctx,{html:ctx.url.searchParams.get('detail')==='1'?details(d):summary(d)});
  });
};
