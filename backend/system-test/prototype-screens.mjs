// Screenshots of the simplified prototype's pages for docs/prototype/ (needs the stack and the demo accounts).
// Run from backend/: node system-test/prototype-screens.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { generate } from 'otplib';

const BASE = 'http://localhost:3000';
const OUT = fileURLToPath(new URL('../../docs/prototype/screens/', import.meta.url));
const live = new URL('../data/live/', import.meta.url);
const accounts = JSON.parse(fs.readFileSync(new URL('accounts.json', live)));
const secrets = JSON.parse(fs.readFileSync(new URL('secrets.json', live)));
const post = async (p, b) => (await fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const all = {};
for (const email of ['officer@moh.test', 'member1@moh.test', 'regulator@zppa.test']) {
  const l = await post('/api/auth/login', { email, password: accounts[email] });
  const s = l.token ? l : await post('/api/auth/code', { stepToken: l.stepToken, code: await generate({ secret: secrets[email] }) });
  all[email] = { token: s.token, user: s.user };
}
const contracts = await (await fetch(`${BASE}/api/contracts`, { headers: { authorization: `Bearer ${all['officer@moh.test'].token}` } })).json();
const { awardId, tenderRef } = contracts[0];
const shots = [
  ['01-login', null, '#/login'],
  ['02-officer-tenders', 'officer@moh.test', '#/tenders'],
  ['03-evaluation', 'member1@moh.test', `#/evaluation?ref=${encodeURIComponent(tenderRef)}`],
  ['04-contract', 'officer@moh.test', `#/contracts?id=${awardId}`],
  ['05-risk-alerts', 'regulator@zppa.test', '#/alerts'],
  ['06-public', null, `#/public?q=${encodeURIComponent(tenderRef.split('/').at(-1))}`],
];
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
for (const [name, who, hash] of shots) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluateOnNewDocument((s) => sessionStorage.setItem('proto.sessions', s), JSON.stringify({ all, current: who }));
  await page.goto(`${BASE}/${hash}`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true });
  await ctx.close();
}
await browser.close();
console.log(`${shots.length} screenshots in docs/prototype/screens/`);
