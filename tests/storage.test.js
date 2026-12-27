import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  saveAttribution,
  getStored,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  getStorage,
} from '../src/storage.js';

const STORAGE_KEY = 'web_attribution_data';
const LEGACY_GCLID_KEY = 'gclid';

function clearBefore() {
  try {
    const s = getStorage();
    s.removeItem(STORAGE_KEY);
    s.removeItem(LEGACY_GCLID_KEY);
  } catch (_) {}
}

describe('storage', () => {
  beforeEach(clearBefore);

  it('saves and reads attribution', () => {
    const { saved, payload } = saveAttribution({
      gclid: 'X99',
      utm_source: 'google',
    });
    assert.strictEqual(saved, true);
    assert.ok(payload?.captured_at);
    assert.ok(payload?.expires_at);
    assert.strictEqual(payload?.version, '1.0');

    const stored = getStored();
    assert.ok(stored);
    assert.strictEqual(stored.data?.gclid, 'X99');
    assert.strictEqual(stored.data?.utm_source, 'google');
  });

  it('does not save when no meaningful data', () => {
    const { saved } = saveAttribution({ foo: 'bar' });
    assert.strictEqual(saved, false);
    assert.strictEqual(getStored(), null);
  });

  it('clearAttribution removes stored data', () => {
    saveAttribution({ gclid: 'Y' }, { force: true });
    assert.ok(isAttributionPresent());
    clearAttribution();
    assert.strictEqual(isAttributionPresent(), false);
    assert.strictEqual(getStored(), null);
  });

  it('isAttributionPresent returns true when data exists', () => {
    saveAttribution({ utm_campaign: 'test' });
    assert.strictEqual(isAttributionPresent(), true);
  });

  it('isAttributionExpired returns true when no data', () => {
    assert.strictEqual(isAttributionExpired(), true);
  });

  it('legacyMode dual-writes gclid to key "gclid"', () => {
    saveAttribution({ gclid: 'LEGACY99', utm_source: 'google' }, { legacyMode: true });
    assert.strictEqual(getLegacyGclid(), 'LEGACY99');
    assert.ok(getStored()?.data?.gclid === 'LEGACY99');
  });

  it('clearAttribution with legacyMode removes legacy key', () => {
    saveAttribution({ gclid: 'Z' }, { force: true, legacyMode: true });
    assert.strictEqual(getLegacyGclid(), 'Z');
    clearAttribution({ legacyMode: true });
    assert.strictEqual(getLegacyGclid(), null);
    assert.strictEqual(getStored(), null);
  });

  it('getStored returns null when payload is expired (TTL)', () => {
    saveAttribution({ gclid: 'T1' }, { force: true });
    const raw = getStorage().getItem(STORAGE_KEY);
    const payload = JSON.parse(raw);
    payload.expires_at = new Date(Date.now() - 1000).toISOString();
    getStorage().setItem(STORAGE_KEY, JSON.stringify(payload));
    assert.strictEqual(getStored(), null);
  });
});
