/**
 * Regression tests for OSS01-CERT01-REM01:
 * - Expired primary record invalidates legacy key; sendLegacyPayload never sends expired gclid.
 * - Explicit revocation (clearAttribution) purges primary and legacy keys.
 * - Identifier replacement prevents stale legacy gclid leakage.
 * - Corrupted storage records are purged safely without throwing or sending.
 * - Resilient in-memory fallback when localStorage exists and throws (or getter throws).
 * - Standalone FBCLID and MSCLKID capture and persistence align with public contract.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  captureFromUrl,
  saveAttribution,
  getAttribution,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  buildPayload,
  buildLegacyPayload,
  sendLegacyPayload,
  STORAGE_KEY,
  LEGACY_GCLID_KEY,
} from '../src/index.js';
import { getStored, getStorage } from '../src/storage.js';

const TEST_URL = 'https://example.test/collect';

function resetAll() {
  clearAttribution({ clearLegacy: true });
}

describe('CERT01-REM01 regressions: legacy TTL, revocation, replacement, corruption', () => {
  beforeEach(resetAll);

  it('expired primary record with legacyMode=true purges legacy gclid and never triggers fetch', async () => {
    const res = saveAttribution({ gclid: 'EXPIRED_GCLID_1', utm_source: 'ads' }, { legacyMode: true });
    assert.strictEqual(res.saved, true);
    assert.strictEqual(getLegacyGclid(), 'EXPIRED_GCLID_1');

    // Force primary record expiration
    const storage = getStorage();
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY));
    parsed.expires_at = new Date(Date.now() - 5000).toISOString();
    storage.setItem(STORAGE_KEY, JSON.stringify(parsed));

    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => {
      fetchCalls++;
      return Promise.resolve({ ok: true, status: 200 });
    };

    try {
      assert.strictEqual(getStored(), null);
      assert.strictEqual(getAttribution(), null);
      assert.strictEqual(getLegacyGclid(), null);
      assert.strictEqual(storage.getItem(LEGACY_GCLID_KEY), null);

      const legacyPayload = buildLegacyPayload({ source: 'form' });
      assert.strictEqual(legacyPayload.gclid, null);

      const sendRes = await sendLegacyPayload(TEST_URL, { source: 'form' });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(sendRes.reason, 'no_gclid');
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('sendLegacyPayload directly on an expired record (without prior getStored) still purges and does not fetch', async () => {
    saveAttribution({ gclid: 'EXPIRED_DIRECT_2' }, { legacyMode: true });
    const storage = getStorage();
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY));
    parsed.expires_at = new Date(Date.now() - 1000).toISOString();
    storage.setItem(STORAGE_KEY, JSON.stringify(parsed));

    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => {
      fetchCalls++;
      return Promise.resolve({ ok: true });
    };
    try {
      const sendRes = await sendLegacyPayload(TEST_URL, { source: 'direct' });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(sendRes.reason, 'no_gclid');
      assert.strictEqual(fetchCalls, 0);
      assert.strictEqual(getLegacyGclid(), null);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('explicit revocation via clearAttribution() purges both primary and legacy keys by default', async () => {
    saveAttribution({ gclid: 'REVOKE_ME' }, { legacyMode: true });
    assert.strictEqual(getLegacyGclid(), 'REVOKE_ME');

    clearAttribution();
    assert.strictEqual(getAttribution(), null);
    assert.strictEqual(getLegacyGclid(), null);

    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => {
      fetchCalls++;
      return Promise.resolve({ ok: true });
    };
    try {
      const sendRes = await sendLegacyPayload(TEST_URL, { source: 'revoked' });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('replacing attribution with non-gclid params removes stale legacy gclid', async () => {
    saveAttribution({ gclid: 'OLD_GCLID' }, { legacyMode: true });
    assert.strictEqual(getLegacyGclid(), 'OLD_GCLID');

    saveAttribution({ utm_source: 'newsletter', utm_medium: 'email' }, { legacyMode: true });
    assert.strictEqual(getAttribution().utm_source, 'newsletter');
    assert.strictEqual(getAttribution().gclid, null);
    assert.strictEqual(getLegacyGclid(), null);

    const legacyPayload = buildLegacyPayload({ source: 'email' });
    assert.strictEqual(legacyPayload.gclid, null);
  });

  it('corrupted JSON in primary storage purges both keys safely and does not fetch', async () => {
    const storage = getStorage();
    storage.setItem(STORAGE_KEY, '{corrupted-json');
    storage.setItem(LEGACY_GCLID_KEY, 'STALE_GCLID');

    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = () => {
      fetchCalls++;
      return Promise.resolve({ ok: true });
    };
    try {
      assert.strictEqual(getStored(), null);
      assert.strictEqual(getLegacyGclid(), null);
      const sendRes = await sendLegacyPayload(TEST_URL, { source: 'corrupt' });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('standalone legacy key (no primary record) respects allowLegacyFallback=false and clears on revocation', () => {
    getStorage().setItem(LEGACY_GCLID_KEY, 'STANDALONE_OLD_1');
    assert.strictEqual(getLegacyGclid(), 'STANDALONE_OLD_1');
    assert.strictEqual(buildLegacyPayload({ source: 's' }).gclid, 'STANDALONE_OLD_1');
    assert.strictEqual(buildLegacyPayload({ source: 's', allowLegacyFallback: false }).gclid, null);

    clearAttribution();
    assert.strictEqual(getLegacyGclid(), null);
  });
});

describe('CERT01-REM01 regressions: resilient in-memory fallback for restricted localStorage', () => {
  beforeEach(resetAll);

  it('falls back to in-memory storage when localStorage methods throw exceptions', () => {
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem() {
          throw new Error('SecurityError: storage blocked');
        },
        setItem() {
          throw new Error('QuotaExceededError: storage blocked');
        },
        removeItem() {
          throw new Error('SecurityError: storage blocked');
        },
      },
    });

    try {
      const res = saveAttribution({ gclid: 'MEM_GCLID_1', utm_source: 'restricted' }, { legacyMode: true });
      assert.strictEqual(res.saved, true);
      assert.strictEqual(getAttribution().gclid, 'MEM_GCLID_1');
      assert.strictEqual(getLegacyGclid(), 'MEM_GCLID_1');
      assert.strictEqual(isAttributionPresent(), true);
      assert.strictEqual(isAttributionExpired(), false);

      clearAttribution();
      assert.strictEqual(getAttribution(), null);
      assert.strictEqual(getLegacyGclid(), null);
    } finally {
      if (origDesc) Object.defineProperty(globalThis, 'localStorage', origDesc);
      else delete globalThis.localStorage;
    }
  });

  it('falls back to in-memory storage when accessing globalThis.localStorage getter throws', () => {
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError: access denied');
      },
    });

    try {
      const res = saveAttribution({ fbclid: 'MEM_FB_1' });
      assert.strictEqual(res.saved, true);
      assert.strictEqual(getAttribution().fbclid, 'MEM_FB_1');
      clearAttribution();
      assert.strictEqual(getAttribution(), null);
    } finally {
      if (origDesc) Object.defineProperty(globalThis, 'localStorage', origDesc);
      else delete globalThis.localStorage;
    }
  });
});

describe('CERT01-REM01 regressions: FBCLID and MSCLKID contract alignment', () => {
  beforeEach(resetAll);

  it('captures and persists standalone fbclid', () => {
    const { data, hasMeaningful } = captureFromUrl({
      search: '?fbclid=FB_CLICK_777',
      pathname: '/offer',
      referrer: 'https://social.example/',
    });
    assert.strictEqual(hasMeaningful, true);
    assert.strictEqual(data.fbclid, 'FB_CLICK_777');

    const { saved } = saveAttribution(data);
    assert.strictEqual(saved, true);
    assert.strictEqual(isAttributionPresent(), true);
    assert.strictEqual(getAttribution().fbclid, 'FB_CLICK_777');
    assert.strictEqual(buildPayload().fbclid, 'FB_CLICK_777');
  });

  it('captures and persists standalone msclkid', () => {
    const { data, hasMeaningful } = captureFromUrl({
      search: '?msclkid=MS_CLICK_888',
      pathname: '/offer',
      referrer: 'https://search.example/',
    });
    assert.strictEqual(hasMeaningful, true);
    assert.strictEqual(data.msclkid, 'MS_CLICK_888');

    const { saved } = saveAttribution(data);
    assert.strictEqual(saved, true);
    assert.strictEqual(isAttributionPresent(), true);
    assert.strictEqual(getAttribution().msclkid, 'MS_CLICK_888');
    assert.strictEqual(buildPayload().msclkid, 'MS_CLICK_888');
  });
});
