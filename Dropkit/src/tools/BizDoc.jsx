// Business document generator: invoices, receipts, quotes, POs, packing slips, expense reports, timesheets, credit notes.
// One editor + live preview, configured per document type. PDFs are drawn with pdf-lib (real, selectable text).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Download, Printer, Upload, RotateCcw, X, Save } from 'lucide-react';
import { downloadBlob, escHtml } from '../lib/util.js';

const today = (add = 0) => { const d = new Date(Date.now() + add * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'SGD', 'AED', 'NZD', 'ZAR', 'BRL', 'MXN', 'SEK', 'NOK', 'DKK', 'PLN', 'HKD', 'KRW', 'NGN', 'KES', 'PHP', 'IDR', 'MYR', 'THB', 'TRY', 'SAR', 'ILS'];
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };

/* ---------- per-document configuration ---------- */
const ITEM = [{ k: 'desc', label: 'Description', w: 5 }, { k: 'qty', label: 'Qty', type: 'num', w: 1, def: 1 }, { k: 'price', label: 'Unit price', type: 'money', w: 1.6, def: 0 }];
const qtyPrice = (r) => num(r.qty) * num(r.price);
const CFG = {
  'invoice-generator': { title: 'INVOICE', prefix: 'INV-', parties: [['seller', 'From'], ['client', 'Bill to']], meta: [['date', 'Invoice date', 'date', 0], ['due', 'Due date', 'date', 14], ['ref', 'PO / reference']], cols: ITEM, amount: qtyPrice, totals: { discount: true, tax: true, shipping: true, paid: true }, notes: 'Thank you for your business!', terms: 'Payment due within 14 days. Please include the invoice number with your payment.', bank: true },
  'proforma-invoice': { title: 'PROFORMA INVOICE', prefix: 'PF-', parties: [['seller', 'From'], ['client', 'Bill to'], ['ship', 'Ship to']], meta: [['date', 'Date', 'date', 0], ['due', 'Valid until', 'date', 30], ['ref', 'Reference'], ['incoterms', 'Delivery terms']], cols: ITEM, amount: qtyPrice, totals: { discount: true, tax: true, shipping: true }, notes: 'This is a proforma invoice: a quotation in invoice format. It is not a demand for payment and not a tax invoice.', terms: 'Prices valid until the date above. Goods ship after payment is received.', bank: true },
  'quote-generator': { title: 'QUOTE', prefix: 'Q-', parties: [['seller', 'From'], ['client', 'Prepared for']], meta: [['date', 'Date', 'date', 0], ['due', 'Valid until', 'date', 30], ['ref', 'Project']], cols: ITEM, amount: qtyPrice, totals: { discount: true, tax: true, shipping: true }, notes: 'We look forward to working with you.', terms: 'This estimate is valid until the date above. Final cost may vary if the scope changes.', signature: 'Accepted by (name, signature, date)' },
  'receipt-generator': { title: 'RECEIPT', prefix: 'RCPT-', parties: [['seller', 'Received by'], ['client', 'Received from']], meta: [['date', 'Payment date', 'date', 0], ['method', 'Payment method', 'select', 'Card', ['Cash', 'Card', 'Bank transfer', 'Cheque', 'PayPal', 'UPI', 'Other']], ['ref', 'Transaction ID']], cols: ITEM, amount: qtyPrice, totals: { discount: true, tax: true, paidFull: true }, notes: 'Thank you for your payment.', terms: '', stamp: 'PAID' },
  'bill-generator': { title: 'BILL', prefix: 'B-', parties: [['seller', 'Shop / business'], ['client', 'Customer']], meta: [['date', 'Date', 'date', 0], ['table', 'Table / counter']], cols: ITEM, amount: qtyPrice, totals: { discount: true, tax: true, tip: true }, notes: 'Thank you! Please visit again.', terms: '' },
  'credit-note': { title: 'CREDIT NOTE', prefix: 'CN-', parties: [['seller', 'From'], ['client', 'Credit to']], meta: [['date', 'Date', 'date', 0], ['ref', 'Original invoice #'], ['reason', 'Reason', 'select', 'Returned goods', ['Returned goods', 'Overcharge / pricing error', 'Damaged goods', 'Service not delivered', 'Discount after invoice', 'Other']]], cols: ITEM, amount: qtyPrice, totals: { tax: true, credit: true }, notes: 'This credit can be applied to future invoices or refunded on request.', terms: '' },
  'purchase-order': { title: 'PURCHASE ORDER', prefix: 'PO-', parties: [['seller', 'Buyer'], ['client', 'Vendor'], ['ship', 'Ship to']], meta: [['date', 'Order date', 'date', 0], ['due', 'Delivery by', 'date', 14], ['shipvia', 'Ship via'], ['payterms', 'Payment terms', 'text', 'Net 30']], cols: [{ k: 'sku', label: 'SKU', w: 1.3 }, ...ITEM], amount: qtyPrice, totals: { discount: true, tax: true, shipping: true }, notes: 'Please confirm receipt of this order and the expected delivery date.', terms: 'Goods must match the description and quantities above. Include the PO number on all invoices and shipping documents.', signature: 'Authorized by' },
  'packing-slip': { title: 'PACKING SLIP', prefix: 'PS-', parties: [['seller', 'From'], ['ship', 'Ship to']], meta: [['date', 'Ship date', 'date', 0], ['ref', 'Order #'], ['shipvia', 'Carrier'], ['tracking', 'Tracking #']], cols: [{ k: 'sku', label: 'SKU', w: 1.4 }, { k: 'desc', label: 'Item', w: 5 }, { k: 'qty', label: 'Ordered', type: 'num', w: 1.1, def: 1 }, { k: 'shipped', label: 'Shipped', type: 'num', w: 1.1, def: 1 }], qtyTotals: ['qty', 'shipped'], notes: 'Thank you for your order! Please check the contents against this slip.', terms: '', noMoney: true },
  'expense-report': { title: 'EXPENSE REPORT', prefix: 'EXP-', parties: [['seller', 'Employee'], ['client', 'Submitted to']], meta: [['period', 'Period'], ['date', 'Submitted', 'date', 0], ['dept', 'Department'], ['purpose', 'Business purpose']], cols: [{ k: 'date', label: 'Date', type: 'date', w: 1.5 }, { k: 'cat', label: 'Category', type: 'select', w: 1.6, options: ['Travel', 'Lodging', 'Meals', 'Transport', 'Fuel', 'Office', 'Software', 'Client', 'Other'], def: 'Travel' }, { k: 'desc', label: 'Description', w: 3.6 }, { k: 'amount', label: 'Amount', type: 'money', w: 1.5, def: 0 }], amount: (r) => num(r.amount), hideAmountCol: true, totals: { advance: true }, notes: 'Receipts attached.', terms: '', signature: 'Approved by', byCategory: true, noSharedSeller: true },
  'invoice-hours': { title: 'INVOICE', prefix: 'INV-', parties: [['seller', 'From'], ['client', 'Bill to']], meta: [['date', 'Invoice date', 'date', 0], ['due', 'Due date', 'date', 14], ['period', 'Period']], cols: [{ k: 'date', label: 'Date', type: 'date', w: 1.5 }, { k: 'desc', label: 'Work done', w: 4.2 }, { k: 'hours', label: 'Hours', type: 'num', w: 1, def: 1 }, { k: 'rate', label: 'Rate / h', type: 'money', w: 1.3, def: 50 }], amount: (r) => num(r.hours) * num(r.rate), qtyTotals: ['hours'], totals: { discount: true, tax: true, paid: true }, notes: 'Thank you!', terms: 'Payment due within 14 days.', bank: true, hoursInput: true },
};

