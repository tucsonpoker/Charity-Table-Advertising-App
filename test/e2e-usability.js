'use strict';
// Destructive fixtures are allowed ONLY against a local test database. Never production.
// TEST_DATABASE_URL=postgres://... BASE=http://localhost:4000 node test/e2e-usability.js
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { chromium } = require('playwright');
const { randomUUID: uid } = require('crypto');
const sec = require('../lib/security');
const B = process.env.BASE || 'http://localhost:4000';
const D = process.env.TEST_DATABASE_URL;
if (!D || !['localhost', '127.0.0.1'].includes(new URL(D).hostname) || !['localhost', '127.0.0.1'].includes(new URL(B).hostname)) throw Error('Requires an explicit LOCAL test database and app.');
const pool = new Pool({ connectionString: D });
const q = async (text, params = []) => (await pool.query(text, params)).rows;
let browser, passed = 0;
function ok(value, message) { assert.ok(value, message); passed++; console.log('pass:', message); }
async function submit(p, action) { try { await Promise.all([p.waitForNavigation({timeout:15000}), p.locator(`form[action="${action}"] button:not([type=button])`).click()]); } catch(e) { console.log('SUBMIT FAILED', action, p.url(), await p.locator('form').evaluateAll(fs=>fs.map(f=>({action:f.action,sent:f.dataset.sent,invalid:Array.from(f.elements).filter(e=>e.validity&&!e.validity.valid).map(e=>({name:e.name,value:e.value,error:e.validationMessage}))})))); throw e; } }
async function login(p, email) { await p.goto(B + '/login'); await p.fill('[name=email]', email); await p.fill('[name=password]', 'UsabilityTest12345'); await submit(p, '/login'); }
async function data(p, selector) { return p.locator(selector).evaluate(f => Object.fromEntries(new FormData(f))); }
(async () => {
  const cid = uid(), eid = uid(), manager = uid(), seller = uid(), seller2 = uid();
  const suffix = cid.slice(0, 8), leadEmail = `lead-${suffix}@test.local`, salesEmail = `sales-${suffix}@test.local`, otherEmail = `other-${suffix}@test.local`;
  await q('INSERT INTO charities(id,name,slug) VALUES($1,$2,$3)', [cid, 'Usability Test Charity', 'usability-' + suffix]);
  await q('INSERT INTO events(id,charity_id,name) VALUES($1,$2,$3)', [eid, cid, 'Usability Event']);
  for (const [id,email,role] of [[manager,leadEmail,'manager'],[seller,salesEmail,'sales'],[seller2,otherEmail,'sales']]) {
    await q('INSERT INTO users(id,email,name,password_hash,role,charity_id) VALUES($1,$2,$3,$4,$5,$6)', [id,email,role==='manager'?'Test Manager':'Test Volunteer',sec.hashPassword('UsabilityTest12345'),role,cid]);
    await q('INSERT INTO event_members(event_id,user_id) VALUES($1,$2)', [eid,id]);
  }
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const mc = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await mc.newPage(); const errors=[]; m.on('pageerror',e=>errors.push(e.message));
  const setupStart=Date.now(); await login(m, leadEmail);
  ok((await m.textContent('main')).includes('Get ready to sell'), 'new manager sees next setup step');
  await m.goto(B + '/event'); await m.fill('[name=event_date]','2027-06-01'); await m.fill('[name=deadline]','2027-05-20'); await submit(m,'/events/edit');
  await m.goto(B + '/tables/new'); await submit(m,'/tables/new'); await m.goto(B + '/');
  ok((await m.textContent('main')).includes('Ready to sell · 3 of 3'), 'setup checklist updates and permits selling');
  console.log('Automated setup elapsed seconds:', ((Date.now()-setupStart)/1000).toFixed(1));
  const positions=await q('SELECT p.id,p.code,t.id table_id FROM positions p JOIN tables t ON t.id=p.table_id WHERE t.event_id=$1 ORDER BY p.code',[eid]);
  const vc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}); const v=await vc.newPage(); await login(v,salesEmail);
  ok(!(await v.content()).includes('Money by table'), 'volunteer cannot see charity financial card');
  const leadStart=Date.now(); await v.goto(B+'/sponsors/new'); await v.fill('[name=company]','Repeat Buyer'); await v.fill('[name=phone]','5205550101'); await v.fill('[name=note]','PRIVATE USABILITY NOTE'); await submit(v,'/sponsors/new');
  const prospect=(await q('SELECT id FROM workspace_prospects WHERE event_id=$1 AND company=$2',[eid,'Repeat Buyer']))[0].id;
  console.log('Automated add-lead seconds:',((Date.now()-leadStart)/1000).toFixed(1));
  await v.goto(B+'/position/'+positions[0].id+'?lead='+prospect);
  ok(await v.inputValue('[name=lead_id]')===prospect && await v.locator('[name=company]').isDisabled(), 'preselected sponsor avoids entering contact details again');
  const saleStart=Date.now(); const saleData=await data(v,'form[action$="/sell"]'); await submit(v,'/position/'+positions[0].id+'/sell');
  ok((await v.textContent('main')).includes('Next steps'), 'saved sale offers artwork, another sale and follow-ups');
  console.log('Automated reused-sponsor sale seconds:',((Date.now()-saleStart)/1000).toFixed(1));
  const replay=await v.request.post(B+'/position/'+positions[0].id+'/sell',{headers:{Accept:'application/json'},form:saleData});
  ok(replay.ok() && (await replay.json()).redirect, 'same sale request can be retried after a lost response');
  await v.goto(B+'/position/'+positions[1].id); await v.fill('[data-sponsor-search]','repeat');
  ok(await v.locator('[name=lead_id] option').count()===2,'sale search includes a previous buyer');
  await v.selectOption('[name=lead_id]',prospect); await submit(v,'/position/'+positions[1].id+'/sell');
  ok(Number((await q('SELECT count(*) n FROM sponsors WHERE charity_id=$1',[cid]))[0].n)===1,'two purchases reuse one sponsor record');
  await v.goto(B+'/position/'+positions[2].id); await v.fill('[name=company]',' repeat   buyer '); await v.fill('[name=phone]','5205550101');
  await v.locator('form[action$="/sell"] button:not([type=button])').click(); await v.waitForSelector('[data-form-error]');
  ok((await v.textContent('[data-form-error]')).includes('already') && await v.inputValue('[name=company]')===' repeat   buyer ','duplicate warning retains unsaved form entries');
  await v.check('[name=separate_business]'); await submit(v,'/position/'+positions[2].id+'/sell');
  ok(Number((await q('SELECT count(*) n FROM sponsors WHERE charity_id=$1',[cid]))[0].n)===2,'explicit separate business may use same normalized name');
  await v.goto(B+'/position/'+positions[3].id); await v.fill('[name=company]','Offline Business'); await v.fill('[name=phone]','5205550102');
  await vc.setOffline(true); await v.locator('form[action$="/sell"] button:not([type=button])').click(); await v.waitForSelector('[data-form-error]');
  ok(await v.inputValue('[name=company]')==='Offline Business' && await v.locator('form[action$="/sell"] button:not([type=button])').isEnabled(),'offline failure preserves entries and enables retry');
  await vc.setOffline(false); await submit(v,'/position/'+positions[3].id+'/sell');
  ok((await v.textContent('main')).includes('Offline Business'),'reconnection saves preserved sale');
  // Simulate response disappearing AFTER server commits, then retry the identical form.
  await v.goto(B+'/position/'+positions[4].id); await v.selectOption('[name=lead_id]',prospect);
  await v.route('**/position/'+positions[4].id+'/sell',async route=>{await route.fetch();await route.abort('failed');},{times:1});
  await v.locator('form[action$="/sell"] button:not([type=button])').click(); await v.waitForSelector('[data-form-error]');
  await submit(v,'/position/'+positions[4].id+'/sell');
  ok(Number((await q("SELECT count(*) n FROM audit WHERE actor_id=$1 AND action='sale' AND details LIKE $2",[seller,positions[4].id+' %']))[0].n)===1,'lost successful response and retry create exactly one audit/sale');
  // Race two volunteers for one space with distinct form request IDs.
  const oc=await browser.newContext(); const o=await oc.newPage(); await login(o,otherEmail);
  await v.goto(B+'/position/'+positions[5].id); await o.goto(B+'/position/'+positions[5].id);
  await v.selectOption('[name=lead_id]',prospect);await o.selectOption('[name=lead_id]',prospect);
  const [d1,d2]=await Promise.all([data(v,'form[action$="/sell"]'),data(o,'form[action$="/sell"]')]);
  const results=await Promise.all([v.request.post(B+'/position/'+positions[5].id+'/sell',{headers:{Accept:'application/json'},form:d1}),o.request.post(B+'/position/'+positions[5].id+'/sell',{headers:{Accept:'application/json'},form:d2})]);
  ok(results.filter(r=>r.status()===200).length===1 && results.filter(r=>r.status()===409).length===1,'simultaneous sales: one winner and understandable conflict');
  // Shared notes, owner-only notes and financial restrictions across phone widths.
  await m.goto(B+'/sponsors/'+prospect);ok(!(await m.content()).includes('PRIVATE USABILITY NOTE'),'manager cannot see volunteer private note');
  await v.goto(B+'/position/'+positions[6].id);await v.fill('[name=company]','Needs Contact');await v.locator('form[action$="/sell"] button:not([type=button])').click();
  ok((await v.textContent('[data-form-error]')).includes('phone number or email'),'missing contact validated before request');
  for(const width of [360,390,768]) { await v.setViewportSize({width,height:844}); for(const path of ['/','/tables?sell=1','/sponsors','/my','/more','/position/'+positions[6].id]) {await v.goto(B+path);ok(await v.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`volunteer layout fits ${width}px ${path}`);} }
  // Matching contact details warn even when someone enters a different business name.
  await v.goto(B+'/sponsors/new'); await v.fill('[name=company]','Different Name Same Contact'); await v.fill('[name=phone]','(520) 555-0101');
  await v.locator('form[action="/sponsors/new"] button').click(); await v.waitForSelector('[data-form-error]');
  ok((await v.textContent('[data-form-error]')).includes('matching name or contact'), 'shared contact triggers a duplicate warning without merging');
  const blank=await v.request.post(B+'/position/'+positions[7].id+'/sell',{headers:{Accept:'application/json'},form:{csrf:await v.inputValue('[name=csrf]'),lead_id:prospect,status:'sold',price:''}});
  ok(blank.status()===400,'blank agreed price rejected by the server');
  // Fractional asking prices are not rounded in the prefilled sale form.
  await q('UPDATE positions SET asking_cents=29950 WHERE id=$1',[positions[7].id]);
  await v.goto(B+'/position/'+positions[7].id);ok(await v.inputValue('[name=price]')==='299.50','sale form preserves cents in an asking price');
  for(const width of [360,390,768,1360]) { await m.setViewportSize({width,height:900}); for(const path of ['/','/team','/event','/tables','/sponsors']) {await m.goto(B+path);ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`manager layout fits ${width}px ${path}`);} }
  const ac=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const admin=await ac.newPage();
  await admin.goto(B+'/login');await admin.fill('[name=email]','admin@test.local');await admin.fill('[name=password]','AdminPass12345');await submit(admin,'/login');
  const olderEvent=uid();await q('INSERT INTO events(id,charity_id,name,event_date) VALUES($1,$2,$3,$4)',[olderEvent,cid,'Earlier event needs setup','2025-01-01']);
  await admin.goto(B+'/');ok((await admin.textContent('.attention')).includes('Earlier event needs setup'),'Cactus attention list includes older events');
  await admin.goto(B+'/admin#add-charity');ok(await admin.locator('#add-charity').evaluate(e=>e.open),'Add a charity shortcut opens the correct form');
  for(const width of [360,390,768,1360]) {await admin.setViewportSize({width,height:900});for(const path of ['/','/admin']){await admin.goto(B+path);ok(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Cactus layout fits ${width}px ${path}`);}}
  // Save screenshots for local visual review (not committed, no real data).
  if(process.env.SHOTS){const fs=require('fs');fs.mkdirSync(process.env.SHOTS,{recursive:true});await m.setViewportSize({width:390,height:844});await m.goto(B+'/');await m.screenshot({path:process.env.SHOTS+'/usability-manager.png',fullPage:true});await admin.setViewportSize({width:390,height:844});await admin.goto(B+'/');await admin.screenshot({path:process.env.SHOTS+'/usability-admin.png',fullPage:true});}
  // Use production approval locking and assert stale sale form cannot sell a locked table.
  await v.goto(B+'/position/'+positions[7].id); await v.selectOption('[name=lead_id]',prospect);const stale=await data(v,'form[action$="/sell"]');
  await q("UPDATE tables SET stage='submitted' WHERE id=$1",[positions[7].table_id]);
  const locked=await v.request.post(B+'/position/'+positions[7].id+'/sell',{headers:{Accept:'application/json'},form:stale});
  ok(locked.status()===409 && (await locked.json()).error.includes('locked'),'stale form cannot sell a production-locked table');
  await v.goto(B+'/tables?sell=1');ok((await v.textContent('main')).includes('No spaces available'),'quick-sale list excludes locked tables');
  ok(errors.length===0,'no manager browser errors');
  console.log('USABILITY CHECKS PASSED',passed);
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();await pool.end()});
