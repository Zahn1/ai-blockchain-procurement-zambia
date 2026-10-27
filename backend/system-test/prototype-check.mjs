// Checks the simplified prototype (http://localhost:3000) the way a presenter uses it: logs the officer in through the
// log-in page, logs the other people in, then goes page by page through one procurement, switching user and uploading
// the sample files in docs/demo/. Records what each page showed in docs/prototype/check-results.md.
// Needs the whole stack running and the demo accounts in backend/data/live (git-ignored).
// Run from backend/: node system-test/prototype-check.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { generate } from 'otplib';

const BASE = 'http://localhost:3000';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const DEMO = fileURLToPath(new URL('../../docs/demo/', import.meta.url));
const OUT = fileURLToPath(new URL('../../docs/prototype/', import.meta.url));
const live = new URL('../data/live/', import.meta.url);
const accounts = JSON.parse(fs.readFileSync(new URL('accounts.json', live)));
const secrets = JSON.parse(fs.readFileSync(new URL('secrets.json', live)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EMAIL = { officer: 'officer@moh.test', alpha: 'grace@alpha.test', bravo: 'peter@bravo.test', m1: 'member1@moh.test',
  m2: 'member2@moh.test', inspector: 'inspector@moh.test', regulator: 'regulator@zppa.test' };

const results = [];
function record(req, step, ok, text) {
  results.push({ req, step, ok, text });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${req}  ${step} — ${text.replace(/\s+/g, ' ').slice(0, 150)}`);
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
const dl = fileURLToPath(new URL('../data/live/downloads/', import.meta.url));
fs.mkdirSync(dl, { recursive: true });
const cdp = await page.createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });

const settle = () => page.waitForNetworkIdle({ idleTime: 400, timeout: 60000 }).catch(() => {});
// A full load each time, because the page reads the logged-in users when it loads (the user menu does this in real use)
const go = async (hash) => { await page.goto(`${BASE}/?v=${Date.now()}${hash}`, { waitUntil: 'networkidle0' }); await settle(); };
const setCurrent = (email) => page.evaluate((e) => { const s = JSON.parse(sessionStorage.getItem('proto.sessions')); s.current = e; sessionStorage.setItem('proto.sessions', JSON.stringify(s)); }, email);
const as = async (who, hash) => { await setCurrent(EMAIL[who]); await go(hash); };
const text = () => page.$eval('main', (m) => m.innerText);
const newestNote = (box = 'out') => page.$eval(`#${box} .msg`, (m) => m.innerText).catch(() => '');
async function waitNote(box, before) {
  for (let i = 0; i < 240; i += 1) {
    if ((await page.$$eval(`#${box} .msg`, (m) => m.length).catch(() => 0)) > before) return newestNote(box);
    await sleep(250);
  }
  return '';
}
async function submit(selector, box = 'out') {
  const before = await page.$$eval(`#${box} .msg`, (m) => m.length).catch(() => 0);
  await page.$eval(selector, (f) => f.requestSubmit());
  return waitNote(box, before);
}
async function clickText(label) {
  const [b] = await page.$$(`xpath/.//button[starts-with(normalize-space(.), ${JSON.stringify(label)})]`);
  if (!b) throw new Error(`No button "${label}"`);
  await b.evaluate((e) => e.click());
  await sleep(300);
  await settle();
}

// ---- 3.5.1 Log in through the page, and the others through the API -----------------------------------------------
await go('#/login');
await page.type('#email', EMAIL.officer);
await page.type('#password', 'not-the-password');
const wrong = await submit('#f');
record('3.5.1', 'Wrong password is refused', /REFUSED/.test(wrong), wrong);
await page.$eval('#password', (i) => { i.value = ''; });
await page.type('#password', accounts[EMAIL.officer]);
await page.$eval('#f', (f) => f.requestSubmit());
// With the second step on, a Code box appears; with TWO_FACTOR=off the password alone signs in
await page.waitForFunction(() => location.hash.startsWith('#/tenders') || !document.getElementById('codeRow')?.hidden, { timeout: 20000 });
if (!(await page.evaluate(() => location.hash.startsWith('#/tenders')))) {
  await page.type('#code', await generate({ secret: secrets[EMAIL.officer] }));
  await page.$eval('#f', (f) => f.requestSubmit());
}
await page.waitForFunction(() => location.hash.startsWith('#/tenders'));
await settle();
const nav = await page.$$eval('#nav a', (a) => a.map((x) => x.textContent));
record('3.5.1', 'Officer logs in, and sees only the officer\'s pages', nav.join(',') === 'Tenders,Evaluation,Contracts,Reports,Public records', nav.join(', '));

const post = async (p, b) => (await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const others = {};
for (const who of ['alpha', 'bravo', 'm1', 'm2', 'inspector', 'regulator']) {
  const l = await post('/api/auth/login', { email: EMAIL[who], password: accounts[EMAIL[who]] });
  const s = l.token ? l : await post('/api/auth/code', { stepToken: l.stepToken, code: await generate({ secret: secrets[EMAIL[who]] }) });
  if (!s.token) throw new Error(`${who}: ${JSON.stringify(s)}`);
  others[EMAIL[who]] = { token: s.token, user: s.user };
}
await page.evaluate((o) => { const s = JSON.parse(sessionStorage.getItem('proto.sessions')); Object.assign(s.all, o); sessionStorage.setItem('proto.sessions', JSON.stringify(s)); }, others);
await as('alpha', '#/tenders');
const bidderNav = await page.$$eval('#nav a', (a) => a.map((x) => x.textContent));
record('3.5.1', 'A bidder sees only the bidder\'s pages', bidderNav.join(',') === 'Tenders,My bids,Public records', bidderNav.join(', '));
await go('#/users');
await sleep(500);
const landed = await page.evaluate(() => location.hash);
record('3.5.1', 'A bidder opening the Users page address is sent back to their own page', landed === '#/tenders', landed);

// ---- 3.5.2 Registration ------------------------------------------------------------------------------------------
await setCurrent(null);
await go('#/register');
await page.type('#pacra', '120260000105'); await page.type('#tpin', '1000000105'); await page.type('#rname', 'Esther Banda');
await page.type('#remail', `esther-${Date.now()}@echo.test`); await page.type('#rpw', 'a-long-password-1');
const reg = await submit('#f');
record('3.5.2', 'Company with an expired tax clearance is refused', /REFUSED[\s\S]*expired/.test(reg), reg);

// ---- 3.5.3 Publish a tender --------------------------------------------------------------------------------------
await as('officer', '#/tenders');
await page.$eval('#mins', (i) => { i.value = '2'; });
await (await page.$('#doc')).uploadFile(`${DEMO}tender-document.txt`);
const ref = await page.$eval('#ref', (i) => i.value);
const pub = await submit('#f');
record('3.5.3', 'Officer publishes a tender: hash, IPFS address and block shown', /OK[\s\S]*on the ledger[\s\S]*block \d+/.test(pub), pub);
const closesAt = Date.now() + 2 * 60000;

// ---- 3.5.4 Sealed bids -------------------------------------------------------------------------------------------
for (const [who, file] of [['alpha', 'bid-alpha.txt'], ['bravo', 'bid-bravo.txt']]) {
  await as(who, '#/tenders');
  await page.select('#t', ref);
  await (await page.$('#file')).uploadFile(`${DEMO}${file}`);
  const b = await submit('#f');
  record('3.5.4', `${who} submits a sealed bid and gets a signed receipt`, /OK[\s\S]*sealed and on the ledger/.test(b), b);
  if (who === 'alpha') {
    let n = await page.$$eval('#out .msg', (m) => m.length);
    await clickText('Check the receipt');
    const v = await waitNote('out', n);
    record('3.5.4', 'The receipt\'s signature checks out', /valid/.test(v), v);
    n = await page.$$eval('#out .msg', (m) => m.length);
    await clickText('Check a forged copy');
    const f = await waitNote('out', n);
    record('3.5.4', 'A forged copy fails the check', /REFUSED/.test(f), f);
  }
}

// ---- 3.5.5 Opening and evaluation --------------------------------------------------------------------------------
const evalPage = `#/evaluation?ref=${encodeURIComponent(ref)}`;
await as('officer', evalPage);
await clickText('Appoint the committee');
record('3.5.5', 'Officer appoints the committee', /Not yet/.test(await text()), 'two members, no approvals yet');
let n = await page.$$eval('#out .msg', (m) => m.length).catch(() => 0);
await clickText('Open the bids');
const early = await waitNote('out', n);
record('3.5.5', 'Opening before the committee approves is refused', /REFUSED[\s\S]*approvals/.test(early), early);
console.log('… waiting for the tender to close');
while (Date.now() < closesAt + 5000) { await page.evaluate(() => document.title); await sleep(3000); }
await as('bravo', '#/tenders');
const offered = await page.$$eval('#t option', (o) => o.map((x) => x.value));
record('3.5.4', 'After closing, the tender is no longer offered for bids', !offered.includes(ref), 'not in the list');
for (const m of ['m1', 'm2']) {
  await as(m, evalPage);
  await clickText('Approve opening');
  const approvals = ((await text()).match(/Approved \d/g) ?? []).length;
  record('3.5.5', `Committee member ${m.slice(1)} approves opening on the ledger`, approvals === (m === 'm1' ? 1 : 2), `${approvals} of 2 approvals shown`);
}
await clickText('Open the bids');
const opened = await text();
record('3.5.5', 'The bids open and each matches its ledger hash', (opened.match(/matches its ledger hash/g) ?? []).length === 2, 'both bids');
for (const [m, scores] of [['m1', [80, 76]], ['m2', [78, 74]]]) {
  await as(m, evalPage);
  for (const [i, price] of [54000, 57500].entries()) {
    await page.waitForSelector('form[data-bid]');
    const form = (await page.$$('form[data-bid]'))[i];
    await form.$eval('[name=price]', (x, v) => { x.value = v; }, String(price));
    await form.$eval('[name=score]', (x, v) => { x.value = v; }, String(scores[i]));
    await form.evaluate((f) => f.requestSubmit());
    await sleep(800);
    await settle();
  }
}
record('3.5.5', 'Prices and scores give a 70/30 ranking', /Ranking[\s\S]*\(top\)/.test(await text()), 'ranking shown');
const other = await page.$$eval('#rb option', (o) => o.find((x) => !x.textContent.includes('(top)'))?.value);
await page.select('#rb', other);
const depart = await submit('#rf', 'rout');
record('3.5.5', 'Choosing the lower-ranked bid without a reason is refused', /REFUSED[\s\S]*justification/.test(depart), depart);
const top = await page.$$eval('#rb option', (o) => o.find((x) => x.textContent.includes('(top)'))?.value);
await page.select('#rb', top);
await page.$eval('#rf', (f) => f.requestSubmit());
await sleep(1000);
await settle();
record('3.5.5', 'The committee recommends the top-ranked bid', /Recommended[\s\S]*Evaluation report hash/.test(await text()), 'report hash shown');

// ---- 3.5.6 / 3.5.7 Award, contract, certificate, payment --------------------------------------------------------
await as('officer', '#/contracts');
const awardBtn = await page.$(`button[data-award="${ref}"]`);
await awardBtn.evaluate((b) => b.click());
await page.waitForFunction(() => location.hash.includes('id=AWD-'), { timeout: 60000 });
await page.waitForSelector('#out .msg');
const awardId = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('id'));
const awardNote = await newestNote();
record('3.5.7', 'The award is scored by the AI', /AI scored this award \d+/.test(awardNote), awardNote);
await page.waitForSelector('#cf');
await (await page.$('#cf')).uploadFile(`${DEMO}contract-signed.txt`);
await page.$eval('#sf', (f) => f.requestSubmit());
await page.waitForSelector('form#sf', { hidden: true, timeout: 60000 }).catch(() => {});
await settle();
record('3.5.6', 'Officer signs the contract with two milestones', /MS-1[\s\S]*MS-2/.test(await text()), 'payment schedule shown');
await as('inspector', `#/contracts?id=${awardId}`);
const certForm = await page.$('form[data-ms]');
await (await certForm.$('input[type=file]')).uploadFile(`${DEMO}certificate-milestone-1.txt`);
n = await page.$$eval('#out .msg', (m) => m.length);
await certForm.evaluate((f) => f.requestSubmit());
const cert = await waitNote('out', n);
record('3.5.6', 'Inspector certifies milestone 1; the ledger pays or holds it', /Certified/.test(cert), cert);

// ---- 3.5.7 / 3.5.8 Regulator -------------------------------------------------------------------------------------
if (/HELD/.test(cert)) {
  await as('regulator', '#/alerts');
  const alertId = await page.$$eval('main table tr', (rows, r) => rows.find((x) => x.innerText.includes(r))?.querySelector('a')?.textContent, ref);
  await go(`#/alerts?id=${alertId}`);
  const reasons = await page.$eval('main ul', (u) => u.innerText).catch(() => '');
  record('3.5.7', 'The alert shows the AI\'s reasons in plain English', reasons.length > 0, reasons.split('\n')[0]);
  const dec = await submit('#df');
  record('3.5.8', 'Regulator records a decision, signed on the ledger', /OK[\s\S]*signed on the ledger/.test(dec), dec);
  await as('officer', `#/contracts?id=${awardId}`);
  n = await page.$$eval('#out .msg', (m) => m.length);
  await clickText('Retry payment');
  const paid = await waitNote('out', n);
  record('3.5.6', 'After the decision the payment goes through IFMIS', /Paid through IFMIS/.test(paid), paid);
}
await as('regulator', `#/history?ref=${awardId}`);
await page.waitForSelector('#hist table');
const hist = await page.$eval('#hist', (h) => h.innerText);
record('3.5.8', 'Regulator sees the full history from the ledger', /Tender published[\s\S]*Payment made/.test(hist), hist.split('\n')[0]);

// ---- 3.5.9 Public ------------------------------------------------------------------------------------------------
await setCurrent(null);
await go(`#/public?q=${encodeURIComponent(ref.split('/').at(-1))}`);
await page.waitForSelector('#results table');
record('3.5.9', 'Anyone finds the tender, contract and payment without logging in', (await page.$eval('#results', (r) => r.innerText)).includes(awardId), 'contract and payment listed');
for (const [file, expect] of [['certificate-milestone-1.txt', /OK[\s\S]*matches/], ['certificate-milestone-1-altered.txt', /NO MATCH/]]) {
  await page.select('#kind', 'certificate');
  await page.$eval('#vref', (i, v) => { i.value = v; }, awardId);
  await (await page.$('#vfile')).uploadFile(`${DEMO}${file}`);
  const v = await submit('#vf', 'vout');
  record('3.5.9', `Public check of ${file}`, expect.test(v), v);
}

// ---- 3.5.10 Reports ----------------------------------------------------------------------------------------------
await as('regulator', '#/reports');
n = await page.$$eval('#out .msg', (m) => m.length).catch(() => 0);
await clickText('PDF');
const rep = await waitNote('out', n);
record('3.5.10', 'Regulator downloads the procurement report', /report downloaded/.test(rep), rep);

fs.mkdirSync(OUT, { recursive: true });
await browser.close();
fs.rmSync(dl, { recursive: true, force: true });

const passed = results.filter((r) => r.ok).length;
fs.writeFileSync(`${OUT}check-results.md`, ['# Simplified prototype: check run', '',
  `Run on ${new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Lusaka' })}: tender \`${ref}\`, contract \`${awardId}\`.`,
  'The prototype was used page by page as a presenter would (`backend/system-test/prototype-check.mjs`).', '',
  `**Result: ${passed} of ${results.length} checks passed**`, '', '| Req. | Check | Result | Shown |', '|---|---|---|---|',
  ...results.map((r) => `| ${r.req} | ${r.step} | ${r.ok ? 'PASS' : '**FAIL**'} | ${r.text.replace(/\s+/g, ' ').replace(/\|/g, '/').slice(0, 200)} |`), ''].join('\n'));
console.log(`\n${passed}/${results.length} passed. Written to docs/prototype/check-results.md`);