function blankDoc(slug, cfg) {
  const meta = {}; cfg.meta.forEach(([k, , type, d]) => { meta[k] = type === 'date' ? today(d ?? 0) : type === 'select' ? d : (typeof d === 'string' ? d : ''); });
  meta.number = `${cfg.prefix}${new Date().getFullYear()}-001`;
  const row = (o) => Object.fromEntries(cfg.cols.map((c) => [c.k, o[c.k] ?? c.def ?? '']));
  const samples = {
    'packing-slip': [row({ sku: 'MUG-01', desc: 'Ceramic mug, black', qty: 2, shipped: 2 }), row({ sku: 'TEE-M', desc: 'T-shirt, size M', qty: 1, shipped: 1 })],
    'expense-report': [row({ date: today(-3), cat: 'Travel', desc: 'Train to client site', amount: 64.5 }), row({ date: today(-3), cat: 'Meals', desc: 'Lunch with client', amount: 38.2 })],
    'invoice-hours': [row({ date: today(-2), desc: 'Design review and fixes', hours: 3.5, rate: 60 }), row({ date: today(-1), desc: 'Implementation', hours: 5, rate: 60 })],
    'purchase-order': [row({ sku: 'PAP-A4', desc: 'A4 paper, 500 sheets', qty: 10, price: 5.99 }), row({ sku: 'TON-12', desc: 'Toner cartridge', qty: 2, price: 79 })],
  };
  return {
    v: 1, slug, currency: 'USD', locale: 'en-US', paper: 'a4', accent: '#1f2937', logo: '',
    seller: { name: 'Your Company', addr: '123 Main Street\nSpringfield, 12345', email: '', phone: '', taxId: '' },
    client: { name: 'Client Name', addr: '456 Client Ave\nMetropolis, 67890', email: '', phone: '', taxId: '' },
    ship: { name: '', addr: '', email: '', phone: '', taxId: '' },
    meta, items: samples[slug] ?? [row({ desc: 'Website design', qty: 1, price: 1200 }), row({ desc: 'Hosting (12 months)', qty: 12, price: 15 })],
    taxRate: slug === 'packing-slip' || slug === 'expense-report' ? 0 : 10, taxLabel: 'Tax', taxInclusive: false, discount: 0, discountType: 'pct', shipping: 0, paid: 0, tip: 0, advance: 0,
    notes: cfg.notes ?? '', terms: cfg.terms ?? '', bank: '',
  };
}

