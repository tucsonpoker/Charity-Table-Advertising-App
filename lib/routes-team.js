'use strict';
const fund = require('./fundraising');
module.exports = app => {
  const {db,sec,ui,access,fail,render,redirect,send}=app;
  const {esc,money,form,field,textarea,select,button,linkBtn,icon}=ui;
  const secured = "p.status='sold' AND NOT p.needs_approval";
  const percent = (a,b) => b ? Math.max(0,Math.min(100,Math.round(Number(a)/Number(b)*100))) : 0;
  const progress = (a,b,label) => `<progress value="${percent(a,b)}" max="100" style="width:100%;accent-color:var(--brand)" aria-label="${esc(label)}"></progress>`;
  const members = e => db.all(`SELECT u.id,u.name,u.role,u.active FROM users u WHERE u.charity_id=$1 AND u.active AND (u.role='manager' OR EXISTS(SELECT 1 FROM event_members m WHERE m.user_id=u.id AND m.event_id=$2)) ORDER BY u.name`,[e.charity_id,e.id]);
  const history = (t,ctx,p,action,reason) => t.q('INSERT INTO sponsorship_history(id,event_id,position_id,actor_id,action,reason,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7)',[db.uid(),p.event_id,p.id,ctx.user.id,action,reason,p]);
  const event = ctx => { if(!ctx.event) fail(400,'Choose an event first.');return ctx.event; };
  const leaderEvent = ctx => {access.needLead(ctx.user);return event(ctx);};
  // Bind event-wide actions to the event shown in their form, even if another tab switches events.
  const scopedPost = (path, handler) => app.post(path, async ctx => {
    const id = ctx.form.event_id;
    if (!sec.isUuid(id) || !(await access.event(ctx.user,id))) fail(403,'This event is not available. Reopen the page.');
    await app.useEvent(ctx,id);
    return handler(ctx);
  });
  async function finances(eid) {
    const tables=await db.all('SELECT kind FROM tables WHERE event_id=$1',[eid]);
    const sums=await db.one(`SELECT coalesce(sum(p.agreed_cents) FILTER (WHERE ${secured}),0)::bigint secured,coalesce(sum(p.paid_cents),0)::bigint received,coalesce(sum(p.agreed_cents) FILTER (WHERE ${secured}),0)-coalesce(sum(p.paid_cents) FILTER (WHERE ${secured}),0) outstanding FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1`,[eid]);
    return {...sums,charge:fund.serviceCharge(tables)};
  }
  app.setupCharges = d => `<details><summary class="tap">Your Cactus service charge: ${money(fund.setupCharge(d))}</summary><p>Standard tables ${money(fund.CHARGES.standard)} each; center-only tables ${money(fund.CHARGES.center)} each; premium tables ${money(fund.CHARGES.platinum)} each.</p><p>This is separate from advertising revenue. Other event expenses are not included. Only your manager and Cactus see service charges.</p></details>`;
  app.financePanel = async ctx => {
    access.needLead(ctx.user);
    const f=await finances(event(ctx).id);
    return `<div data-manager-finances><h3>Your charity’s share</h3><p><strong>${money(Number(f.secured)-f.charge)}</strong> after Cactus service charges, before other event expenses.</p><p class="hint">Based on sponsorships secured, not payment received.</p><details><summary class="tap">View event costs</summary><p>Cactus service charge: <strong>${money(f.charge)}</strong></p><p>Standard ${money(fund.CHARGES.standard)}; center-only ${money(fund.CHARGES.center)}; premium ${money(fund.CHARGES.platinum)} per table.</p><p>Other event expenses are not included.</p></details><p>Payments recorded: <strong>${money(f.received)}</strong><br>Still to collect on confirmed sales: <strong>${money(f.outstanding)}</strong></p><p class="hint">Existing sales are not assumed paid. Record receipts when verified.</p>${linkBtn('/event-report','Event report',{kind:'soft'})}</div>`;
  };
  app.teamDashboard = async (ctx,s) => {
    const e=event(ctx),u=ctx.user;
    const own=await db.one(`SELECT count(*) FILTER (WHERE ${secured})::int spaces,coalesce(sum(p.agreed_cents) FILTER (WHERE ${secured}),0)::bigint amount FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND p.seller_id=$2`,[e.id,u.id]);
    const goal=await db.one('SELECT target_cents,label FROM sales_goals WHERE event_id=$1 AND user_id=$2',[e.id,u.id]);
    const ranked=e.show_top_sellers ? await db.all(`SELECT u.name,count(*)::int spaces,sum(p.agreed_cents)::bigint amount,rank() OVER(ORDER BY sum(p.agreed_cents) DESC)::int place FROM positions p JOIN tables t ON t.id=p.table_id JOIN users u ON u.id=p.seller_id WHERE t.event_id=$1 AND ${secured} AND u.role='sales' AND EXISTS(SELECT 1 FROM event_members m WHERE m.event_id=$1 AND m.user_id=u.id) GROUP BY u.id HAVING sum(p.agreed_cents)>0 ORDER BY amount DESC,u.name,u.id LIMIT 3`,[e.id]) : [];
    const week=await db.one(`SELECT coalesce(sum(p.agreed_cents),0)::bigint amount FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND ${secured} AND p.sold_at>=(date_trunc('week',now() AT TIME ZONE 'America/Phoenix') AT TIME ZONE 'America/Phoenix')`,[e.id]);
    const tasks=await db.one(`SELECT (SELECT count(*) FROM workspace_reminders r JOIN workspace_prospects w ON w.id=r.prospect_id WHERE r.owner_id=$2 AND w.event_id=$1 AND NOT r.done AND r.due_at<=now())::int due,(SELECT count(*) FROM workspace_prospects WHERE event_id=$1 AND owner_id=$2 AND stage='interested')::int interested,(SELECT count(*) FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND p.seller_id=$2 AND ${secured} AND p.artwork_status IN ('needed','correction'))::int artwork`,[e.id,u.id]);
    let next=tasks.due ? ['/my',`Follow up with ${tasks.due} sponsor${tasks.due===1?'':'s'} due now`] : tasks.interested ? ['/my',`Follow up with ${tasks.interested} interested sponsor${tasks.interested===1?'':'s'}`] : tasks.artwork ? ['/my',`Collect artwork for ${tasks.artwork} sponsorship${tasks.artwork===1?'':'s'}`] : ['/sales-kit','Share your sponsorship options'];
    const mark=Math.floor(Number(s.raised)/500000)*500000;
    return `<section class="card" data-team-progress><div class="card-h"><h2>Team progress</h2>${access.isLead(u)?'<a href="/team/goals">Manage goals</a>':''}</div><p><strong>${money(s.raised)}</strong> in sponsorships secured · <strong>${s.sold} of ${s.spaces}</strong> advertising spaces sold.</p><p class="hint">Confirmed commitments. Payments received are recorded separately.</p>${Number(s.avail)>0?`<p>Selling the remaining open spaces at current asking prices could add <strong>${money(s.avail)}</strong> before expenses.</p>`:''}${mark?`<p class="alert alert-ok">Team milestone: ${money(mark)} in sponsorships secured!</p>`:''}${e.weekly_goal_cents?`<h3>This week’s team goal</h3><p>${money(week.amount)} of ${money(e.weekly_goal_cents)}</p>${progress(week.amount,e.weekly_goal_cents,'Weekly team goal')}<p class="hint">Monday through Sunday, Arizona time.</p>`:''}${goal?`<div data-my-goal><h3>Your goal</h3><p>${esc(goal.label)}</p><p><strong>${money(own.amount)} of ${money(goal.target_cents)}</strong> secured</p>${progress(own.amount,goal.target_cents,'Your sales goal')}<p class="hint">Any confirmed advertising sale in this event counts toward your dollar target. Tables are not reserved for you.</p></div>`:u.role==='sales'?'<p class="hint">Your manager can set a personal sales goal for you. You can start selling now.</p>':''}${ranked.length?`<details open data-top-sellers><summary>Top 3 sellers</summary><ul class="rows">${ranked.map(r=>`<li class="row"><span><strong>${r.place}. ${esc(r.name)}</strong><small>${r.spaces} advertising spaces sold</small></span><strong>${money(r.amount)}</strong></li>`).join('')}</ul><p class="hint">Ranked by confirmed sponsorship dollars. Equal totals share a rank.</p></details>`:''}</section><section class="card" data-next-action><h2>Your next step</h2>${linkBtn(next[0],next[1])}<p><a class="tap" href="/sales-kit">Copy a sponsorship message</a></p></section>`;
  };
  app.get('/team/goals',async ctx=>{
    const e=leaderEvent(ctx),people=(await members(e)).filter(u=>u.role==='sales');
    const goals=await db.all('SELECT * FROM sales_goals WHERE event_id=$1',[e.id]);
    const kinds=await db.all(`SELECT t.kind,count(DISTINCT t.id)::int tables,coalesce(sum(p.asking_cents),0)::bigint amount FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=$1 AND t.kind<>'standard' GROUP BY t.kind`,[e.id]);
    const options=[['dollars','Dollar goal'],...kinds.filter(k=>Number(k.amount)>0).map(k=>[k.kind,k.kind==='platinum'?'Premium table advertising':'Center-only table advertising'])];
    render(ctx,{title:'Goals & recognition',back:'/team',body:`<h1 class="page-h">Goals & recognition</h1><section class="card"><h2>Set a salesperson’s goal</h2><p>Set a dollar goal or the advertising value of a number of tables. A salesperson can meet it through sales across several tables. Targets stay fixed until you change them.</p>${people.length?form(ctx,'/team/goals',select('Salesperson','user_id',people.map(u=>[u.id,u.name]))+select('Goal type','kind',options,'dollars')+field('Dollar amount or number of tables','amount',{type:'number',required:true,attrs:'min="0.01" max="10000000" step="0.01" inputmode="decimal"',hint:'For a table goal, enter a whole number. We calculate its dollar value from this event’s average asking prices for that table type.'})+`<p class="hint" data-goal-preview data-platinum="${Math.round(Number(kinds.find(k=>k.kind==='platinum')?.amount||0)/Number(kinds.find(k=>k.kind==='platinum')?.tables||1))}" data-center="${Math.round(Number(kinds.find(k=>k.kind==='center')?.amount||0)/Number(kinds.find(k=>k.kind==='center')?.tables||1))}" aria-live="polite"></p>`+button('Save goal'),{cls:'stack'}):'<p>Invite a salesperson first. You can set their goal once they join.</p>'}</section><section class="card"><h2>Personal goals</h2><p class="hint">Only you and each salesperson see their individual target.</p><ul class="rows">${goals.map(g=>{const u=people.find(x=>x.id===g.user_id);return u?`<li class="row"><span><strong>${esc(u.name)}</strong><small>${esc(g.label)} · ${money(g.target_cents)}</small></span>${form(ctx,'/team/goals/remove',`<input type="hidden" name="user_id" value="${g.user_id}">`+button('Remove',{kind:'ghost'}),{cls:'inline'})}</li>`:'';}).join('')}</ul></section><section class="card"><h2>Team recognition</h2>${form(ctx,'/team/recognition',select('Show Top 3 sellers','show',[[1,'Yes'],[0,'No']],e.show_top_sellers?'1':'0')+field('Optional weekly team goal ($)','weekly',{type:'number',value:e.weekly_goal_cents?Number(e.weekly_goal_cents)/100:'',attrs:'min="1" max="10000000" step="0.01"',hint:'Leave blank to keep the dashboard simpler.'})+button('Save team settings'),{cls:'stack'})}</section>`});
  });
  scopedPost('/team/goals',async ctx=>{
    const e=leaderEvent(ctx),f=ctx.form;
    const u=(await members(e)).find(u=>u.id===f.user_id&&u.role==='sales');if(!u)fail(400,'Choose an active salesperson in this event.');
    let target,label;
    if(f.kind==='dollars'){target=fund.dollars(f.amount,10000000);label=`Secure ${money(target)} in sponsorships`;}else{
      if(!['center','platinum'].includes(f.kind)||!/^\d+$/.test(f.amount)||Number(f.amount)<1||Number(f.amount)>200)fail(400,'Choose from 1 to 200 whole tables.');
      const k=await db.one(`SELECT count(DISTINCT t.id)::int n,coalesce(sum(p.asking_cents),0)::bigint amount FROM tables t LEFT JOIN positions p ON p.table_id=t.id WHERE t.event_id=$1 AND t.kind=$2`,[e.id,f.kind]);
      if(!k.n||!Number(k.amount))fail(400,'Add advertising tables of that type first.');target=Math.round(Number(k.amount)/k.n*Number(f.amount));label=`Sell the advertising on ${Number(f.amount)} ${f.kind==='platinum'?'premium':'center-only'} tables`;
    }
    if(!target||!Number.isSafeInteger(target)||target>100000000000)fail(400,'Enter a valid positive goal.');
    await db.q('INSERT INTO sales_goals(event_id,user_id,target_cents,label,set_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(event_id,user_id) DO UPDATE SET target_cents=EXCLUDED.target_cents,label=EXCLUDED.label,set_by=EXCLUDED.set_by,updated_at=now()',[e.id,u.id,target,label,ctx.user.id]);
    redirect(ctx,'/team/goals',`${u.name} has a goal of ${money(target)}. They will see it on their dashboard.`);
  });
  scopedPost('/team/goals/remove',async ctx=>{const e=leaderEvent(ctx);if(!sec.isUuid(ctx.form.user_id))fail(400,'Choose a salesperson.');await db.q('DELETE FROM sales_goals WHERE event_id=$1 AND user_id=$2',[e.id,ctx.form.user_id]);redirect(ctx,'/team/goals','Goal removed.');});
  scopedPost('/team/recognition',async ctx=>{const e=leaderEvent(ctx),f=ctx.form,n=f.weekly===''?null:fund.dollars(f.weekly,10000000);if(!['0','1'].includes(f.show)||(f.weekly!==''&&(!n||n<100)))fail(400,'Check your team settings and weekly goal.');await db.q('UPDATE events SET show_top_sellers=$1,weekly_goal_cents=$2 WHERE id=$3',[f.show==='1',n,e.id]);redirect(ctx,'/team/goals','Team settings saved.');});

  app.reassignPanel=async(ctx,l)=>{
    const e=await access.event(ctx.user,l.event_id),people=await members(e);
    return `<details class="add"><summary class="tap">Assign this sponsor to a teammate</summary>${form(ctx,'/sponsors/'+l.id+'/assign',select('Teammate','user_id',people.map(u=>[u.id,u.name]),l.owner_id)+'<p class="hint">Existing sales keep their original seller credit. Private notes and personal reminders stay with their author. Ask the new teammate to add their own follow-up.</p>'+button('Assign sponsor',{kind:'soft'}),{cls:'stack'})}</details>`;
  };
  app.post(/^\/sponsors\/([0-9a-f-]{36})\/assign$/,async ctx=>{
    access.needLead(ctx.user);const l=await db.one('SELECT * FROM workspace_prospects WHERE id=$1',[ctx.params[0]]);const e=l&&await access.event(ctx.user,l.event_id);if(!e)fail(404,'Sponsor not available.');
    const target=(await members(e)).find(u=>u.id===ctx.form.user_id);if(!target)fail(400,'Choose an active teammate in this event.');
    await db.tx(async t=>{await t.q('UPDATE workspace_prospects SET owner_id=$1 WHERE id=$2',[target.id,l.id]);await t.q("INSERT INTO activity(id,event_id,actor_id,kind,text) VALUES($1,$2,$3,'assignment',$4)",[db.uid(),e.id,ctx.user.id,`assigned ${l.company} to ${target.name}`]);});redirect(ctx,'/sponsors/'+l.id,'Sponsor assigned. Existing sale credit and private notes stay unchanged.');
  });
  scopedPost('/sponsors/check',async ctx=>{
    const e=event(ctx),dup=await app.possibleDuplicate(db,e.id,ctx.form);
    send(ctx,200,JSON.stringify({match:dup?{id:dup.id,company:dup.company,owner:dup.owner}:null}),{'Content-Type':'application/json; charset=utf-8'});
  });

  app.paymentPanel=async(ctx,p)=>p.status==='sold'&&!p.needs_approval?`<section class="card"><h2>Payment</h2><p>Received: <strong>${money(p.paid_cents)}</strong> · remaining: <strong>${money(Number(p.agreed_cents)-p.paid_cents)}</strong></p>${!p.paid_cents?'<p class="hint">Payment has not been recorded. A commitment is not a receipt.</p>':''}${access.isLead(ctx.user)?`<details><summary class="tap">Record or correct payment received</summary>${form(ctx,'/position/'+p.id+'/payment',`<input type="hidden" name="version" value="${fund.saleVersion(p)}">`+field('Total received so far ($)','received',{type:'number',value:Number(p.paid_cents)/100,required:true,attrs:`min="0" max="${Number(p.agreed_cents)/100}" step="0.01" inputmode="decimal"`,hint:'Enter the new total, not an additional payment. This records money already received; it does not charge or refund anyone.'})+field('Payment note','reason',{required:true,attrs:'maxlength="300"',hint:'For example: check received, bank transfer verified, or refund recorded.'})+button('Save payment record'),{cls:'stack'})}</details>`:'<p class="hint">Your manager records payments after verifying receipt.</p>'}</section>`:'';
  app.correctionPanel=async(ctx,p)=>{
    access.needLead(ctx.user);const people=await members(await access.event(ctx.user,p.event_id));
    const rows=await db.all('SELECT h.action,h.reason,h.created_at,u.name FROM sponsorship_history h JOIN users u ON u.id=h.actor_id WHERE h.position_id=$1 ORDER BY h.created_at DESC LIMIT 20',[p.id]);
    if(p.status==='available'&&!rows.length)return '';
    return `<details class="card"><summary class="tap">Corrections & history</summary>${p.stage==='open'&&p.status!=='available'?form(ctx,'/position/'+p.id+'/correct',`<input type="hidden" name="version" value="${fund.saleVersion(p)}">`+field('Correct agreed price ($)','price',{type:'number',value:Number(p.agreed_cents)/100,required:true,attrs:'min="0" max="1000000" step="0.01"'})+select('Salesperson credited','seller_id',[...(people.some(u=>u.id===p.seller_id)?[]:[[p.seller_id,'Original salesperson']]),...people.map(u=>[u.id,u.name])],p.seller_id)+field('Reason for correction','reason',{required:true,attrs:'maxlength="300"'})+'<p class="hint">A correction keeps the current sale status and payment record. Original details remain in history.</p>'+button('Save correction',{kind:'soft'}),{cls:'stack'}):p.status==='available'?'<p>No current sponsorship. Earlier sales remain in this history.</p>':'<p>Table details are locked for production. Payments can still be recorded.</p>'}<h3>Recorded changes</h3>${rows.length?`<ul class="rows">${rows.map(r=>`<li class="row"><span><strong>${esc(r.action)}</strong><small>${esc(r.reason)} · ${esc(r.name)} · ${esc(ui.fmtWhen(r.created_at))}</small></span></li>`).join('')}</ul>`:'<p class="hint">Changes will appear here. Earlier activity remains in the team activity list.</p>'}</details>`;
  };
  async function lockedPosition(t,ctx,p){await t.q('SELECT id FROM events WHERE id=$1 FOR UPDATE',[p.event_id]);await t.q('SELECT id FROM tables WHERE id=$1 FOR UPDATE',[p.table_id]);const row=await t.one('SELECT p.*,t.event_id,t.stage FROM positions p JOIN tables t ON t.id=p.table_id WHERE p.id=$1 FOR UPDATE OF p',[p.id]);if(!row||row.status==='available')fail(409,'This sponsorship changed. Refresh the page.');if(ctx.form.version&&ctx.form.version!==fund.saleVersion(row))fail(409,'This sponsorship changed in another tab. Refresh before making a correction.');return row;}
  app.post(/^\/position\/([0-9a-f-]{36})\/(payment|correct)$/,async ctx=>{
    access.needLead(ctx.user);const p=await app.positionFor(ctx.user,ctx.params[0]);if(!p)fail(404,'Sponsorship not available.');
    const reason=String(ctx.form.reason||'').trim().slice(0,300);if(!reason)fail(400,'Add a short reason so your records are clear.');
    await db.tx(async t=>{
      const row=await lockedPosition(t,ctx,p);
      if(!ctx.form.version)fail(400,'Reopen the sponsorship before changing it.');
      if(ctx.params[1]==='payment'){
        if(row.status!=='sold'||row.needs_approval)fail(400,'Confirm or approve this sponsorship before recording payment.');
        const amount=fund.dollars(ctx.form.received);if(amount===null||amount>row.agreed_cents)fail(400,'Payment received must be between zero and the agreed price.');
        if(amount===row.paid_cents)return;await history(t,ctx,row,'Payment updated',reason);await t.q('UPDATE positions SET paid_cents=$1 WHERE id=$2',[amount,row.id]);
      }else{
        if(row.stage!=='open')fail(409,'This table is locked for production.');const price=fund.dollars(ctx.form.price);if(price===null||price<row.paid_cents)fail(400,'The corrected price cannot be less than the amount already received.');
        const chosen=(await members(await access.event(ctx.user,row.event_id))).find(u=>u.id===ctx.form.seller_id);if(!chosen&&ctx.form.seller_id!==row.seller_id)fail(400,'Choose a teammate in this event.');
        await history(t,ctx,row,'Sale corrected',reason);await t.q('UPDATE positions SET agreed_cents=$1,seller_id=$2 WHERE id=$3',[price,ctx.form.seller_id,row.id]);
      }
    });redirect(ctx,'/position/'+p.id,'Record updated. Previous details remain in history.');
  });
  app.cancelSponsorship=async(ctx,p)=>{
    access.needLead(ctx.user);if(!ctx.form.version)fail(400,'Reopen the sponsorship before releasing it.');await db.tx(async t=>{const row=await lockedPosition(t,ctx,p);if(row.stage!=='open')fail(409,'This table is locked for production.');if(row.paid_cents>0)fail(400,'Record any refund or payment correction before releasing a paid sponsorship.');await history(t,ctx,row,'Sale cancelled','Space released by manager');await t.q('UPDATE artwork_links SET expires_at=now() WHERE position_id=$1',[row.id]);await t.q('UPDATE artwork_files SET archived=true WHERE position_id=$1',[row.id]);await t.q("UPDATE workspace_prospects SET stage='interested' WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM positions WHERE prospect_id=$1 AND id<>$2 AND status<>'available')",[row.prospect_id,row.id]);await t.q("UPDATE positions SET status='available',sponsor_id=NULL,prospect_id=NULL,agreed_cents=NULL,seller_id=NULL,needs_approval=false,artwork_status='needed',artwork_note=NULL,sold_at=NULL,paid_cents=0 WHERE id=$1",[row.id]);
    });return 'Space released and available again. The cancelled sale remains in history.';
  };
  app.moveSponsorship=async(ctx,p)=>{
    access.needLead(ctx.user);const dest=await app.positionFor(ctx.user,ctx.form.to);if(!dest||dest.event_id!==p.event_id||dest.id===p.id)fail(400,'Choose another space in this event.');
    await db.tx(async t=>{
      await t.q('SELECT id FROM events WHERE id=$1 FOR UPDATE',[p.event_id]);
      await t.q('SELECT id FROM tables WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',[[p.table_id,dest.table_id]]);
      const a=await t.one('SELECT p.*,t.stage,t.event_id FROM positions p JOIN tables t ON t.id=p.table_id WHERE p.id=$1 FOR UPDATE OF p',[p.id]);const b=await t.one('SELECT p.*,t.stage FROM positions p JOIN tables t ON t.id=p.table_id WHERE p.id=$1 FOR UPDATE OF p',[dest.id]);
      if(a.stage!=='open'||b.stage!=='open'||a.status==='available'||b.status!=='available')fail(409,'One of these spaces changed or is locked. Refresh and choose again.');await history(t,ctx,a,'Sponsorship moved',`Moved to ${dest.table_label} ${ui.spaceName(dest.code)}`);
      await t.q('UPDATE positions SET status=$1,sponsor_id=$2,prospect_id=$3,agreed_cents=$4,seller_id=$5,needs_approval=$6,artwork_status=$7,artwork_note=$8,sold_at=$9,paid_cents=$10 WHERE id=$11',[a.status,a.sponsor_id,a.prospect_id,a.agreed_cents,a.seller_id,a.needs_approval,a.artwork_status,a.artwork_note,a.sold_at,a.paid_cents,b.id]);
      await t.q('UPDATE artwork_files SET position_id=$1 WHERE position_id=$2 AND NOT archived',[b.id,a.id]);await t.q('UPDATE artwork_links SET position_id=$1 WHERE position_id=$2',[b.id,a.id]);
      await t.q("UPDATE positions SET status='available',sponsor_id=NULL,prospect_id=NULL,agreed_cents=NULL,seller_id=NULL,needs_approval=false,artwork_status='needed',artwork_note=NULL,sold_at=NULL,paid_cents=0 WHERE id=$1",[a.id]);
    });ctx.moved=dest.id;return 'Sponsorship moved. Payment, artwork and salesperson credit moved with it.';
  };

  // Fictitious team data makes the direct salesperson practice useful immediately.
  app.seedPracticeTeam = async (t,eid,cid) => {
    const rows=(await t.q("SELECT p.id FROM positions p JOIN tables tb ON tb.id=p.table_id WHERE tb.event_id=$1 AND p.code LIKE 'P%' ORDER BY tb.label,p.code LIMIT 3",[eid])).rows;
    for(let i=0;i<rows.length;i++){
      const uid=db.uid(),sid=db.uid(),pid=db.uid(),name=['Alex Practice','Jordan Practice','Taylor Practice'][i];
      await t.q("INSERT INTO users(id,email,name,password_hash,role,charity_id) VALUES($1,$2,$3,$4,'sales',$5)",[uid,uid+'@practice.cactuspoker.invalid',name,sec.hashPassword(sec.token()),cid]);
      await t.q('INSERT INTO event_members(event_id,user_id) VALUES($1,$2)',[eid,uid]);
      await t.q('INSERT INTO sponsors(id,charity_id,company) VALUES($1,$2,$3)',[sid,cid,'Practice Sponsor '+(i+1)]);
      await t.q("INSERT INTO workspace_prospects(id,event_id,owner_id,company,sponsor_id,stage) VALUES($1,$2,$3,$4,$5,'sold')",[pid,eid,uid,'Practice Sponsor '+(i+1),sid]);
      await t.q("UPDATE positions SET status='sold',agreed_cents=asking_cents,sponsor_id=$1,prospect_id=$2,seller_id=$3,sold_at=now() WHERE id=$4",[sid,pid,uid,rows[i].id]);
    }
  };

  // Share only approved public event details and available asking prices, never team records.
  async function offers(eid){return db.all(`SELECT CASE WHEN p.code LIKE 'P%' THEN 'seat' ELSE 'center' END type,min(p.asking_cents)::int low,max(p.asking_cents)::int high,count(*)::int spaces FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 AND t.stage='open' AND p.status='available' GROUP BY type ORDER BY type`,[eid]);}
  const priceText=o=>o.low===o.high?money(o.low):`${money(o.low)} to ${money(o.high)}`;
  function offerMessage(e,c,opts){return `Would your business or family like to support ${c.name}?${c.mission?' '+c.mission:''} We are offering poker-table advertising for ${e.name}${e.event_date?' on '+ui.fmtDate(e.event_date):''}. ${opts.map(o=>`${o.type==='seat'?'Seat advertisement':'Center advertisement or center section'}: ${priceText(o)}.`).join(' ')} Reply to discuss an available space. Buying advertising does not automatically include event admission.`;}
  app.get('/sales-kit',async ctx=>{
    const e=event(ctx),opts=await offers(e.id),msg=offerMessage(e,ctx.charity,opts),lnk=ctx.flash?.link;
    render(ctx,{title:'Share sponsorship options',back:'/',body:`<h1 class="page-h">Share sponsorship options</h1><section class="card"><h2>Your message is ready</h2><p>Copy this into a text or email. You can edit the wording before sending.</p><label for="sales-message">Sponsorship message</label><textarea id="sales-message" rows="7" readonly>${esc(msg+(lnk?'\n\nSee the advertising options: '+lnk:''))}</textarea><button class="btn btn-primary" data-copy="#sales-message">Copy sponsorship message</button>${opts.length?'':'<p class="hint">There are no available advertising spaces right now. Ask your manager before offering more.</p>'}</section><section class="card"><h2>Show sponsors an example</h2><p>Create a link with your charity’s event information, table illustration and current available prices. Sponsor names, team details, personal targets and service charges are never included.</p>${lnk?`<label for="sponsor-share">Sponsor information link</label><input id="sponsor-share" readonly value="${esc(lnk)}"><div class="two"><button class="btn btn-soft" data-copy="#sponsor-share">Copy link</button><button class="btn btn-primary" data-share="${esc(lnk)}" data-share-text="Sponsorship options for ${esc(ctx.charity.name)}">Share options</button></div>`:''}${opts.length?form(ctx,'/sales-kit/link',button(lnk?'Create another link':'Create sharing link',{kind:'soft'})):''}<p class="hint">Links work for 30 days. Prices and availability update when the page is opened. A link does not reserve a space.</p>${access.isLead(ctx.user)?form(ctx,'/sales-kit/revoke',button('Turn off existing sharing links',{kind:'ghost'}),{confirm:'Turn off all sponsor information links for this event? You can create fresh ones.'}):''}</section>`});
  });
  scopedPost('/sales-kit/link',async ctx=>{
    const e=event(ctx);if(!(await offers(e.id)).length)fail(400,'There are no available advertising spaces.');if(sec.limited('sales-kit:'+ctx.user.id,60,3600000))fail(429,'Please reuse your sharing link or try again later.');
    const token=sec.token();await db.q("INSERT INTO sponsorship_share_links(token_hash,event_id,created_by,expires_at) VALUES($1,$2,$3,now()+interval '30 days')",[sec.digest(token),e.id,ctx.user.id]);
    const host=ctx.req.headers['x-forwarded-host']||ctx.req.headers.host;redirect(ctx,'/sales-kit',{text:'Sharing link ready. Copy the updated message or share the link.',link:'https://'+host+'/sponsorship/'+token});
  });
  scopedPost('/sales-kit/revoke',async ctx=>{const e=leaderEvent(ctx);await db.q('UPDATE sponsorship_share_links SET revoked=true WHERE event_id=$1',[e.id]);redirect(ctx,'/sales-kit','Existing sharing links are now turned off.');});
  app.get(/^\/sponsorship\/([a-f0-9]{64})$/,async ctx=>{
    const e=await db.one(`SELECT e.id,e.name,e.event_date,c.name charity,c.mission,c.brand_color,c.is_practice FROM sponsorship_share_links l JOIN events e ON e.id=l.event_id JOIN charities c ON c.id=e.charity_id WHERE l.token_hash=$1 AND NOT l.revoked AND l.expires_at>now()`,[sec.digest(ctx.params[0])]);
    if(!e)return send(ctx,404,ui.page({title:'Link unavailable',bare:true,body:'<main id="main" class="auth"><section class="auth-card"><h1>This link is no longer available</h1><p>Ask the teammate who sent it for a new link.</p></section></main>'}));
    const opts=await offers(e.id);const preview=[...Array.from({length:10},(_,i)=>({code:'P'+(i+1),status:'available',asking_cents:0})),{code:'CENTER',status:'available',asking_cents:0}];
    send(ctx,200,ui.page({title:'Support '+e.charity,theme:e.brand_color,body:`<main id="main" class="content" style="max-width:760px;margin:auto">${e.is_practice?'<p class="alert">Practice event. No real sponsorships are offered.</p>':''}<section class="hero"><p class="eyebrow">Support ${esc(e.charity)}</p><h1>${esc(e.name)}</h1>${e.event_date?`<p>${esc(ui.fmtDate(e.event_date))}</p>`:''}${e.mission?`<p>${esc(e.mission)}</p>`:''}</section><section class="card"><h2>Put your business or family name on the table</h2>${ui.tableSVG(preview,'platinum',{small:true})}<p>A premium table has a center advertisement and 10 smaller advertising spaces, one in front of each seat. Center-only tables offer a center advertisement. Some centers may be sold in sections.</p><p class="hint">Illustration only. Ask which spaces are available for this event.</p>${opts.length?`<ul class="rows">${opts.map(o=>`<li class="row"><span>${o.type==='seat'?'Seat advertisement':'Center advertisement or section'}</span><strong>${priceText(o)}</strong></li>`).join('')}</ul><p>Reply to the teammate who sent you this link to discuss an available space and arrange payment with the charity.</p>`:'<p>There are no available advertising spaces right now. Contact the teammate who sent you this link for an update.</p>'}<p class="hint">Buying an advertisement does not automatically include event admission. Prices shown are current asking prices; confirm the final details with the charity.</p></section></main>`}));
  },{public:true});

  async function reportData(e){return db.all(`SELECT w.id,w.company,w.contact,w.email,w.phone,u.name owner,t.label,p.code,p.status,p.agreed_cents,p.paid_cents,p.artwork_status,p.needs_approval,seller.name seller FROM workspace_prospects w JOIN users u ON u.id=w.owner_id LEFT JOIN positions p ON p.prospect_id=w.id LEFT JOIN tables t ON t.id=p.table_id LEFT JOIN users seller ON seller.id=p.seller_id WHERE w.event_id=$1 ORDER BY w.company,t.label,p.code`,[e.id]);}
  app.get('/event-report',async ctx=>{
    const e=leaderEvent(ctx),f=await finances(e.id);
    render(ctx,{title:'Event report',back:'/team',body:`<h1 class="page-h">Event report</h1><section class="card"><h2>${esc(e.name)}</h2><p>Download sponsors, their contact details, assigned teammate, sales, recorded payments and artwork status. Cancellation and correction history is included. Private notes and personal reminders are excluded.</p><p>Sponsorships secured: ${money(f.secured)}<br>Payments recorded: ${money(f.received)}<br>Cactus service charge: ${money(f.charge)}</p><div class="two">${linkBtn('/event-report.csv','Download spreadsheet (CSV)')}${linkBtn('/event-report/print','Print or save as PDF',{kind:'soft'})}</div><p class="hint">Manager and Cactus access only. Treat the downloaded sponsor contacts as private team information.</p></section>`});
  });
  app.get('/event-report.csv',async ctx=>{
    const e=leaderEvent(ctx),f=await finances(e.id),rows=await reportData(e);
    const out=[['Event',e.name],['Sponsorships secured',Number(f.secured)/100],['Payments recorded',Number(f.received)/100],['Still to collect on confirmed sales',Number(f.outstanding)/100],['Cactus service charge',f.charge/100],['After Cactus charges before other expenses',(Number(f.secured)-f.charge)/100],[],['Sponsor','Contact','Email','Phone','Assigned to','Table','Space','Status','Agreed dollars','Received dollars','Artwork','Salesperson']];
    for(const r of rows)out.push([r.company,r.contact,r.email,r.phone,r.owner,r.label,r.code,r.needs_approval?'Awaiting approval':r.status||'Lead only',r.agreed_cents===null?'':Number(r.agreed_cents)/100,r.paid_cents===null?'':Number(r.paid_cents)/100,r.artwork_status,r.seller]);
    out.push([],['Change history'],['When','Action','Reason','Actor','Space ID','Previous status','Previous agreed dollars','Previous received dollars']);
    const history=await db.all('SELECT h.*,u.name actor FROM sponsorship_history h JOIN users u ON u.id=h.actor_id WHERE h.event_id=$1 ORDER BY h.created_at',[e.id]);
    for(const h of history)out.push([h.created_at.toISOString(),h.action,h.reason,h.actor,h.position_id,h.snapshot.status,Number(h.snapshot.agreed_cents)/100,Number(h.snapshot.paid_cents)/100]);
    send(ctx,200,fund.csv(out),{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="event-${e.id}.csv"`});
  });
  app.get('/event-report/print',async ctx=>{
    const e=leaderEvent(ctx),f=await finances(e.id),rows=await reportData(e);
    send(ctx,200,ui.page({title:'Event report',body:`<main id="main" class="content" style="max-width:980px;margin:auto"><div class="quick print-controls"><button class="btn btn-primary" data-print>Print or save as PDF</button>${linkBtn('/event-report','Back to report',{kind:'soft'})}</div><h1>${esc(e.name)}</h1><p>Manager event report · ${esc(ui.fmtWhen(new Date()))}</p><p>Sponsorships secured: ${money(f.secured)} · payments recorded: ${money(f.received)} · Cactus service charge: ${money(f.charge)}.</p><p>After Cactus charges, before other event expenses: ${money(Number(f.secured)-f.charge)}.</p>${rows.map(r=>`<section class="card" style="break-inside:avoid"><h2>${esc(r.company)}</h2><p>${esc(r.contact)} ${esc(r.email)} ${esc(r.phone)}</p><p>Assigned to ${esc(r.owner)}${r.code?' · '+esc(r.label)+' · '+esc(ui.spaceName(r.code)):''}</p><p>${esc(r.needs_approval?'Awaiting approval':r.status||'Lead only')}${r.code?' · agreed '+money(r.agreed_cents)+' · received '+money(r.paid_cents)+' · artwork '+esc(r.artwork_status):''}</p></section>`).join('')}<p>Private notes and personal reminders are not included. Download the CSV for correction/cancellation history.</p></main>`}));
  });
};
