// Guided demo of the main front end: a visible Chrome window that walks through all ten functional requirements
// (3.5.1–3.5.10) with a caption bar. Part 1 types a failed log-in and a refused registration; part 2 runs a fresh
// procurement through the ledger (system-test/run.mjs, about 3 minutes); part 3 shows that procurement on every
// role's screens and checks its completion certificate on the public portal.
// Needs the whole stack running, Google Chrome, and the demo accounts in backend/data/live (git-ignored).
// Run from backend/: node system-test/demo-tour.mjs        PAUSE=10 for slower captions (seconds per screen)
// With narration (macOS text-to-speech): VOICE=Daniel node system-test/demo-tour.mjs      (RATE=170 words a minute)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { generate } from 'otplib';

const API = process.env.API_URL ?? 'http://localhost:3000';
const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VOICE = process.env.VOICE; // e.g. Daniel (English, UK); see `say -v '?'`
const RATE = process.env.RATE ?? '170';
const PAUSE = Number(process.env.PAUSE ?? (VOICE ? 2 : 7)) * 1000; // with a voice, the narration sets the pace
const live = new URL('../data/live/', import.meta.url);
const accounts = JSON.parse(fs.readFileSync(new URL('accounts.json', live)));
const secretsFile = new URL('secrets.json', live);
const secrets = fs.existsSync(secretsFile) ? JSON.parse(fs.readFileSync(secretsFile)) : {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A one-time code works once per 30 seconds per user, and run.mjs signs in the same accounts, so a refused code is
// retried with the next one
const nextCode = () => sleep(30000 - (Date.now() % 30000) + 250);
async function signIn(email) {
  const post = async (p, body) => (await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
  const l = await post('/api/auth/login', { email, password: accounts[email] });
  let s = l.token ? l : await post('/api/auth/code', { stepToken: l.stepToken, code: await generate({ secret: secrets[email] }) });
  if (!s.token && /code is not valid/.test(s.error ?? '')) {
    await nextCode();
    s = await post('/api/auth/code', { stepToken: l.stepToken, code: await generate({ secret: secrets[email] }) });
  }
  if (!s.token) throw new Error(`${email}: could not sign in`);
  return s.token;
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: false, defaultViewport: null,
  args: ['--window-size=1440,920', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
const [page] = await browser.pages();

// Narration: each caption is read aloud. On the scripted screens the demo waits for the voice to finish; during the live
// procurement a line is spoken only when the voice is free, so the narration never falls behind the screen.
let speaking = null;
const forSpeech = (text) => text.replace(/<[^>]+>/g, '')
  .replace(/ZPPA\/[A-Z]+\/\d{4}\/[\w-]+/g, 'the new tender')
  .replace(/[✔✓✘✗]/g, '').replace(/[–—]/g, ',').replace(/…/g, '. ')
  .replace(/\bZPPA\b/g, 'Z P P A').replace(/\bZRA\b/g, 'Z R A').replace(/\bPACRA\b/g, 'Packra').replace(/\bTPIN\b/g, 'T pin')
  .replace(/\bIFMIS\b/g, 'If miss').replace(/\bOCDS\b/g, 'O C D S').replace(/\bSHAP\b/g, 'shap').replace(/\bAI\b/g, 'A I')
  .replace(/SHA-256/g, 'S H A 256').replace(/70\/30/g, '70 30').replace(/\(\d+ ms\)/g, '');
function speak(text, { wait = true } = {}) {
  if (!VOICE || (!wait && speaking)) return Promise.resolve();
  const say = (speaking ?? Promise.resolve()).then(() => new Promise((resolve) => {
    const p = spawn('say', ['-v', VOICE, '-r', RATE, forSpeech(text)]);
    p.on('exit', resolve);
    p.on('error', resolve);
  }));
  speaking = say.then(() => { if (speaking === done) speaking = null; });
  const done = speaking;
  return wait ? say : Promise.resolve();
}

async function caption(req, text, { wait = true } = {}) {
  await page.evaluate((req, text) => {
    let bar = document.getElementById('demo-caption');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'demo-caption';
      bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#0f1f4d;color:#fff;padding:14px 24px;'
        + 'font:16px/1.45 system-ui,sans-serif;box-shadow:0 -4px 16px rgba(0,0,0,.25)';
      document.body.appendChild(bar);
    }
    bar.innerHTML = `<b style="background:#f5b301;color:#0f1f4d;padding:2px 8px;border-radius:4px;margin-right:10px">${req}</b>${text}`;
  }, req, text);
  console.log(`${req}  ${text.replace(/<[^>]+>/g, '')}`);
  await speak(text, { wait });
}

async function open(token, route) {
  await page.goto(APP + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate((t) => (t ? sessionStorage.setItem('procurement.token', t) : sessionStorage.removeItem('procurement.token')), token);
  await page.goto(APP + route, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForSelector('h1, h2', { timeout: 10000 });
  await sleep(500);
}

async function scrollThrough() {
  const height = await page.evaluate(() => document.body.scrollHeight - innerHeight);
  for (let y = 0; y < height; y += 300) { await page.evaluate((y) => scrollTo({ top: y, behavior: 'smooth' }), y); await sleep(900); }
  await sleep(PAUSE / 2);
}

async function show(token, route, req, text, { scroll = false } = {}) {
  await open(token, route);
  await caption(req, text);
  await sleep(PAUSE);
  if (scroll) await scrollThrough();
}

async function typeInto(selector, text) {
  await page.click(selector, { clickCount: 3 });
  await page.type(selector, text, { delay: 60 });
}

// ---- Part 1: typed live -----------------------------------------------------------------------------------------
await open(null, '/');
await caption('HOME', 'The landing page: what the system does, how a tender stays honest, and <b>where each visitor starts</b>.');
await sleep(PAUSE);
await scrollThrough();
await open(null, '/sign-in');
await caption('3.5.1', 'Logging in. First, the right email with a <b>wrong password</b>…');
await typeInto('input[type=email]', 'officer@moh.test');
await typeInto('input[type=password]', 'not-the-password');
await page.keyboard.press('Enter');
await sleep(1500);
await caption('3.5.1', 'Refused: <b>"Email or password is incorrect."</b> Every attempt is written to the audit log.');
await sleep(PAUSE);

await open(null, '/register');
await caption('3.5.2', 'Registration. Echo Medical Supplies is registered at PACRA, but its <b>ZRA tax clearance has expired</b>…');
await typeInto('#r-pacra', '120260000105');
await typeInto('#r-tpin', '1000000105');
await typeInto('#r-name', 'Echo Demo');
await typeInto('#r-email', `echo.demo.${Date.now()}@echo.test`);
const testPassword = `Demo-${Math.random().toString(36).slice(2)}-pw`;
await typeInto('#r-password', testPassword);
await typeInto('#r-confirm', testPassword);
await page.click('#r-accept');
await page.$eval('#r-pacra', (el) => el.form.requestSubmit());
await sleep(2500);
await page.evaluate(() => document.querySelector('[role=alert], .text-red-700, .border-red-600')?.scrollIntoView({ block: 'center' }));
await caption('3.5.2', 'Refused after checking the PACRA and ZRA stand-ins: <b>the tax clearance has expired</b>. No account is created.');
await sleep(PAUSE);

// The other side: a new company goes through the PACRA and ZRA stand-ins itself, then registers as a bidder
const company = `Demo ${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')} Supplies Limited`;
const clickText = (tag, text) => page.click(`${tag}::-p-text(${text})`);
await open(null, '/stand-ins/pacra');
await caption('3.5.2', 'A new supplier starts at the <b>PACRA stand-in</b> and registers its company…');
await typeInto('#pacra-new-name', company);
await sleep(1500);
await clickText('button', 'Register company');
await page.waitForFunction(() => /is registered\. Registration number/.test(document.body.innerText), { timeout: 15000 });
const demoPacra = await page.evaluate(() => document.body.innerText.match(/Registration number (\d{12})/)?.[1]);
await caption('3.5.2', 'PACRA gives it a <b>registration number</b>. Next, ZRA…');
await sleep(PAUSE);
await clickText('a', 'Next: get a TPIN');
await page.waitForSelector('#zra-tpin-new-registrationNumber');
await sleep(1000);
await caption('3.5.2', 'At the <b>ZRA stand-in</b>: register for a TPIN with that registration number…');
await sleep(2000);
await clickText('button', 'Register for a TPIN');
await page.waitForFunction(() => /now has TPIN/.test(document.body.innerText), { timeout: 15000 });
await caption('3.5.2', '…then <b>apply for tax clearance</b>, valid for a year.');
await sleep(2500);
await clickText('button', 'Apply for tax clearance');
await page.waitForFunction(() => /valid until/.test(document.body.innerText), { timeout: 15000 });
await sleep(PAUSE / 2);
await clickText('a', 'Next: register as a bidder');
await page.waitForSelector('#r-pacra');
await caption('3.5.2', 'Bidder registration, with <b>both numbers filled in</b> from ZRA…');
await typeInto('#r-name', 'Demo Supplier');
const demoEmail = `demo.${Date.now()}@supplier.test`;
await typeInto('#r-email', demoEmail);
const demoPassword = `Demo-${Math.random().toString(36).slice(2)}-pw`;
await typeInto('#r-password', demoPassword);
await typeInto('#r-confirm', demoPassword);
await page.click('#r-accept');
await page.$eval('#r-pacra', (el) => el.form.requestSubmit());
await page.waitForFunction(() => / is registered/.test(document.querySelector('h1')?.innerText ?? ''), { timeout: 20000 });
await caption('3.5.2', 'Accepted: PACRA confirmed the company and ZRA its tax clearance. On the ledger it bids under a <b>code, never its name</b>.');
await sleep(PAUSE);

// ---- Part 2: a fresh procurement through the ledger --------------------------------------------------------------
const officer = await signIn('officer@moh.test');
await open(officer, '/');
await caption('LIVE', 'Now running a <b>fresh procurement through the ledger</b>: publish, sealed bids, wait for closing, open, award, pay…');
const latest = { line: '' };
await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('run.mjs', import.meta.url))], { cwd: fileURLToPath(new URL('..', import.meta.url)) });
  let buffer = '';
  child.stdout.on('data', (d) => {
    buffer += d;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines.filter(Boolean)) {
      process.stdout.write(`   ${line}\n`);
      latest.line = line;
      const m = line.match(/^(PASS|FAIL)\s+(\S+)\s+(.*?)(?: — .*)?(?: \(\d+ ms\))?$/);
      if (m) caption(m[2], `${m[1] === 'PASS' ? '✔' : '✘'} ${m[3]}`, { wait: false }).catch(() => {});
      else if (line.startsWith('…')) caption('LIVE', `${line.slice(2)} – bids cannot be opened before the closing time.`, { wait: false }).catch(() => {});
    }
  });
  child.stderr.on('data', (d) => process.stderr.write(d));
  child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`run.mjs exited with ${code}`))));
});
await caption('LIVE', `<b>${latest.line}</b>`);
await sleep(PAUSE);