/** Rounds to the currency's smallest unit, so the printed lines always add up to the printed total. */
const rounder = (cur) => { let d = 2; try { d = new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch { /* unknown code */ } const f = 10 ** d; return (v) => (Math.sign(v) * Math.round(+(Math.abs(v) * f).toPrecision(15))) / f; };
function computeTotals(doc, cfg) {
  const r2 = rounder(doc.currency);
  const amounts = doc.items.map((r) => (cfg.amount ? r2(cfg.amount(r)) : 0));
  const sub = r2(amounts.reduce((a, b) => a + b, 0));
  const disc = cfg.totals?.discount ? Math.min(Math.max(0, sub), r2(doc.discountType === 'pct' ? (sub * num(doc.discount)) / 100 : num(doc.discount))) : 0; // never more than the subtotal
  const base = sub - disc; const rate = cfg.totals?.tax ? num(doc.taxRate) : 0;
  const tax = r2(doc.taxInclusive ? base - base / (1 + rate / 100) : (base * rate) / 100);
  const ship = cfg.totals?.shipping ? num(doc.shipping) : 0; const tip = cfg.totals?.tip ? num(doc.tip) : 0;
  const total = r2((doc.taxInclusive ? base : base + tax) + ship + tip);
  const paid = cfg.totals?.paidFull ? total : cfg.totals?.paid ? num(doc.paid) : 0;
  const adv = cfg.totals?.advance ? num(doc.advance) : 0;
  const qty = Object.fromEntries((cfg.qtyTotals ?? []).map((k) => [k, doc.items.reduce((a, r) => a + num(r[k]), 0)]));
  return { amounts, sub, disc, tax, rate, ship, tip, total, paid, balance: r2(total - paid - adv), adv, qty };
}

/* ---------- formatting ---------- */
const money = (v, doc) => { try { return new Intl.NumberFormat(doc.currency === 'INR' && (doc.locale || 'en-US') === 'en-US' ? 'en-IN' : doc.locale || 'en-US', { style: 'currency', currency: doc.currency }).format(v); } catch { return `${doc.currency} ${v.toFixed(2)}`; } };
const fmtDate = (s, doc) => { if (!s) return ''; const d = new Date(s + 'T00:00'); return Number.isNaN(+d) ? s : d.toLocaleDateString(doc.locale || 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }); };
const cell = (c, r, doc) => (c.type === 'money' ? money(num(r[c.k]), doc) : c.type === 'date' ? fmtDate(r[c.k], doc) : c.type === 'num' ? String(num(r[c.k]).toLocaleString(doc.locale || 'en-US', { maximumFractionDigits: 2 })) : String(r[c.k] ?? ''));
function totalRows(doc, cfg, T) {
  if (cfg.noMoney) return Object.entries(T.qty).map(([k, v]) => [`Total ${cfg.cols.find((c) => c.k === k).label.toLowerCase()}`, String(v), false]);
  const r = [];
  if (cfg.qtyTotals) Object.entries(T.qty).forEach(([k, v]) => r.push([`Total ${cfg.cols.find((c) => c.k === k).label.toLowerCase()}`, v.toLocaleString(undefined, { maximumFractionDigits: 2 }), false]));
  r.push(['Subtotal', money(T.sub, doc), false]);
  if (T.disc) r.push([`Discount${doc.discountType === 'pct' ? ` (${num(doc.discount)}%)` : ''}`, '−' + money(T.disc, doc), false]);
  if (cfg.totals?.tax && T.rate) r.push([`${doc.taxLabel || 'Tax'} (${T.rate}%${doc.taxInclusive ? ', included' : ''})`, money(T.tax, doc), false]);
  if (T.ship) r.push(['Shipping', money(T.ship, doc), false]);
  if (T.tip) r.push(['Tip / service', money(T.tip, doc), false]);
  if (cfg.totals?.credit) { r.push(['Total credit', money(T.total, doc), true]); return r; }
  if (cfg.totals?.advance) { r.push(['Total expenses', money(T.total, doc), !T.adv]); if (T.adv) { r.push(['Less advance', '−' + money(T.adv, doc), false]); r.push([T.balance >= 0 ? 'Reimbursement due' : 'Owed back to company', money(Math.abs(T.balance), doc), true]); } return r; }
  r.push(['Total', money(T.total, doc), !(T.paid && !cfg.totals?.paidFull)]);
  if (cfg.totals?.paidFull) r.push(['Amount paid', money(T.total, doc), true]);
  else if (T.paid) { r.push(['Paid', '−' + money(T.paid, doc), false]); r.push(['Balance due', money(T.balance, doc), true]); }
  return r;
}

