/**
 * Reproducible real-browser E2E test over Chrome DevTools Protocol (zero dependencies).
 * Serves examples/demo.html locally on 127.0.0.1 with synthetic data and simulated destinations.
 *
 * Browser binary discovery order:
 * 1. CHROME_BIN environment variable
 * 2. Platform-standard Chrome / Chromium / Edge locations
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function findBrowserBinary() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  if (process.platform !== 'win32') {
    for (const cmd of ['google-chrome', 'chromium', 'chromium-browser']) {
      try {
        const found = execFileSync('which', [cmd], { encoding: 'utf8' }).trim();
        if (found) return found;
      } catch {
        // continue
      }
    }
  }
  throw new Error('No Chromium/Chrome/Edge binary found. Set CHROME_BIN to run browser E2E.');
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = new URL(req.url, 'http://127.0.0.1').pathname;
      const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
      const fullPath = path.join(rootDir, safePath);
      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

function waitForWsUrl(proc) {
  return new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(
      () => reject(new Error('Timeout waiting for DevTools WS: ' + stderr)),
      15000
    );
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (${code}): ${stderr}`));
    });
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}, sessionId = undefined) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify(payload));
    });
  }
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const browserBin = findBrowserBinary();
const { server, port } = await startStaticServer(REPO_ROOT);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-attr-kit-e2e-'));

const chromeArgs = [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--remote-debugging-port=0',
  `--user-data-dir=${userDataDir}`,
  'about:blank',
];
if (process.platform === 'linux') {
  chromeArgs.unshift('--no-sandbox');
}

const browser = spawn(browserBin, chromeArgs, { stdio: ['ignore', 'pipe', 'pipe'] });
let ws = null;

try {
  const browserWsUrl = await waitForWsUrl(browser);
  ws = new WebSocket(browserWsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  const cdp = new CDP(ws);

  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);

  const evalJs = async (expression) => {
    const r = await cdp.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: true },
      sessionId
    );
    if (r.exceptionDetails) {
      throw new Error('JS exception: ' + JSON.stringify(r.exceptionDetails));
    }
    return r.result.value;
  };

  const navAndWait = async (url) => {
    await cdp.send('Page.navigate', { url }, sessionId);
    for (let i = 0; i < 40; i++) {
      await delay(100);
      const ready = await evalJs('document.readyState === "complete" && !!window.__demoKit');
      if (ready) return;
    }
    throw new Error('Page did not become ready: ' + url);
  };

  const baseUrl = `http://127.0.0.1:${port}/examples/demo.html`;

  // 1. Capture URL params (gclid, utm_*, fbclid, msclkid) + legacy gclid
  await navAndWait(
    `${baseUrl}?gclid=TEST_GCLID_999&utm_source=demo_search&utm_medium=cpc&utm_campaign=launch_2026&fbclid=FB_DEMO_1&msclkid=MS_DEMO_2`
  );
  const afterCapture = await evalJs(
    '({ attr: window.__demoKit.getAttribution(), legacy: localStorage.getItem("gclid") })'
  );
  assert.strictEqual(afterCapture.attr.gclid, 'TEST_GCLID_999');
  assert.strictEqual(afterCapture.attr.utm_source, 'demo_search');
  assert.strictEqual(afterCapture.attr.fbclid, 'FB_DEMO_1');
  assert.strictEqual(afterCapture.attr.msclkid, 'MS_DEMO_2');
  assert.strictEqual(afterCapture.legacy, 'TEST_GCLID_999');

  // 2. Reload without query params -> persistence
  await navAndWait(baseUrl);
  const afterReload = await evalJs('window.__demoKit.getAttribution()');
  assert.strictEqual(afterReload.gclid, 'TEST_GCLID_999');
  assert.strictEqual(afterReload.utm_source, 'demo_search');
  assert.strictEqual(afterReload.fbclid, 'FB_DEMO_1');
  assert.strictEqual(afterReload.msclkid, 'MS_DEMO_2');

  // 3. Submit form -> 10 hidden fields
  await evalJs('document.getElementById("submit-btn").click()');
  await delay(100);
  const formOut = JSON.parse(await evalJs('document.getElementById("form-output").textContent'));
  assert.strictEqual(formOut.hiddenFields.gclid, 'TEST_GCLID_999');
  assert.strictEqual(formOut.hiddenFields.fbclid, 'FB_DEMO_1');
  assert.strictEqual(formOut.hiddenFields.msclkid, 'MS_DEMO_2');
  assert.strictEqual(Object.keys(formOut.hiddenFields).length, 10);

  // 4. Click simulated WhatsApp CTA -> enriched payload (no network)
  await evalJs('document.getElementById("wa-cta").click()');
  await delay(100);
  const waOut = JSON.parse(await evalJs('document.getElementById("wa-output").textContent'));
  assert.strictEqual(waOut.event_type, 'whatsapp_click');
  assert.strictEqual(waOut.metadata.target, 'hero_whatsapp_demo');
  assert.strictEqual(waOut.attribution.gclid, 'TEST_GCLID_999');

  // 5. Simulate TTL expiry -> purges BOTH primary and legacy gclid AND clears form fields
  await evalJs('document.getElementById("expire-btn").click()');
  await delay(100);
  const afterExpire = await evalJs(
    '({ attr: window.__demoKit.getAttribution(), expired: window.__demoKit.isAttributionExpired(), legacy: window.__demoKit.getLegacyGclid(), legacyRaw: localStorage.getItem("gclid"), legacyPayload: window.__demoKit.buildLegacyPayload({ source: "e2e" }), formGclid: document.querySelector("#demo-form input[name=gclid]").value })'
  );
  assert.strictEqual(afterExpire.attr, null);
  assert.strictEqual(afterExpire.expired, true);
  assert.strictEqual(afterExpire.legacy, null);
  assert.strictEqual(afterExpire.legacyRaw, null);
  assert.strictEqual(afterExpire.legacyPayload.gclid, null);
  assert.strictEqual(afterExpire.formGclid, '');

  // 6. Explicit consent revocation via clear button -> clears storage AND form hidden inputs
  await navAndWait(`${baseUrl}?gclid=REVOKE_BROWSER_1`);
  await evalJs('document.getElementById("clear-btn").click()');
  await delay(100);
  const afterClear = await evalJs(
    '({ attr: window.__demoKit.getAttribution(), legacy: localStorage.getItem("gclid"), formGclid: document.querySelector("#demo-form input[name=gclid]").value })'
  );
  assert.strictEqual(afterClear.attr, null);
  assert.strictEqual(afterClear.legacy, null);
  assert.strictEqual(afterClear.formGclid, '');

  // 7. DOM XSS safety in real Chromium
  const xssGclid = '<script>window.__xss=true</script>';
  const xssUtm = '"><img src=x onerror="window.__xss=true">';
  await navAndWait(
    `${baseUrl}?gclid=${encodeURIComponent(xssGclid)}&utm_source=${encodeURIComponent(xssUtm)}`
  );
  const xssCheck = await evalJs(`({
    xssRan: window.__xss === true,
    formScripts: document.querySelectorAll('#demo-form script, #demo-form img').length,
    gclidVal: document.querySelector('#demo-form input[name="gclid"]').value,
    utmVal: document.querySelector('#demo-form input[name="utm_source"]').value,
  })`);
  assert.strictEqual(xssCheck.xssRan, false);
  assert.strictEqual(xssCheck.formScripts, 0);
  assert.strictEqual(xssCheck.gclidVal, xssGclid);
  assert.strictEqual(xssCheck.utmVal, xssUtm);

  console.log(
    JSON.stringify(
      {
        status: 'PASS',
        browser: path.basename(browserBin),
        checks: [
          'url_capture_gclid_utm_fbclid_msclkid_and_legacy',
          'persistence_across_reload',
          'hidden_form_fields_injection_10',
          'whatsapp_cta_payload_enrichment',
          'ttl_expiration_purges_primary_and_legacy',
          'explicit_consent_revocation_clears_all',
          'real_dom_xss_safety',
        ],
      },
      null,
      2
    )
  );
} finally {
  if (ws) ws.close();
  browser.kill();
  await new Promise((resolve) => {
    browser.once('exit', resolve);
    setTimeout(resolve, 1500);
  });
  server.close();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // Best-effort cleanup on Windows if browser child releases lock late
  }
}
