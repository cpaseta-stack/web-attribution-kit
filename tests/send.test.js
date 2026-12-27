/**
 * sendToEndpoint / sendLegacyPayload: envío HTTP opcional.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { sendToEndpoint, sendLegacyPayload } from '../src/send.js';
import { saveAttribution, getStorage } from '../src/storage.js';

const TEST_URL = 'https://example.com/collect';

function clearBefore() {
  try { getStorage().removeItem('web_attribution_data'); getStorage().removeItem('gclid'); } catch (_) {}
}

describe('sendToEndpoint', () => {
  it('rejects when url is missing or empty', async () => {
    await assert.rejects(sendToEndpoint('', {}), /url is required/);
    await assert.rejects(sendToEndpoint(null, {}), /url is required/);
    await assert.rejects(sendToEndpoint('  ', {}), /url is required/);
  });

  it('serializes payload as JSON body and uses default POST + headers', async () => {
    let capturedInit;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      capturedInit = init;
      return Promise.resolve({ ok: true, status: 200 });
    };
    try {
      await sendToEndpoint(TEST_URL, { gclid: 'X', source: 'form' });
      assert.strictEqual(capturedInit.method, 'POST');
      assert.strictEqual(capturedInit.headers['Content-Type'], 'application/json');
      assert.strictEqual(capturedInit.body, JSON.stringify({ gclid: 'X', source: 'form' }));
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('rejects when fetch is not available', async () => {
    const orig = globalThis.fetch;
    globalThis.fetch = undefined;
    try {
      await assert.rejects(sendToEndpoint(TEST_URL, {}), /fetch is not available/);
    } finally {
      globalThis.fetch = orig;
    }
  });

  it('allows custom method and headers via opts', async () => {
    let capturedInit;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      capturedInit = init;
      return Promise.resolve({ ok: true });
    };
    try {
      await sendToEndpoint(TEST_URL, { a: 1 }, { method: 'PUT', headers: { 'X-Custom': 'y' } });
      assert.strictEqual(capturedInit.method, 'PUT');
      assert.strictEqual(capturedInit.headers['X-Custom'], 'y');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('passes opts.mode to fetch init (e.g. no-cors)', async () => {
    let capturedInit;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      capturedInit = init;
      return Promise.resolve({ ok: true });
    };
    try {
      await sendToEndpoint(TEST_URL, { foo: 'bar' }, { mode: 'no-cors' });
      assert.strictEqual(capturedInit.mode, 'no-cors');
      assert.strictEqual(capturedInit.method, 'POST');
      assert.strictEqual(capturedInit.body, JSON.stringify({ foo: 'bar' }));
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});

describe('sendLegacyPayload', () => {
  beforeEach(clearBefore);

  it('when no gclid, does not fetch and returns { sent: false, reason: no_gclid, payload }', async () => {
    const result = await sendLegacyPayload(TEST_URL, { source: 'formulario' });
    assert.strictEqual(result.sent, false);
    assert.strictEqual(result.reason, 'no_gclid');
    assert.strictEqual(result.payload.gclid, null);
    assert.strictEqual(result.payload.source, 'formulario');
  });

  it('when gclid present, builds { gclid, source } and sends via fetch', async () => {
    saveAttribution({ gclid: 'G99' });
    let capturedBody;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      capturedBody = JSON.parse(init.body);
      return Promise.resolve({ ok: true, status: 200 });
    };
    try {
      const result = await sendLegacyPayload(TEST_URL, { source: 'formulario' });
      assert.strictEqual(result.sent, true);
      assert.ok(result.response);
      assert.strictEqual(capturedBody.gclid, 'G99');
      assert.strictEqual(capturedBody.source, 'formulario');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('rejects when url is empty', async () => {
    saveAttribution({ gclid: 'X' });
    await assert.rejects(sendLegacyPayload('', { source: 'formulario' }), /url is required/);
  });
});
