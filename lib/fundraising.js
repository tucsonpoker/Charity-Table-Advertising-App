'use strict';
// Confirmed service rates. Never expose these helpers to sponsor/salesperson pages.
const CHARGES = Object.freeze({ standard: 15000, center: 55000, platinum: 60000 });
const serviceCharge = tables => tables.reduce((n,t) => n + (CHARGES[t.kind] || 0), 0);
const setupCharge = d => (Number(d.total) - Number(d.sponsored)) * CHARGES.standard + (Number(d.sponsored) - Number(d.premium)) * CHARGES.center + Number(d.premium) * CHARGES.platinum;
const dollars = (v, max = 1000000) => {
  if (!/^\d+(\.\d{1,2})?$/.test(String(v ?? '').trim())) return null;
  const n = Math.round(Number(v) * 100);
  return Number.isSafeInteger(n) && n >= 0 && n <= max * 100 ? n : null;
};
// Spreadsheet exports must not execute user-provided formulas.
const csvCell = v => { let s = String(v ?? ''); if (/^[\s]*[=+@-]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g,'""') + '"'; };
const csv = rows => '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
const saleVersion = p => require('./security').digest([p.id,p.status,p.agreed_cents,p.paid_cents,p.seller_id,p.sponsor_id].join('|'));
module.exports = { CHARGES, serviceCharge, setupCharge, dollars, csv, saleVersion };
