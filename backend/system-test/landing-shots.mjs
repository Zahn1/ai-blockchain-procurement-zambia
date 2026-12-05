// Screenshots of the landing page (desktop and phone) for Chapter 4. Run from backend/: node system-test/landing-shots.mjs
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const APP = process.env.APP_URL ?? 'http://localhost:5173';
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = fileURLToPath(new URL('../../docs/phase5/screenshots/', import.meta.url));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
for (const [name, width, height, mobile] of [['00-landing', 1440, 900, false], ['00-landing-phone', 390, 844, true]]) {
  await page.setViewport({ width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile });
  await page.goto(APP + '/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('dl');
  await new Promise((r) => setTimeout(r, 800)); // the hero's entrance
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage: true });
  console.log(`saved docs/phase5/screenshots/${name}.png`);
}
await browser.close();