/* ---------- HTML preview (also used for printing) ---------- */
function docHtml(doc, cfg, T) {
  const e = (s) => escHtml(s ?? '').replace(/\n/g, '<br>');
  const cols = cfg.cols.filter((c) => !(cfg.hideAmountCol && c.k === 'amount'));
  const showAmt = !!cfg.amount && !cfg.noMoney;
  const W = cols.reduce((a, c) => a + c.w, 0) + (showAmt ? 1.7 : 0);
  const party = ([k, label]) => { const p = doc[k]; if (!p?.name && !p?.addr) return ''; return `<div class="party"><div class="lbl">${e(label)}</div><b>${e(p.name)}</b><div>${e(p.addr)}</div>${p.email ? `<div>${e(p.email)}</div>` : ''}${p.phone ? `<div>${e(p.phone)}</div>` : ''}${p.taxId ? `<div>Tax ID: ${e(p.taxId)}</div>` : ''}</div>`; };
  const metaRows = [['Number', doc.meta.number], ...cfg.meta.map(([k, l, t]) => [l, t === 'date' ? fmtDate(doc.meta[k], doc) : doc.meta[k]])].filter(([, v]) => v);
  const right = (c) => c.type === 'num' || c.type === 'money';
  return `<div class="doc" style="--acc:${escHtml(doc.accent)}">
<div class="head"><div>${doc.logo ? `<img class="logo" src="${escHtml(doc.logo)}" alt="">` : ''}<div class="title">${e(cfg.title)}</div></div>
<table class="meta">${metaRows.map(([l, v]) => `<tr><td>${e(l)}</td><td>${e(v)}</td></tr>`).join('')}</table></div>
<div class="parties">${cfg.parties.map(party).join('')}</div>
<table class="items"><thead><tr>${cols.map((c) => `<th style="width:${(c.w / W) * 100}%;text-align:${right(c) ? 'right' : 'left'}">${e(c.label)}</th>`).join('')}${showAmt ? `<th style="width:${(1.7 / W) * 100}%;text-align:right">Amount</th>` : ''}</tr></thead>
<tbody>${doc.items.map((r, i) => `<tr>${cols.map((c) => `<td${right(c) ? ' class="n"' : ''} style="text-align:${right(c) ? 'right' : 'left'}">${e(cell(c, r, doc))}</td>`).join('')}${showAmt ? `<td class="n" style="text-align:right">${e(money(T.amounts[i], doc))}</td>` : ''}</tr>`).join('')}</tbody></table>
<div class="bottom"><div class="notes">${doc.notes ? `<div class="lbl">Notes</div><div>${e(doc.notes)}</div>` : ''}${doc.terms ? `<div class="lbl">Terms</div><div>${e(doc.terms)}</div>` : ''}${cfg.bank && doc.bank ? `<div class="lbl">Payment details</div><div>${e(doc.bank)}</div>` : ''}
${cfg.byCategory ? `<div class="lbl">By category</div><div>${Object.entries(doc.items.reduce((a, r) => { a[r.cat] = (a[r.cat] ?? 0) + num(r.amount); return a; }, {})).map(([k, v]) => `${e(k)}: ${e(money(v, doc))}`).join('<br>')}</div>` : ''}</div>
<table class="totals">${totalRows(doc, cfg, T).map(([l, v, b]) => `<tr class="${b ? 'grand' : ''}"><td>${e(l)}</td><td>${e(v)}</td></tr>`).join('')}</table></div>
${cfg.stamp ? `<div class="stamp">${e(cfg.stamp)}</div>` : ''}
${cfg.signature ? `<div class="sig"><div class="line"></div>${e(cfg.signature)}</div>` : ''}
</div>`;
}
const DOC_CSS = `.doc{font:12.5px/1.45 Helvetica,Arial,sans-serif;color:#1d1d1f;background:#fff;padding:36px 40px;position:relative}
.doc .head{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:3px solid var(--acc);padding-bottom:14px}
.doc .logo{max-height:56px;max-width:180px;display:block;margin-bottom:8px}.doc .title{font-size:26px;font-weight:800;letter-spacing:.04em;color:var(--acc)}
.doc .meta td{padding:1px 0 1px 14px}.doc .meta td:first-child{color:#6b7280;text-align:right}.doc .meta td:last-child{font-weight:600}
.doc .parties{display:flex;gap:24px;margin:18px 0}.doc .party{flex:1}.doc .lbl{font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280;margin:8px 0 2px}
.doc table.items{width:100%;border-collapse:collapse}.doc .items .n{white-space:nowrap;overflow-wrap:normal}.doc .items th{background:var(--acc);color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:.04em;padding:7px 8px}
.doc .items td{padding:7px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;overflow-wrap:anywhere}.doc .items tbody tr:nth-child(even) td{background:#f9fafb}
.doc .bottom{display:flex;gap:24px;justify-content:space-between;margin-top:14px}.doc .notes{flex:1;white-space:normal}.doc .totals{min-width:250px;border-collapse:collapse;align-self:flex-start}
.doc .totals td{padding:4px 8px}.doc .totals td:last-child{text-align:right;font-variant-numeric:tabular-nums}.doc .totals tr.grand td{font-weight:800;font-size:15px;border-top:2px solid var(--acc);color:var(--acc)}
.doc .stamp{position:absolute;top:120px;right:60px;border:4px solid #16a34a;color:#16a34a;font-size:28px;font-weight:900;padding:4px 16px;transform:rotate(-12deg);opacity:.75;letter-spacing:.1em}
.doc .sig{margin-top:46px;width:260px;color:#6b7280;font-size:11px}.doc .sig .line{border-top:1px solid #9ca3af;margin-bottom:4px}`;

