/**
 * Equivalencia funcional con Script 1 y Script 2 originales del socio.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { captureFromUrl, getAttribution, getLegacyGclid, buildLegacyPayload, saveAttribution } from '../src/index.js';
import { getStorage } from '../src/storage.js';

const LEGACY_GCLID_KEY = 'gclid';

function clearBefore() {
  try {
    const s = getStorage();
    s.removeItem('web_attribution_data');
    s.removeItem(LEGACY_GCLID_KEY);
  } catch (_) {}
}

describe('Script 1 equivalence', () => {
  beforeEach(clearBefore);

  it('captures gclid from URL and persists (like Script 1)', () => {
    const { data, hasMeaningful } = captureFromUrl({
      search: '?gclid=ABC123',
      pathname: '/',
      referrer: '',
    });
    assert.strictEqual(data.gclid, 'ABC123');
    assert.strictEqual(hasMeaningful, true);
    saveAttribution(data, { legacyMode: true });
    assert.strictEqual(getLegacyGclid(), 'ABC123');
    const att = getAttribution();
    assert.strictEqual(att?.gclid, 'ABC123');
  });

  it('with legacyMode, key "gclid" is set for readers expecting Script 1', () => {
    const { data } = captureFromUrl({ search: '?gclid=SCRIPT1', pathname: '/', referrer: '' });
    saveAttribution(data, { legacyMode: true });
    assert.strictEqual(getStorage().getItem(LEGACY_GCLID_KEY), 'SCRIPT1');
  });
});

describe('Script 2 equivalence', () => {
  beforeEach(clearBefore);

  it('buildLegacyPayload returns { gclid, source } compatible with Script 2 POST body', () => {
    saveAttribution({ gclid: 'G2', utm_campaign: 'c1' });
    const legacy = buildLegacyPayload({ source: 'formulario' });
    assert.strictEqual(legacy.gclid, 'G2');
    assert.strictEqual(legacy.source, 'formulario');
  });

  it('buildLegacyPayload reads orphan legacy key only with explicit opt-in when main storage empty', () => {
    getStorage().setItem(LEGACY_GCLID_KEY, 'from_legacy');
    // Default policy: orphan legacy key without TTL is NOT treated as valid
    assert.strictEqual(buildLegacyPayload({ source: 'formulario' }).gclid, null);
    // Explicit opt-in for legacy migration
    const legacy = buildLegacyPayload({ source: 'formulario', allowLegacyFallback: true });
    assert.strictEqual(legacy.gclid, 'from_legacy');
    assert.strictEqual(legacy.source, 'formulario');
  });
});
