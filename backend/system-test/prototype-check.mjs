// Checks the simplified prototype page (http://localhost:3000): signs the seven people in, opens the page in Chrome,
// clicks every step's buttons in order, and records what each step showed. Writes docs/prototype/check-results.md and
// a full-page screenshot. Needs the whole stack running and the demo accounts in backend/data/live (git-ignored).
// Run from backend/: node system-test/prototype-check.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { generate } from 'otplib';

const API = 'http://localhost:3000';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = fileURLToPath(new URL('../../docs/prototype/', import.meta.url));
const live = new URL('../data/live/', import.meta.url);
const accounts = JSON.parse(fs.readFileSync(new URL('accounts.json', live)));
const secrets = JSON.parse(fs.readFileSync(new URL('secrets.json', live)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PEOPLE = { officer: 'officer@moh.test', alpha: 'grace@alpha.test', bravo: 'peter@bravo.test', m1: 'member1@moh.test',
  m2: 'member2@moh.test', inspector: 'inspector@moh.test', regulator: 'regulator@zppa.test' };
const post = async (path, body) => (await fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const sessions = {};
for (const [who, email] of Object.entries(PEOPLE)) {
  const l = await post('/api/auth/login', { email, password: accounts[email] });
  const s = await post('/api/auth/code', { stepToken: l.stepToken, code: await generate({ secret: secrets[email] }) });
  if (!s.token) throw new Error(`${email}: ${JSON.stringify(s)}`);
  sessions[who] = { token: s.token, user: s.user };
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
await page.evaluateOnNewDocument((s) => { if (!sessionStorage.getItem('prototype.sessions')) sessionStorage.setItem('prototype.sessions', s); }, JSON.stringify(sessions));
await page.goto(API, { waitUntil: 'networkidle0' });

const results = [];
async function click(section, label) {
  const buttons = await page.$$(`#${section} button`);
  for (const b of buttons) {
    if ((await b.evaluate((e) => e.textContent.trim())) === label) {
      const before = await page.$eval(`#${section} .out`, (o) => o.children.length);
      await b.evaluate((e) => e.click()); // not a mouse click: the sticky header can cover the button
      for (let i = 0; i < 120 && (await page.$eval(`#${section} .out`, (o) => o.children.length)) === before; i += 1) await sleep(250);
      const msg = await page.$eval(`#${section} .out .msg`, (m) => ({ tone: m.className.replace('msg ', ''), text: m.innerText.replace(/\s+/g, ' ').trim() }));
      results.push({ section, label, ...msg });
      console.log(`${msg.tone.padEnd(4)} ${section} ${label} — ${msg.text.slice(0, 150)}`);
      return msg;
    }
  }
  throw new Error(`No button "${label}" in ${section}`);
}

await click('s1', 'Try a wrong password');
await click('s1', 'A bidder tries to open the user list');
await click('s2', 'Company with an expired tax clearance');
await click('s2', 'Company removed from PACRA');
await click('s2', 'Company already registered');
await page.select('#closeMins', '2');
await click('s3', 'Publish the tender');
await click('s3', 'Check the genuine document');
await click('s3', 'Check a copy with 30 days changed to 60');
await click('s4', 'Alpha Computers bids');
await click('s4', 'Bravo Tech bids');
await click('s4', 'Check Alpha\'s receipt');
await click('s4', 'Check a forged receipt');
await click('s5', 'Officer appoints the committee');
await click('s5', 'Try to open now');
const closing = await page.evaluate(() => JSON.parse(sessionStorage.getItem('prototype.story')).closing);
const wait = new Date(closing) - Date.now() + 2000;
if (wait > 0) {
  console.log(`… waiting ${Math.round(wait / 1000)} s for the tender to close`);
  // Keep the page busy while waiting: an idle headless page can be discarded
  const until = Date.now() + wait;
  while (Date.now() < until) { await page.evaluate(() => document.getElementById('story').textContent); await sleep(3000); }
}
await click('s4', 'After closing: Bravo tries another bid');
await click('s5', 'Member 1 approves opening');
await click('s5', 'Member 2 approves opening');
await click('s5', 'Open the bids');
await click('s5', 'Committee records prices and scores');
await click('s5', 'Recommend the other bid without a reason');
await click('s5', 'Recommend the top-ranked bid');
await click('s6', 'Officer awards the contract');
await click('s6', 'Officer signs the contract (2 milestones)');
const certified = await click('s6', 'Inspector certifies milestone 1');
await click('s7', 'Show the AI\'s score and reasons');
if (/HELD/.test(certified.text)) {
  await click('s8', 'Regulator decides "monitor"');
  await click('s8', 'Officer retries the held payment');
}
await click('s8', 'Show the full history');
await click('s9', 'Search as the public');
await click('s9', 'Check the completion certificate');
await click('s9', 'Check a certificate with 40 changed to 38');
await click('s9', 'Download OCDS');
await click('s10', 'Procurement report (PDF)');
await click('s10', 'Payment report (spreadsheet)');
await click('s10', 'Show SMS messages sent');

fs.mkdirSync(OUT, { recursive: true });
await page.screenshot({ path: `${OUT}prototype-after-run.png`, fullPage: true });
await browser.close();

// Expected outcome of each check: refusals are the point of several steps
const bad = results.filter((r) => r.tone === 'bad' && !/does NOT match/.test(r.text));
const lines = ['# Simplified prototype: check run', '',
  `Run on ${new Date().toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Lusaka' })} against the live system.`,
  'Every button on the page was clicked in order by `backend/system-test/prototype-check.mjs`; this is what each step showed.', '',
  '| Step | Button | Result shown |', '|---|---|---|',
  ...results.map((r) => `| ${r.section.slice(1)} | ${r.label} | ${r.text.replace(/\|/g, '/').slice(0, 300)} |`), '',
  `Unexpected results: ${bad.length ? bad.map((b) => `${b.section} ${b.label}`).join('; ') : 'none'}.`, ''];
fs.writeFileSync(`${OUT}check-results.md`, lines.join('\n'));
console.log(`\n${results.length} clicks; unexpected: ${bad.length}. Written to docs/prototype/`);
