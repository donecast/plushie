// Refreshing while on Admin must load the user list. Runs the REAL boot() with
// a stubbed data layer and activeTab=admin in sessionStorage (no tab click).
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(new URL('.', import.meta.url).pathname, '..');
const server = http.createServer((req, res) => {
  const rel = req.url.split('?')[0].replace(/^\//, '');
  if (rel === 'shell') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '')); return;
  }
  try {
    const body = fs.readFileSync(path.join(ROOT, rel));
    res.writeHead(200, { 'content-type': rel.endsWith('.css') ? 'text/css' : rel.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const exe = fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
const browser = await chromium.launch({ executablePath: exe, headless: true });

async function run(fail, viewport) {
  const page = await browser.newPage({ viewport });
  await page.goto(`http://localhost:${port}/shell`, { waitUntil: 'domcontentloaded' });
  await page.evaluate((fail) => {
    sessionStorage.setItem('activeTab', 'admin');
    window.currentUser = { id: 'me', username: 'scott', isAdmin: true, canModerate: true };
    window.runAuthGate = async () => {}; window.removeBootSplash = () => {};
    window.idb = { getMeta: async () => null, setMeta: async () => {} };
    const gate = new Promise((r) => { window._release = r; });
    const known = {
      appSettings: {}, memberships: [], collectionId: 'c1',
      adminListUsers: async () => { await gate; if (fail) throw new Error('boom');
        return [{ id: 'me', username: 'scott', email: 's@example.com', created_at: '2026-06-01T00:00:00Z' },
                { id: 'u2', username: 'raven', email: 'r@example.com', created_at: '2026-06-02T00:00:00Z' }]; },
      adminListIncompleteSignups: async () => [{ id: 'a1', email: 'never@example.com', created_at: '2026-11-03T00:00:00Z', confirmed: false }],
    };
    window.data = new Proxy(known, { get: (t, k) => (k in t ? t[k] : async () => []), set: (t, k, v) => { t[k] = v; return true; } });
  }, fail);
  for (const f of ['app-core.js', 'app-catalog.js', 'app-collection.js', 'app-ui.js', 'app-trade.js',
                   'app-account.js', 'app-admin.js', 'app-admin-catalog.js', 'app-social.js']) {
    await page.addScriptTag({ url: `http://localhost:${port}/${f}` });
  }
  await page.evaluate(() => { window._bootErr = null; boot().catch((e) => { window._bootErr = e.stack; }); });
  await page.waitForTimeout(1200);
  const text = () => page.evaluate(() => document.getElementById('admin-content').innerText);
  const loading = await text();
  await page.evaluate(() => window._release());
  await page.waitForTimeout(800);
  const done = await text();
  const rows = await page.locator('#admin-content tr.admin-row').count();
  const bootErr = await page.evaluate(() => window._bootErr);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${viewport.width}-${fail ? 'fail' : 'ok'}.png`, fullPage: true });
  await page.close();
  return { loading, done, rows, bootErr };
}
const [ok, bad, phone] = await Promise.all([
  run(false, { width: 1300, height: 900 }), run(true, { width: 1300, height: 900 }), run(false, { width: 390, height: 664 })]);
await browser.close(); server.close();
const problems = [];
for (const [n, r] of Object.entries({ ok, bad, phone })) {
  if (r.bootErr) problems.push(`${n}: boot threw ${r.bootErr}`);
  if (!/Summoning the users/.test(r.loading)) problems.push(`${n}: no loading message`);
  if (/everyone who signed up finished/.test(r.loading + r.done)) problems.push(`${n}: false "None" message`);
}
for (const [n, r] of Object.entries({ ok, phone })) {
  if (r.rows !== 2) problems.push(`${n}: expected 2 user rows, got ${r.rows}`);
  if (!/never@example\.com/.test(r.done)) problems.push(`${n}: incomplete sign-up missing`);
}
if (!/Could not load users/.test(bad.done)) problems.push('bad: failure not shown');
if (problems.length) { console.error('FAIL:\n' + problems.join('\n')); process.exit(1); }
console.log('PASS — refresh on Admin loads users; loading and failure are never shown as empty.');
