// Sign forms on this device. The PDF is opened, signed and saved in the browser's memory:
// nothing is uploaded or stored, and the page's security policy blocks all network requests.
import { PDFDocument, degrees } from '@cantoo/pdf-lib';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import workerText from 'worker-text';

pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }));
const $ = (id) => document.getElementById(id);
// Where the signature goes, as a share of the page measured from its top left: the blank space above the bottom line.
const SPOT = { x: 0.07, y: 0.7, w: 0.5 };
const BLOCK = { w: 1200, h: 400 }; // the signature block's drawing size

let bytes, password, view, fileName;
let pages = []; // { signed: null | { png, name, at } }
let current = -1, unsaved = false, inked = false;

function show(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  scrollTo(0, 0);
  const h = $(id).querySelector('h1'); if (h) h.focus({ preventScroll: true });
}
const say = (id, text) => { $(id).textContent = text; };

async function draw(index, canvas, width) {
  const page = await view.getPage(index + 1);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: width / base.width });
  canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
  await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport: vp }).promise;
}

// ---- Open the file
$('openForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const file = $('file').files[0], pw = $('password').value;
  if (!file) return say('openError', 'Choose the PDF first.');
  if (pw.length < 4) return say('openError', 'Enter the PDF’s password. If it has none, make one up (4 characters or more): it will lock the signed copy.');
  say('openError', ''); $('openBtn').disabled = true; $('openBtn').textContent = 'Opening…';
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
    view = await pdfjs.getDocument({ data: bytes.slice(), password: pw, isEvalSupported: false }).promise;
    password = pw; fileName = file.name.replace(/\.pdf$/i, '');
    pages = Array.from({ length: view.numPages }, () => ({ signed: null }));
    $('openForm').reset();
    await list(); show('staff');
  } catch (err) {
    say('openError', err?.name === 'PasswordException' ? 'That password didn’t open the file. Try again.' : 'This file couldn’t be opened. Make sure it’s a PDF.');
  }
  $('openBtn').disabled = false; $('openBtn').textContent = 'Open the forms';
});

// ---- Staff: the list of forms
async function list() {
  const ol = $('forms'); ol.textContent = '';
  for (let i = 0; i < pages.length; i++) {
    const li = document.createElement('li'), c = document.createElement('canvas'), div = document.createElement('div');
    const h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button');
    h.textContent = `Form ${i + 1}`;
    const s = pages[i].signed;
    p.textContent = s ? `Signed by ${s.name}, ${when(s.at)}` : 'Needs a signature';
    p.className = s ? 'ok' : 'todo';
    b.textContent = s ? 'Sign again' : 'Hand to client'; b.className = s ? 'plain' : '';
    b.setAttribute('aria-label', `${b.textContent}: form ${i + 1}`);
    b.onclick = () => hand(i);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `Preview of form ${i + 1}`);
    div.append(h, p, b); li.append(c, div); ol.append(li);
    await draw(i, c, 900);
  }
  const n = pages.filter((p) => p.signed).length;
  say('count', `${n} of ${pages.length} signed`);
  $('save').disabled = !n;
}

// ---- Client: one form only
async function hand(i) {
  current = i;
  $('signForm').reset(); say('signError', '');
  show('client'); clearPad();
  await draw(i, $('page'), 1700);
}
const pad = $('pad'), ink = pad.getContext('2d');
function clearPad() {
  const r = pad.getBoundingClientRect(), k = Math.max(2, devicePixelRatio || 1);
  pad.width = Math.round(r.width * k); pad.height = Math.round(r.height * k);
  ink.setTransform(k, 0, 0, k, 0, 0);
  ink.lineWidth = 2.6; ink.lineCap = ink.lineJoin = 'round'; ink.strokeStyle = ink.fillStyle = '#10204a';
  inked = false; length = 0;
}
let last = null, length = 0;
const at = (e) => { const r = pad.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
pad.addEventListener('pointerdown', (e) => { e.preventDefault(); pad.setPointerCapture(e.pointerId); last = at(e); ink.beginPath(); ink.arc(last.x, last.y, 1.3, 0, 7); ink.fill(); });
pad.addEventListener('pointermove', (e) => {
  if (!last) return;
  for (const ev of (e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e])) {
    const p = at(ev); ink.beginPath(); ink.moveTo(last.x, last.y); ink.lineTo(p.x, p.y); ink.stroke();
    length += Math.hypot(p.x - last.x, p.y - last.y); last = p;
  }
  inked = length > 40;
});
for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, () => { last = null; });
$('clear').onclick = clearPad;
// Turning the device changes the pad's size, so the signature starts over instead of being stretched.
let padWidth = innerWidth;
addEventListener('resize', () => { if (innerWidth !== padWidth) { padWidth = innerWidth; if (!$('client').hidden) clearPad(); } });