/* ---------- PDF (pdf-lib, standard fonts) ---------- */
const WIN = new Set([...'€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ']);
const safe = (s) => String(s ?? '').replace(/₹/g, 'Rs.').replace(/[₩]/g, 'KRW ').replace(/[₦]/g, 'NGN ').replace(/[₱]/g, 'PHP ').replace(/[₺]/g, 'TRY ').replace(/[₪]/g, 'ILS ').replace(/[  ]/g, ' ').replace(/−/g, '-').replace(/[^\n\x20-\x7e\xa0-\xff]/g, (c) => (WIN.has(c) ? c : '?'));
/** Characters the PDF's built-in fonts can't draw (Hindi, Arabic, Chinese…). */
const lostInPdf = (doc) => { const all = JSON.stringify([doc.seller, doc.client, doc.ship, doc.meta, doc.items, doc.notes, doc.terms, doc.bank, doc.taxLabel]); return (safe(all).match(/\?/g)?.length ?? 0) > (all.match(/\?/g)?.length ?? 0); };
async function renderPdf(doc, cfg, T) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create(); pdf.setTitle(`${cfg.title} ${doc.meta.number}`); pdf.setCreator('Dropkit by Krudex'); pdf.setProducer('Dropkit by Krudex');
  const R = await pdf.embedFont(StandardFonts.Helvetica), B = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [PW, PH] = doc.paper === 'letter' ? [612, 792] : [595.28, 841.89]; const M = 42;
  const hex = (h) => { const n = parseInt(h.replace('#', ''), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
  const ACC = hex(doc.accent || '#1f2937'), INK = rgb(0.11, 0.11, 0.12), MUTED = rgb(0.42, 0.45, 0.5), LINE = rgb(0.9, 0.91, 0.92);
  let page = pdf.addPage([PW, PH]); let y = PH - M;
  const tw = (t, f, s) => f.widthOfTextAtSize(safe(t), s);
  const text = (t, x, yy, { f = R, s = 10, c = INK, align = 'left', w = 0 } = {}) => { const st = safe(t); const ww = tw(st, f, s); page.drawText(st, { x: align === 'right' ? x + w - ww : align === 'center' ? x + (w - ww) / 2 : x, y: yy, size: s, font: f, color: c }); };
  const wrap = (t, f, s, w) => { const out = []; for (const para of safe(t).split('\n')) { let line = ''; for (const word of para.split(/(\s+)/)) { const cand = line + word; if (tw(cand, f, s) <= w || !line.trim()) { if (tw(cand, f, s) > w && !line.trim()) { let chunk = ''; for (const ch of word) { if (tw(chunk + ch, f, s) > w) { out.push(chunk); chunk = ''; } chunk += ch; } line = chunk; } else line = cand; } else { out.push(line.trimEnd()); line = word.trimStart(); } } out.push(line.trimEnd()); } return out; };
  const ensure = (h) => { if (y - h < M + 20) { page = pdf.addPage([PW, PH]); y = PH - M; return true; } return false; };

  // header
  let logoH = 0;
  if (doc.logo) { try { const bytes = await (await fetch(doc.logo)).arrayBuffer(); const img = /^data:image\/png/.test(doc.logo) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); const s = Math.min(170 / img.width, 50 / img.height); page.drawImage(img, { x: M, y: y - img.height * s, width: img.width * s, height: img.height * s }); logoH = img.height * s + 8; } catch { /* unsupported logo format */ } }
  text(cfg.title, M, y - logoH - 22, { f: B, s: 22, c: ACC });
  const metaRows = [['Number', doc.meta.number], ...cfg.meta.map(([k, l, t]) => [l, t === 'date' ? fmtDate(doc.meta[k], doc) : doc.meta[k]])].filter(([, v]) => v);
  let my = y - 10; metaRows.forEach(([l, v]) => { const vw = Math.min(200, tw(v, B, 9.5)); text(v, PW - M - vw, my, { f: B, s: 9.5 }); text(l, PW - M - vw - 12 - tw(l, R, 9.5), my, { s: 9.5, c: MUTED }); my -= 14; });
  y = Math.min(y - logoH - 34, my - 6);
  page.drawRectangle({ x: M, y, width: PW - 2 * M, height: 2.5, color: ACC }); y -= 22;

  // parties
  const ps = cfg.parties.map(([k, l]) => [doc[k], l]).filter(([p]) => p?.name || p?.addr); const pw = (PW - 2 * M - (ps.length - 1) * 18) / Math.max(1, ps.length);
  let low = y; ps.forEach(([p, l], i) => { const x = M + i * (pw + 18); let py = y; text(l.toUpperCase(), x, py, { s: 8, c: MUTED }); py -= 14; if (p.name) { wrap(p.name, B, 10.5, pw).forEach((ln) => { text(ln, x, py, { f: B, s: 10.5 }); py -= 13; }); } [...wrap(p.addr, R, 9.5, pw), p.email, p.phone, p.taxId && `Tax ID: ${p.taxId}`].filter(Boolean).forEach((ln) => { text(ln, x, py, { s: 9.5 }); py -= 12.5; }); low = Math.min(low, py); });
  y = low - 14;

  // items table
  const cols = cfg.cols.filter((c) => !(cfg.hideAmountCol && c.k === 'amount')); const showAmt = !!cfg.amount && !cfg.noMoney;
  const all = [...cols, ...(showAmt ? [{ k: '__amt', label: 'Amount', type: 'money', w: 1.7 }] : [])]; const TW = PW - 2 * M; const W = all.reduce((a, c) => a + c.w, 0);
  const xs = []; let ax = M; all.forEach((c) => { xs.push([ax, (c.w / W) * TW]); ax += (c.w / W) * TW; });
  const head = () => { page.drawRectangle({ x: M, y: y - 6, width: TW, height: 20, color: ACC }); all.forEach((c, i) => text(c.label.toUpperCase(), xs[i][0] + 6, y, { f: B, s: 8, c: rgb(1, 1, 1), align: c.type === 'num' || c.type === 'money' ? 'right' : 'left', w: xs[i][1] - 12 })); y -= 22; };
  head();
  doc.items.forEach((r, ri) => {
    const vals = all.map((c) => (c.k === '__amt' ? money(T.amounts[ri], doc) : cell(c, r, doc)));
    const lines = vals.map((v, i) => wrap(v, R, 9.5, xs[i][1] - 12)); const h = Math.max(...lines.map((l) => l.length)) * 12 + 8;
    if (ensure(h + 10)) head();
    if (ri % 2) page.drawRectangle({ x: M, y: y - h + 10, width: TW, height: h, color: rgb(0.976, 0.98, 0.984) });
    lines.forEach((ls, i) => ls.forEach((ln, j) => text(ln, xs[i][0] + 6, y - j * 12, { s: 9.5, align: all[i].type === 'num' || all[i].type === 'money' ? 'right' : 'left', w: xs[i][1] - 12 })));
    y -= h; page.drawRectangle({ x: M, y: y + 9.5, width: TW, height: 0.6, color: LINE });
  });
  y -= 10;

  // totals (right) and notes (left)
  const tr = totalRows(doc, cfg, T); const tx = PW - M - 230; ensure(tr.length * 17 + 20); const top = y;
  tr.forEach(([l, v, big]) => { if (big) { y -= 4; page.drawRectangle({ x: tx, y: y + 12, width: 230, height: 1.6, color: ACC }); } text(l, tx + 4, y, { f: big ? B : R, s: big ? 12 : 9.5, c: big ? ACC : INK }); text(v, tx, y, { f: big ? B : R, s: big ? 12 : 9.5, c: big ? ACC : INK, align: 'right', w: 226 }); y -= big ? 20 : 15; });
  let ny = top; const nw = tx - M - 20;
  const block = (label, body) => { if (!body) return; if (ny < M + 40) { page = pdf.addPage([PW, PH]); ny = PH - M; } text(label.toUpperCase(), M, ny, { s: 8, c: MUTED }); ny -= 13; wrap(body, R, 9.5, nw).forEach((ln) => { if (ny < M + 20) { page = pdf.addPage([PW, PH]); ny = PH - M; } text(ln, M, ny, { s: 9.5 }); ny -= 12.5; }); ny -= 8; };
  block('Notes', doc.notes); block('Terms', doc.terms); if (cfg.bank) block('Payment details', doc.bank);
  if (cfg.byCategory) block('By category', Object.entries(doc.items.reduce((a, r) => { a[r.cat] = (a[r.cat] ?? 0) + num(r.amount); return a; }, {})).map(([k, v]) => `${k}: ${money(v, doc)}`).join('\n'));
  y = Math.min(y, ny);
  if (cfg.stamp) { const p0 = pdf.getPage(0); const { degrees } = await import('pdf-lib'); const sw = B.widthOfTextAtSize(cfg.stamp, 26); p0.drawRectangle({ x: PW - M - sw - 50, y: PH - 190, width: sw + 24, height: 38, borderColor: rgb(0.09, 0.64, 0.29), borderWidth: 3, rotate: degrees(10), borderOpacity: 0.75 }); p0.drawText(cfg.stamp, { x: PW - M - sw - 38, y: PH - 178, size: 26, font: B, color: rgb(0.09, 0.64, 0.29), rotate: degrees(10), opacity: 0.75 }); }
  if (cfg.signature) { ensure(60); y -= 40; page.drawRectangle({ x: M, y, width: 220, height: 0.8, color: MUTED }); text(cfg.signature, M, y - 12, { s: 8.5, c: MUTED }); }
  const pages = pdf.getPages(); if (pages.length > 1) pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, { x: PW / 2 - 10, y: 22, size: 8, font: R, color: MUTED }));
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}

