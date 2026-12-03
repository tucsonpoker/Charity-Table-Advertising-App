'use strict';
// Disposable LOCAL database only. Runs with existing suites; no production credentials.
const { chromium } = require('playwright');
const { Pool } = require('pg');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const B = process.env.BASE || 'http://localhost:4000';
const url = process.env.TEST_DATABASE_URL;
if (!url || !['localhost','127.0.0.1'].includes(new URL(url).hostname) || !['localhost','127.0.0.1'].includes(new URL(B).hostname)) throw Error('Local app/database required');
const pool = new Pool({ connectionString: url });
const sec = require('../lib/security');
let count = 0;
function ok(v, m) { assert.ok(v, m); console.log('pass:', m); count++; }
async function sql(s,p=[]) { return (await pool.query(s,p)).rows; }
async function submit(p, selector='form button[type=submit]') { await Promise.all([p.waitForNavigation(), p.locator(selector).first().click()]); }
async function join(p, name) { await p.fill('[name=name]', name); await p.fill('[name=password]', 'PracticePass12345'); await submit(p, 'form[action^="/join?"] button[type=submit]'); }
async function step(p, values={}) { for (const [k,v] of Object.entries(values)) await p.fill(`[name=${k}]`, v); await submit(p, '.welcome-form button'); }
async function apiPost(p, path, extra) {
  const csrf = await p.locator('[name=csrf]').first().inputValue();
  return p.request.post(B+path,{form:{csrf,...extra},headers:{Accept:'application/json'}});
}
(async()=>{
  fs.mkdirSync('/tmp/welcome-shots',{recursive:true});
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args:['--no-sandbox'] });
  const errors=[];
  const c = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const p = await c.newPage(); p.on('pageerror', e=>errors.push(e.message));
  await p.goto(B+'/login'); await p.fill('[name=email]','admin@test.local'); await p.fill('[name=password]','AdminPass12345'); await submit(p);
  ok(await p.getByRole('link',{name:'Try the welcome experience',exact:true}).isVisible(),'owner dashboard has practice entry');
  const before = JSON.stringify(await sql("SELECT c.id,(SELECT count(*) FROM tables t JOIN events e ON e.id=t.event_id WHERE e.charity_id=c.id)::int tables FROM charities c WHERE NOT is_practice ORDER BY c.id"));
  await p.getByRole('link',{name:'Try the welcome experience',exact:true}).click(); await submit(p,'form:has([value=manager]) button');
  ok(p.url().includes('/join?token='),'practice starts at actual invitation');
  ok((await p.inputValue('[name=email]')).endsWith('@practice.cactuspoker.invalid'),'practice account cannot collide with real email');
  const practiceInvite = await p.inputValue('#practice-invitation');
  ok(practiceInvite.includes('/join?token='),'practice link can be copied for another device');
  await join(p,'Practice Manager');
  ok(p.url().endsWith('/welcome'),'manager joins into guided welcome');
  ok((await p.locator('h1').innerText()).includes('What is your event'),'setup starts with event question');
  const [practice] = await sql("SELECT u.id,u.charity_id FROM users u JOIN charities c ON c.id=u.charity_id WHERE c.is_practice AND u.name='Practice Manager' ORDER BY u.created_at DESC LIMIT 1");
  await p.fill('[name=name]','Community Fundraiser'); await p.fill('[name=event_date]','2027-02-10'); await p.fill('[name=event_time]','18:30');
  await p.waitForFunction(()=>document.querySelector('[data-welcome-save]').textContent.startsWith('Progress saved'));
  await p.reload(); ok(await p.inputValue('[name=name]')==='Community Fundraiser','autosave survives reload');
  await step(p); await step(p,{participants:'80'}); await step(p,{total:'4'}); await step(p,{sponsored:'3'});
  await p.locator('summary').click(); ok(await p.getByText('One center advertisement plus 10 smaller advertisements, one in front of each seat.').isVisible(),'table explanation has illustrated premium example');
  await step(p,{premium:'2'});
  await p.fill('[name=center_price]','1000.25'); ok(await p.locator('[data-price-total]').innerText()==='$3,000.75','center total updates immediately with cents');
  await p.screenshot({path:'/tmp/welcome-shots/manager-center.png',fullPage:true});
  await step(p);
  await p.fill('[name=seat_price]','100.50'); ok(await p.locator('[data-price-total]').innerText()==='$2,010','seat total counts premium tables only');
  ok(await p.locator('[data-price-per-table]').innerText()==='$1,005','seat revenue per table correct');
  ok(await p.locator('[data-price-full-table]').innerText()==='$2,005.25','premium table includes center and seats');
  await step(p); await step(p,{helpers:'12'});
  ok((await p.locator('.welcome-flow').innerText()).includes('$5,010.75'),'review gross matches mixed tables');
  await p.screenshot({path:'/tmp/welcome-shots/manager-review.png',fullPage:true});
  const finalForm = Object.fromEntries(await p.locator('.welcome-form').evaluate(f=>Array.from(new FormData(f).entries())));
  await step(p);
  ok(p.url()===B+'/','manager finishes on dashboard');
  const tables=await sql('SELECT t.kind,count(*)::int n FROM tables t JOIN events e ON e.id=t.event_id WHERE e.charity_id=$1 GROUP BY t.kind ORDER BY t.kind',[practice.charity_id]);
  ok(JSON.stringify(tables)===JSON.stringify([{kind:'center',n:1},{kind:'platinum',n:2},{kind:'standard',n:1}]),'actual tables match selected mix');
  const [s] = await sql('SELECT count(*)::int n,sum(p.asking_cents)::int gross FROM positions p JOIN tables t ON t.id=p.table_id JOIN events e ON e.id=t.event_id WHERE e.charity_id=$1',[practice.charity_id]);
  ok(s.n===23 && s.gross===501075,'23 actual ad spaces and chosen prices saved');
  const [e]=await sql('SELECT * FROM events WHERE charity_id=$1',[practice.charity_id]);
  ok(e.event_time==='18:30:00' && e.participants===80 && e.planned_helpers===12,'time attendance and helper plan saved');
  await p.request.post(B+'/welcome/step',{form:finalForm});
  ok((await sql('SELECT count(*)::int n FROM tables WHERE event_id=$1',[e.id]))[0].n===4,'replaying final submit creates no duplicate tables');
  await p.goto(B+'/event'); ok(await p.inputValue('[name=event_time]')==='18:30','event time editable later');
  await p.goto(B+'/team'); await p.fill('[name=email]','helper@practice.test'); await submit(p,'form[action="/team/invite"] button');
  const helperInvite=await p.inputValue('#sl');
  ok((await sql("SELECT count(*)::int n FROM users WHERE email='helper@practice.test'"))[0].n===0 && (await sql("SELECT count(*)::int n FROM account_links WHERE email='helper@practice.test'"))[0].n===0,'practice invites leave real email addresses available');
  const helperContext=await browser.newContext({viewport:{width:360,height:800}}); const hp=await helperContext.newPage();
  await hp.goto(helperInvite.replace(/^https:\/\/[^/]+/,B)); await join(hp,'Practice Helper');
  ok((await hp.locator('h1').innerText()).includes('Welcome to your team'),'invited salesperson receives short introduction');
  for(let i=0;i<3;i++) await submit(hp,'form[action="/welcome/sales"] button');
  ok(hp.url()===B+'/','salesperson completes intro to dashboard');
  ok((await hp.request.get(B+'/practice')).status()===403,'salesperson cannot start owner practice hub');
  ok((await hp.request.get(B+'/admin')).status()===403,'practice salesperson has no administrator access');
  ok(!((await hp.locator('body').innerText()).includes('Money by table')),'salesperson sees no manager money card');
  const [realTable] = await sql("SELECT t.id FROM tables t JOIN events e ON e.id=t.event_id JOIN charities c ON c.id=e.charity_id WHERE NOT c.is_practice LIMIT 1");
  ok((await p.request.get(B+'/tables/'+realTable.id)).status()===404,'practice manager cannot open a real charity table');
  const csrf = await p.locator('[name=csrf]').first().inputValue();
  const cross=await p.request.post(B+'/team/invite',{form:{csrf,email:'second@practice.test'},headers:{Origin:'https://other.test',Accept:'application/json'}});
  ok(cross.status()===403,'cross-origin invitation blocked');
  await p.goto(B+'/'); await submit(p,'form[action="/practice/exit"] button');
  ok(await p.getByText('Sponsorships across charities',{exact:true}).isVisible(),'leaving practice restores owner login');
  ok(!((await p.locator('body').innerText()).includes('Community Fundraiser')),'practice event excluded from real portfolio');
  ok(before===JSON.stringify(await sql("SELECT c.id,(SELECT count(*) FROM tables t JOIN events e ON e.id=t.event_id WHERE e.charity_id=c.id)::int tables FROM charities c WHERE NOT is_practice ORDER BY c.id")),'real charity table counts unchanged');
  await p.goto(B+'/admin'); ok(!((await p.locator('body').innerText()).includes('Practice Manager')),'practice accounts hidden from real account list');
  // Direct salesperson practice invitation uses exactly the same intro.
  await p.goto(B+'/practice'); await submit(p,'form:has([value=sales]) button'); await join(p,'Direct Practice Sales');
  ok((await p.locator('h1').innerText())==='Welcome to your team','owner can preview salesperson invitation and intro');
  await p.screenshot({path:'/tmp/welcome-shots/sales-welcome.png',fullPage:true});for(let i=0;i<3;i++)await submit(p,'form[action="/welcome/sales"] button');ok((await p.locator('[data-my-goal]').innerText()).includes('$9,978'),'direct salesperson practice includes a sample target');ok(await p.locator('[data-top-sellers] li').count()===3,'direct salesperson practice includes three sample sellers');
  await submit(p,'form[action="/practice/exit"] button');
  // Existing manager invitation must not rebuild an event already containing tables.
  const tk=sec.token(), [demo]=await sql("SELECT e.id,e.charity_id FROM events e JOIN charities c ON c.id=e.charity_id WHERE c.slug='demo' ORDER BY e.created_at LIMIT 1");
  await sql("INSERT INTO account_links(id,token_hash,kind,email,charity_id,role,event_id) VALUES(gen_random_uuid(),$1,'invite',$4,$2,'manager',$3)",[sec.digest(tk),demo.charity_id,demo.id,'existing-manager-'+Date.now()+'@test.local']);
  const nc=await browser.newContext();const np=await nc.newPage();await np.goto(B+'/join?token='+tk);await join(np,'Existing Manager');
  ok(await np.getByRole('heading',{name:'Your event is already set up'}).isVisible(),'existing event receives safe orientation');
  await submit(np,'form[action="/welcome/finish"] button');ok(np.url()===B+'/','existing manager can open dashboard');
  // Partial setup, multiple tabs, validation, zero advertising and restart.
  await p.goto(B+'/practice');await submit(p,'form:has([value=manager]) button');await join(p,'Second Practice');
  const second = await c.newPage();await second.goto(B+'/welcome');
  await p.fill('[name=name]','Saved in first tab');await p.waitForFunction(()=>document.querySelector('[data-welcome-save]').textContent.startsWith('Progress saved'));
  await second.fill('[name=name]','Stale other tab');await second.waitForFunction(()=>document.querySelector('[data-welcome-save]').textContent.includes('another tab'));
  ok((await second.locator('[data-welcome-save]').innerText()).includes('Refresh'),'stale autosave is rejected instead of overwriting');
  await second.close();await step(p);await step(p);await step(p,{total:'2'});await step(p,{sponsored:'0'});await step(p);await step(p);await step(p);await step(p,{helpers:'0'});
  ok((await p.locator('.welcome-flow').innerText()).includes('Potential advertising revenue: $0'),'zero advertising produces zero revenue');await step(p);
  const [z]=await sql("SELECT count(*)::int n FROM positions p JOIN tables t ON t.id=p.table_id JOIN events e ON e.id=t.event_id JOIN charities c ON c.id=e.charity_id JOIN users u ON u.charity_id=c.id WHERE u.name='Second Practice'");ok(z.n===0,'no advertising creates no ad spaces');
  await submit(p,'form[action="/practice/start"] button');ok(p.url().includes('/join?token='),'start over opens fresh invitation');
  await submit(p,'form[action="/practice/exit"] button');
  // Manager setup must also work without JavaScript.
  const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});const jp=await nojs.newPage();
  await jp.goto(B+'/login');await jp.fill('[name=email]','admin@test.local');await jp.fill('[name=password]','AdminPass12345');await submit(jp);
  await jp.goto(B+'/practice');await submit(jp,'form:has([value=manager]) button');await join(jp,'No Script Manager');
  await step(jp,{name:'No script event'});ok(jp.url().endsWith('step=2'),'Continue saves without JavaScript');
  for (const width of [360,390,768,1360]) {
    await jp.setViewportSize({width,height:900});
    ok(await jp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'setup has no horizontal overflow at '+width);
  }
  await browser.close();await pool.end();ok(errors.length===0,'no browser JavaScript errors');console.log('Welcome checks passed:',count);
})().catch(async e=>{console.error(e);await pool.end();process.exit(1);});