// ---- Part 3: that procurement on every role's screens -------------------------------------------------------------
const [contract] = await (await fetch(`${API}/api/contracts`, { headers: { authorization: `Bearer ${officer}` } })).json();
const { awardId, tenderRef } = contract;
const ref = encodeURIComponent(tenderRef);
const tok = {
  officer, bidder: await signIn('grace@alpha.test'), member: await signIn('member1@moh.test'),
  inspector: await signIn('inspector@moh.test'), regulator: await signIn('regulator@zppa.test'), admin: await signIn('admin@zppa.test'),
};

await show(tok.officer, '/tenders', '3.5.3', `The officer's tender register. <b>${tenderRef}</b> was just published; its document hash is on the ledger.`);
await show(tok.officer, `/tender?id=${ref}`, '3.5.3 · 3.5.4', 'The tender record: ledger fields, closing time and the <b>sealed bids</b> – only their hashes are on the ledger.', { scroll: true });
await show(tok.bidder, '/bids', '3.5.4', 'Alpha\'s view: <b>its own bids and signed receipts</b>. It cannot see any other supplier\'s bid.');
await show(tok.member, `/evaluation/tender?ref=${ref}`, '3.5.5', 'A committee member: <b>2 approvals signed on the ledger</b>, bids opened and checked against their hashes, then scored.', { scroll: true });
await show(tok.officer, `/evaluation/tender?ref=${ref}`, '3.5.5', 'The officer sees the <b>70/30 ranking</b> and the recommendation. Choosing a lower-ranked bid needs a written reason.', { scroll: true });
await show(tok.inspector, `/contracts/detail?id=${awardId}`, '3.5.6', 'The inspector\'s contract page: <b>milestones, amounts and completion certificates</b> on the smart contract.', { scroll: true });
await show(tok.officer, `/contracts/detail?id=${awardId}`, '3.5.6 · 3.5.7', 'Payments: <b>held while the AI alert was open</b>, then paid through IFMIS – the IFMIS reference is on the ledger.', { scroll: true });
await show(tok.regulator, '/oversight', '3.5.7', 'Risk alerts: the AI\'s <b>score and its reason in plain English</b> (SHAP). 70 or more raises an alert.', { scroll: true });
await show(tok.regulator, `/oversight/history?ref=${awardId}`, '3.5.8', 'The regulator\'s decision is signed on the ledger, and the <b>full history from publication to payment</b> is read back from it.', { scroll: true });