/* ---------- editor UI ---------- */
const Field = ({ label, children, wide }) => <label style={{ display: 'grid', gap: 4, gridColumn: wide ? '1 / -1' : undefined }}><span className="label" style={{ margin: 0 }}>{label}</span>{children}</label>;
function PartyEdit({ p, set, label }) {
  const f = (k) => ({ value: p[k] ?? '', onChange: (e) => set({ ...p, [k]: e.target.value }) });
  return (
    <div className="panel" style={{ display: 'grid', gap: 8 }}>
      <b>{label}</b>
      <input className="field" aria-label={`${label}: name or company`} placeholder="Name / company" {...f('name')} />
      <textarea className="field" aria-label={`${label}: address`} rows={2} placeholder="Address" {...f('addr')} style={{ minHeight: 56 }} />
      <div className="grid2" style={{ gap: 8 }}><input className="field" aria-label={`${label}: email`} placeholder="Email" {...f('email')} /><input className="field" aria-label={`${label}: phone`} placeholder="Phone" {...f('phone')} /></div>
      <input className="field" aria-label={`${label}: tax ID`} placeholder="Tax / VAT / GST ID (optional)" {...f('taxId')} />
    </div>
  );
}

export default function BizDoc({ slug }) {
  const cfg = CFG[slug];
  const [doc, setDoc] = useState(() => {
    try { const s = JSON.parse(localStorage.getItem(`kx:biz:${slug}`)); if (s?.v === 1) return s; } catch { /* ignore */ }
    const d = blankDoc(slug, cfg); if (cfg.noSharedSeller) return d; try { const seller = JSON.parse(localStorage.getItem('kx:biz:seller')); if (seller) { d.seller = seller.seller; d.logo = seller.logo ?? ''; d.currency = seller.currency ?? d.currency; d.accent = seller.accent ?? d.accent; d.bank = seller.bank ?? ''; } } catch { /* ignore */ }
    return d;
  });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const fileRef = useRef(null), logoRef = useRef(null);
  useEffect(() => { const id = setTimeout(() => { try { localStorage.setItem(`kx:biz:${slug}`, JSON.stringify(doc)); if (!cfg.noSharedSeller) localStorage.setItem('kx:biz:seller', JSON.stringify({ seller: doc.seller, logo: doc.logo, currency: doc.currency, accent: doc.accent, bank: doc.bank })); } catch { /* quota */ } }, 400); return () => clearTimeout(id); }, [doc, slug, cfg]);
  const T = useMemo(() => computeTotals(doc, cfg), [doc, cfg]);
  const html = useMemo(() => docHtml(doc, cfg, T), [doc, cfg, T]);
  const up = (patch) => setDoc((d) => ({ ...d, ...patch }));
  const setMeta = (k, v) => setDoc((d) => ({ ...d, meta: { ...d.meta, [k]: v } }));
  const setItem = (i, k, v) => setDoc((d) => ({ ...d, items: d.items.map((r, j) => (j === i ? { ...r, [k]: v } : r)) }));
  const addItem = () => setDoc((d) => ({ ...d, items: [...d.items, Object.fromEntries(cfg.cols.map((c) => [c.k, c.type === 'date' ? today() : c.k === 'rate' ? d.items.at(-1)?.rate ?? c.def : c.def ?? '']))] }));
  const base = `${cfg.title.toLowerCase().replace(/\s+/g, '-')}-${(doc.meta.number || 'draft').replace(/[^\w-]+/g, '')}`;
  const pdf = async () => { setBusy(true); setErr(''); try { downloadBlob(await renderPdf(doc, cfg, T), `${base}.pdf`); } catch (e) { setErr(`Could not create the PDF: ${e.message}`); } setBusy(false); };
  const print = () => { const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.append(f); f.contentDocument.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(base)}</title><style>${DOC_CSS}@page{margin:12mm}body{margin:0}.doc{padding:0}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${html}</body></html>`); f.contentDocument.close(); setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 1000); }, 300); };
  const loadJson = async (file) => { try { const d = JSON.parse(await file.text()); if (!d.items || !d.meta) throw new Error(); setDoc({ ...blankDoc(slug, cfg), ...d, v: 1, slug }); } catch { setErr('That file is not a saved document from this tool.'); } };
  const loadLogo = (file) => { if (!/^image\/(png|jpe?g)$/.test(file.type)) return setErr('Use a PNG or JPG logo.'); if (file.size > 1.5e6) return setErr('Logo is too large (max 1.5 MB).'); const r = new FileReader(); r.onload = () => up({ logo: r.result }); r.readAsDataURL(file); return undefined; };
  const nextNumber = () => setMeta('number', doc.meta.number.replace(/(\d+)(?!.*\d)/, (m) => String(+m + 1).padStart(m.length, '0')));

  return (
    <div className="stack">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-lg btn-primary" onClick={pdf} disabled={busy}><Download size={16} />{busy ? 'Creating…' : 'Download PDF'}</button>
        <button className="btn btn-lg btn-secondary" onClick={print}><Printer size={16} />Print</button>
        <button className="btn btn-secondary" onClick={() => downloadBlob(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }), `${base}.json`)}><Save size={14} />Save draft (.json)</button>
        <button className="btn btn-secondary" onClick={() => fileRef.current.click()}><Upload size={14} />Open draft</button>
        <button className="btn btn-secondary" onClick={nextNumber} title="Increment the document number">Next #</button>
        <button className="btn btn-secondary" onClick={() => { const d = blankDoc(slug, cfg); d.seller = doc.seller; d.logo = doc.logo; d.currency = doc.currency; d.accent = doc.accent; d.bank = doc.bank; setDoc(d); }}><RotateCcw size={14} />New (keep my details)</button>
        <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={(e) => { if (e.target.files[0]) loadJson(e.target.files[0]); e.target.value = ''; }} />
      </div>
      {err && <div className="err" role="alert">{err}</div>}
      {lostInPdf(doc) && <div className="err" role="status">Some of your text (for example Hindi, Arabic or Chinese) can’t be drawn by Download PDF and would show as “?”. Use <b>Print</b> and choose <b>Save as PDF</b> instead: it supports every language.</div>}
      <div className="grid2" style={{ alignItems: 'start', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
        <div className="stack">
          <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
            <Field label="Number"><input className="field" value={doc.meta.number} onChange={(e) => setMeta('number', e.target.value)} /></Field>
            {cfg.meta.map(([k, l, t, , opts]) => (
              <Field key={k} label={l}>{t === 'select' ? <select className="field" value={doc.meta[k]} onChange={(e) => setMeta(k, e.target.value)}>{opts.map((o) => <option key={o}>{o}</option>)}</select>
                : <input className="field" type={t === 'date' ? 'date' : 'text'} value={doc.meta[k] ?? ''} onChange={(e) => setMeta(k, e.target.value)} />}</Field>))}
            {!cfg.noMoney && <Field label="Currency"><select className="field" value={doc.currency} onChange={(e) => up({ currency: e.target.value })}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></Field>}
            <Field label="Number & date format"><select className="field" value={doc.locale} onChange={(e) => up({ locale: e.target.value })}>{[['en-US', 'US (1,234.56)'], ['en-GB', 'UK'], ['en-IN', 'India (1,23,456)'], ['de-DE', 'Germany (1.234,56)'], ['fr-FR', 'France'], ['es-ES', 'Spain'], ['it-IT', 'Italy'], ['nl-NL', 'Netherlands'], ['pt-BR', 'Brazil'], ['ja-JP', 'Japan'], ['en-AU', 'Australia'], ['en-CA', 'Canada']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="Paper"><select className="field" value={doc.paper} onChange={(e) => up({ paper: e.target.value })}><option value="a4">A4</option><option value="letter">US Letter</option></select></Field>
            <Field label="Accent color"><input type="color" value={doc.accent} onChange={(e) => up({ accent: e.target.value })} style={{ width: '100%', height: 36 }} /></Field>
            <Field label="Logo (PNG/JPG)"><div className="row" style={{ gap: 6 }}><button className="btn btn-sm btn-secondary" onClick={() => logoRef.current.click()}>{doc.logo ? 'Change' : 'Upload'}</button>{doc.logo && <button className="icon-btn" aria-label="Remove logo" onClick={() => up({ logo: '' })}><X size={14} /></button>}</div>
              <input ref={logoRef} type="file" hidden accept="image/png,image/jpeg" onChange={(e) => { if (e.target.files[0]) loadLogo(e.target.files[0]); e.target.value = ''; }} /></Field>
          </div>
          <div className="grid2" style={{ gap: 12, gridTemplateColumns: `repeat(${Math.min(cfg.parties.length, 2)}, minmax(0,1fr))` }}>
            {cfg.parties.map(([k, l]) => <PartyEdit key={k} label={l} p={doc[k]} set={(p) => up({ [k]: p })} />)}
          </div>
          <div className="panel" style={{ overflowX: 'auto' }}>
            <b>Items</b>
            <table className="dtable" style={{ width: '100%', marginTop: 8, minWidth: 420 }}>
              <thead><tr>{cfg.cols.map((c) => <th key={c.k} style={{ width: `${c.w * 12}%` }}>{c.label}</th>)}{cfg.amount && !cfg.noMoney && !cfg.hideAmountCol && <th style={{ textAlign: 'right' }}>Amount</th>}<th /></tr></thead>
              <tbody>{doc.items.map((r, i) => (
                <tr key={i}>{cfg.cols.map((c) => <td key={c.k} style={{ padding: 3 }}>{c.type === 'select' ? <select className="field" aria-label={c.label} value={r[c.k]} onChange={(e) => setItem(i, c.k, e.target.value)} style={{ padding: '6px 4px' }}>{c.options.map((o) => <option key={o}>{o}</option>)}</select>
                  : <input className="field" style={{ padding: '6px 6px', textAlign: c.type === 'num' || c.type === 'money' ? 'right' : 'left' }} type={c.type === 'date' ? 'date' : c.type ? 'number' : 'text'} step="any" value={r[c.k]} onChange={(e) => setItem(i, c.k, e.target.value)} aria-label={c.label} />}</td>)}
                  {cfg.amount && !cfg.noMoney && !cfg.hideAmountCol && <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{money(T.amounts[i], doc)}</td>}
                  <td><button className="icon-btn" aria-label="Remove row" onClick={() => setDoc((d) => ({ ...d, items: d.items.filter((_, j) => j !== i) }))}><Trash2 size={14} /></button></td></tr>))}</tbody>
            </table>
            <button className="btn btn-sm btn-secondary" style={{ marginTop: 8 }} onClick={addItem}><Plus size={14} />Add row</button>
          </div>
          {!cfg.noMoney && (
            <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10 }}>
              {cfg.totals?.discount && <Field label="Discount"><div className="row" style={{ gap: 4 }}><input className="field" type="number" step="any" value={doc.discount} onChange={(e) => up({ discount: e.target.value })} /><select className="field" aria-label="Discount type" style={{ width: 64 }} value={doc.discountType} onChange={(e) => up({ discountType: e.target.value })}><option value="pct">%</option><option value="amt">{doc.currency}</option></select></div></Field>}
              {cfg.totals?.tax && <><Field label="Tax rate %"><input className="field" type="number" step="any" value={doc.taxRate} onChange={(e) => up({ taxRate: e.target.value })} /></Field>
                <Field label="Tax name"><input className="field" value={doc.taxLabel} onChange={(e) => up({ taxLabel: e.target.value })} placeholder="VAT, GST, Sales tax" /></Field>
                <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={doc.taxInclusive} onChange={(e) => up({ taxInclusive: e.target.checked })} />Prices include tax</label></>}
              {cfg.totals?.shipping && <Field label="Shipping"><input className="field" type="number" step="any" value={doc.shipping} onChange={(e) => up({ shipping: e.target.value })} /></Field>}
              {cfg.totals?.tip && <Field label="Tip / service"><input className="field" type="number" step="any" value={doc.tip} onChange={(e) => up({ tip: e.target.value })} /></Field>}
              {cfg.totals?.paid && <Field label="Amount paid"><input className="field" type="number" step="any" value={doc.paid} onChange={(e) => up({ paid: e.target.value })} /></Field>}
              {cfg.totals?.advance && <Field label="Advance received"><input className="field" type="number" step="any" value={doc.advance} onChange={(e) => up({ advance: e.target.value })} /></Field>}
            </div>
          )}
          <div className="panel" style={{ display: 'grid', gap: 10 }}>
            <Field label="Notes"><textarea className="field" style={{ minHeight: 60 }} value={doc.notes} onChange={(e) => up({ notes: e.target.value })} /></Field>
            <Field label="Terms"><textarea className="field" style={{ minHeight: 60 }} value={doc.terms} onChange={(e) => up({ terms: e.target.value })} /></Field>
            {cfg.bank && <Field label="Payment details (bank, IBAN, UPI, PayPal…)"><textarea className="field" style={{ minHeight: 60 }} value={doc.bank} onChange={(e) => up({ bank: e.target.value })} placeholder="e.g. Bank name, account holder, IBAN / account number" /></Field>}
          </div>
          <p className="muted" style={{ fontSize: 12 }}>Your details are saved in this browser only, so they are filled in next time. Nothing is uploaded.</p>
        </div>
        <div style={{ position: 'sticky', top: 12 }}>
          <div className="stat-grid" style={{ marginBottom: 10 }}>
            {cfg.noMoney ? Object.entries(T.qty).map(([k, v]) => <div className="stat" key={k}><b>{v}</b><span>{cfg.cols.find((c) => c.k === k).label}</span></div>)
              : <><div className="stat"><b>{money(cfg.totals?.advance ? T.balance : T.paid && !cfg.totals?.paidFull ? T.balance : T.total, doc)}</b><span>{cfg.totals?.advance ? 'Reimbursement' : T.paid && !cfg.totals?.paidFull ? 'Balance due' : 'Total'}</span></div>{cfg.qtyTotals && <div className="stat"><b>{T.qty[cfg.qtyTotals[0]]}</b><span>Total {cfg.qtyTotals[0]}</span></div>}<div className="stat"><b>{doc.items.length}</b><span>Rows</span></div></>}
          </div>
          <div style={{ borderRadius: 10, overflow: 'hidden', boxShadow: '0 4px 24px rgba(0,0,0,.25)', maxHeight: '80vh', overflowY: 'auto' }}>
            <style>{DOC_CSS}</style>
            <div dangerouslySetInnerHTML={{ __html: html }} />
          </div>
        </div>
      </div>
    </div>
  );
}

const mk = (slug) => { const C = () => <BizDoc slug={slug} />; C.displayName = `BizDoc(${slug})`; return C; };
export const Invoice = mk('invoice-generator'); export const Receipt = mk('receipt-generator'); export const Quote = mk('quote-generator');
export const Bill = mk('bill-generator'); export const Expense = mk('expense-report'); export const PackingSlip = mk('packing-slip');
export const InvoiceHours = mk('invoice-hours'); export const PurchaseOrder = mk('purchase-order'); export const Proforma = mk('proforma-invoice'); export const CreditNote = mk('credit-note');
