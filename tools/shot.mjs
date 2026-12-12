#!/usr/bin/env node
// Screenshots with Playwright's headless shell (headless, WebGL through ANGLE): node tools/shot.mjs <url> <out.png> [width] [height] [waitMs]
//   node scripts/serve.mjs            (in another terminal: the dev pages at http://localhost:2772/driftking/dev/...)
//   node tools/shot.mjs "http://localhost:2772/driftking/dev/maps.html?map=city&view=top" tmp/city-top.png
// Waits for window.__ready, prints the page's #info text and its console errors. Needs `npm install` in tools/ once.
import { chromium } from 'playwright-core';

const [url, out, width = '1366', height = '768', wait = '2500'] = process.argv.slice(2);
if (!url || !out) {
    console.error('usage: node tools/shot.mjs <url> <out.png> [width] [height] [waitMs]');
    process.exit(1);
}

const browser = await chromium.launch({
    ...__launchTarget('msedge'),
    headless: true,
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: Number(width), height: Number(height) } });
const errors = [];
page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`${m.type()}: ${m.text()}`);
});
page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
await page.goto(url, { waitUntil: 'load' });
try {
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
} catch {
    errors.push('timeout: window.__ready never became true');
}
await page.waitForTimeout(Number(wait));
const info = await page.evaluate(() => document.getElementById('info')?.textContent ?? '');
await page.screenshot({ path: out });
await browser.close();
if (info) console.log(info);
for (const e of errors) console.log(e);
console.log(`saved ${out}`);

// Never Edge or Chrome on Windows: Playwright gives every launch a fresh profile, and each such start
// counts as a failed Windows sign-in (ten lock the account). There Playwright's own headless shell
// (npx playwright-core install chromium-headless-shell); elsewhere (CI on Linux) the channel stays as it was.
function __launchTarget(channel) {
  if (process.platform !== 'win32') return channel ? { channel } : {};
  const fs = process.getBuiltinModule('fs'), path = process.getBuiltinModule('path');
  const custom = process.env.PLAYWRIGHT_BROWSERS_PATH;
  const root = custom && custom !== '0' ? custom : path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  const shells = fs.existsSync(root) ? fs.readdirSync(root).filter(d => d.startsWith('chromium_headless_shell-')) : [];
  shells.sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const d of shells) {
    const exe = path.join(root, d, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe');
    if (fs.existsSync(exe)) return { executablePath: exe };
  }
  throw new Error(`No Playwright headless shell under ${root}: run "npx playwright-core install chromium-headless-shell" (never Edge or Chrome on Windows).`);
}