const search = tenderRef.split('/').at(-1);
await show(null, `/public?q=${search}`, '3.5.9', 'The public portal, <b>without logging in</b>: the tender, contract and payment are all visible.', { scroll: true });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'demo-tour-'));
const genuine = path.join(dir, 'certificate-MS-1.txt');
const altered = path.join(dir, 'certificate-MS-1-altered.txt');
fs.writeFileSync(genuine, `Completion certificate ${awardId} MS-1: 60 beds delivered. Signed, inspector.\n`);
fs.writeFileSync(altered, `Completion certificate ${awardId} MS-1: 58 beds delivered. Signed, inspector.\n`);
for (const [file, req, text] of [
  [genuine, '3.5.9', 'Checking the <b>genuine</b> completion certificate against its hash on the ledger…'],
  [altered, '3.5.9', 'Now a copy where <b>"60 beds" was changed to "58"</b>…'],
]) {
  await open(null, '/public?tab=verify');
  await page.click('input[value=certificate]');
  await typeInto('#v-award', awardId);
  await typeInto('#v-ms', 'MS-1');
  await (await page.$('#v-file')).uploadFile(file);
  await caption(req, text);
  await sleep(2000);
  await page.$eval('#v-file', (el) => el.form.requestSubmit());
  await page.waitForFunction(() => /Genuine|Not the original/.test(document.body.innerText), { timeout: 15000 });
  const matches = await page.evaluate(() => /\bGenuine\b/.test(document.body.innerText));
  await caption(req, matches ? '<b>✓ Genuine</b> – this is the certificate that was recorded on the ledger.' : '<b>✗ Not the original</b> – the change is caught, because its digital fingerprint (hash) is completely different.');
  await sleep(PAUSE);
}
fs.rmSync(dir, { recursive: true, force: true });