const when = (d) => d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

/** The signature, a line, the printed name and the time of signing, as one picture. */
function block(name, date) {
  const c = document.createElement('canvas'); c.width = BLOCK.w; c.height = BLOCK.h;
  const g = c.getContext('2d');
  const k = Math.min(1120 / pad.width, 250 / pad.height);
  g.drawImage(pad, 20, 260 - pad.height * k, pad.width * k, pad.height * k);
  g.fillStyle = '#10204a'; g.fillRect(0, 266, BLOCK.w, 3);
  g.font = '600 38px Helvetica, Arial, sans-serif'; g.fillText(`Signature of ${name}`, 0, 318, BLOCK.w);
  g.font = '34px Helvetica, Arial, sans-serif'; g.fillText(`Signed electronically ${when(date)}`, 0, 368, BLOCK.w);
  return c.toDataURL('image/png');
}
$('signForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = $('name').value.trim().replace(/\s+/g, ' ');
  if (!inked) return say('signError', 'Sign in the box with your finger, a stylus or the mouse.');
  if (name.length < 3) return say('signError', 'Type your full name.');
  if (!$('agree').checked) return say('signError', 'Tick the box to confirm this is your form.');
  const date = new Date();
  pages[current].signed = { png: block(name, date), name, at: date };
  unsaved = true;
  finish('Thank you', 'Your form is signed. Please hand the device back to staff.');
});
$('notMine').onclick = () => finish('Please hand the device back', 'Tell staff this isn’t your form. Nothing was signed.');
function finish(title, text) {
  // Wipe the client's form from the screen before the device changes hands.
  for (const c of document.querySelectorAll('#page, #forms canvas')) c.width = c.height = 0;
  $('forms').textContent = ''; $('signForm').reset(); clearPad(); current = -1;
  say('doneTitle', title); say('doneText', text); say('backError', ''); show('done');
}
$('backForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ok = $('backPassword').value === password; $('backPassword').value = '';
  if (!ok) return say('backError', 'That isn’t the PDF’s password.');
  await list(); show('staff');
});

// ---- Save: the original pages, with signatures added, locked with the same password
async function signedPdf() {
  const doc = await PDFDocument.load(bytes, { password });
  const out = await PDFDocument.create();
  const copies = await out.copyPages(doc, doc.getPageIndices());
  for (let i = 0; i < copies.length; i++) {
    const page = out.addPage(copies[i]), s = pages[i].signed;
    if (!s) continue;
    const vp = (await view.getPage(i + 1)).getViewport({ scale: 1 });
    const w = SPOT.w * vp.width, h = w * BLOCK.h / BLOCK.w;
    // The block's bottom left corner as seen on screen, turned into the page's own (possibly rotated) coordinates.
    const [x, y] = vp.convertToPdfPoint(SPOT.x * vp.width, SPOT.y * vp.height + h);
    page.drawImage(await out.embedPng(s.png), { x, y, width: w, height: h, rotate: degrees(vp.rotation) });
  }
  await out.encrypt({ userPassword: password, ownerPassword: password });
  return out.save();
}
$('save').onclick = async () => {
  const b = $('save'); b.disabled = true; say('saveNote', 'Saving…');
  try {
    const url = URL.createObjectURL(new Blob([await signedPdf()], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = `${fileName}-signed.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    unsaved = false;
    const left = pages.filter((p) => !p.signed).length;
    say('saveNote', `Saved to this device’s downloads, locked with the same password.${left ? ` ${left} still need${left === 1 ? 's' : ''} a signature.` : ''}`);
  } catch { say('saveNote', 'The file couldn’t be saved. Your signatures are still here, so try again.'); }
  b.disabled = false;
};
$('close').onclick = () => { if (!unsaved || confirm('Some signatures haven’t been saved. Close anyway?')) { unsaved = false; location.reload(); } };
addEventListener('beforeunload', (e) => { if (unsaved) e.preventDefault(); });
