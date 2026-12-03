'use strict';
// Fast checks that need no database: run with `npm test`.
const test = require('node:test');
const assert = require('node:assert');
const image = require('../lib/image');
const sec = require('../lib/security');
const ui = require('../lib/ui');

function png(w, h) { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }

test('artwork: small PNG is flagged, large PNG passes', () => {
  assert.equal(image.grade(png(300, 200), 'image/png').quality, 'low');
  assert.equal(image.grade(png(2400, 1600), 'image/png').quality, 'good');
});
test('artwork: renamed text file is rejected', () => {
  assert.equal(image.looksLike(Buffer.from('hello, this is not an image'), 'image/png'), false);
  assert.equal(image.looksLike(png(10, 10), 'image/png'), true);
  assert.equal(image.looksLike(Buffer.from('%PDF-1.7 ...'), 'application/pdf'), true);
  assert.equal(image.looksLike(Buffer.from('<?xml version="1.0"?><svg xmlns="x"></svg>'), 'image/svg+xml'), true);
});
test('passwords: hash and verify', () => {
  const h = sec.hashPassword('correct horse battery');
  assert.ok(sec.verifyPassword('correct horse battery', h));
  assert.ok(!sec.verifyPassword('wrong', h));
});
test('sign-in failures are counted per key and cleared', () => {
  const k = 'test:' + Math.random();
  for (let i = 0; i < 8; i++) sec.recordFailure(k, 60e3);
  assert.equal(sec.failures(k), 8);
  sec.clearFailures(k);
  assert.equal(sec.failures(k), 0);
});
test('escaping blocks script tags', () => {
  assert.equal(sec.esc('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
});
test('asset version is a content fingerprint', () => {
  assert.match(ui.ASSET_V, /^[0-9a-f]{10}$/);
});
test('a malformed cookie does not crash the server', async () => {
  process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://invalid/none';
  const { handle } = require('../server');
  const http = require('http');
  const srv = http.createServer(handle).listen(0);
  const port = srv.address().port;
  const get = (cookie) => new Promise((resolve) => http.get({ port, path: '/login', headers: { cookie } }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); }).on('error', () => resolve(0)));
  const a = await get('sid=%');
  const b = await get('sid=%E0%A4%A; fl=%');
  srv.close();
  assert.ok(a > 0 && b > 0, 'server answered both requests');
});

const welcome = require('../lib/routes-welcome');
test('welcome revenue counts centers on all advertising tables and seats on premium only', () => {
  assert.deepEqual(welcome.totals({ sponsored: '4', premium: '4', center_price: '1999', seat_price: '299' }), { centers: 799600, seats: 1196000, perPremium: 498900, gross: 1995600, recommended: 1995600 });
  assert.equal(welcome.totals({ sponsored: '3', premium: '2', center_price: '1000.25', seat_price: '100.50' }).gross, 501075);
});
test('welcome rejects impossible counts and malformed dates/prices', () => {
  assert.ok(welcome.validate({ total: '4', sponsored: '5' }, 4));
  assert.ok(welcome.validate({ sponsored: '2', premium: '3' }, 5));
  assert.ok(welcome.validate({ helpers: '13' }, 8));
  assert.ok(welcome.validate({ name: 'Night', event_date: '2027-02-30' }, 1));
  assert.ok(welcome.validate({ sponsored: '1', center_price: '' }, 6));
  assert.ok(welcome.validate({ sponsored: '1', center_price: '100.001' }, 6));
  assert.equal(welcome.validate({ name: 'Night', event_date: '', event_time: '' }, 1), '');
  assert.equal(welcome.validate({ participants: '' }, 2), '');
  assert.equal(welcome.validate({ helpers: '0' }, 8), '');
});

const fund = require('../lib/fundraising');
test('service charges stay separate from gross and respect the confirmed table types', () => {
  assert.equal(fund.serviceCharge([{kind:'standard'},{kind:'center'},{kind:'platinum'}]),130000);
  assert.equal(fund.setupCharge({total:4,sponsored:3,premium:2}),190000);
});
test('payment and goal amount parser rejects blank, fractions of cents and negatives', () => {
  assert.equal(fund.dollars(''),null);assert.equal(fund.dollars('-1'),null);
  assert.equal(fund.dollars('1.001'),null);assert.equal(fund.dollars('100.50'),10050);
});
test('CSV quotes contacts and neutralizes spreadsheet formulas', () => {
  assert.ok(fund.csv([['=HYPERLINK("x")','Normal, name','+15555555555']]).includes("'=HYPERLINK"));
  assert.ok(fund.csv([['Normal, name']]).includes('"Normal, name"'));
});

test('calendar dates remain dates regardless of the server timezone', () => {
  assert.equal(require('pg').types.getTypeParser(1082)('2027-04-15'),'2027-04-15');
  assert.equal(ui.dateOnly('2027-04-15'),'2027-04-15');
  assert.ok(ui.fmtDate('2027-04-15').includes('15'));
});