await show(tok.regulator, '/reports', '3.5.10', '<b>Reports</b> in PDF and spreadsheet formats, built at that moment from the ledger and the database.');
await show(tok.admin, '/admin/users', '3.5.1', 'The administrator manages <b>users and roles</b>; each role sees only its own pages.');
await show(tok.admin, '/admin/audit', '3.5.1', 'The <b>audit log</b>: every log-in, refusal and action, including this demo.');
// Clean up: the demo company comes off the PACRA and ZRA stand-ins, and its bidder account and company record leave the
// database. Its audit log entries stay (no longer linked to an account), so the record of what happened is kept.
try {
  if (demoPacra) {
    const r = await fetch(`${API}/api/stand-ins/companies/${demoPacra}`, { method: 'DELETE', headers: { authorization: `Bearer ${tok.admin}` } });
    if (r.status !== 204) throw new Error(`stand-ins answered ${r.status}`);
    execFileSync('docker', ['exec', 'procurement-postgres-1', 'psql', '-U', 'procurement', '-d', 'procurement', '-v', 'ON_ERROR_STOP=1', '-q', '-c',
      `begin; update "AuditLog" set "userId" = null where "userId" in (select id from "User" where email = '${demoEmail}'); `
      + `delete from "User" where email = '${demoEmail}'; delete from "Supplier" where "pacraNumber" = '${demoPacra}'; commit;`]);
    console.log(`Cleaned up the demo company ${demoPacra} and its account.`);
  }
} catch (err) {
  console.warn(`Could not clean up the demo company ${demoPacra}: ${err.message}`);
}
await open(null, '/');
await caption('DONE', 'All ten functional requirements shown on the running system. This window closes in 30 seconds.');
await sleep(30000);
await browser.close();
