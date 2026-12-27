import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { buildPayload, buildLegacyPayload } from '../src/payload.js';
import { saveAttribution, clearAttribution, getStorage } from '../src/storage.js';

const STORAGE_KEY = 'web_attribution_data';
function clearBefore() {
  try { getStorage().removeItem(STORAGE_KEY); } catch (_) {}
}

describe('payload', () => {
  beforeEach(clearBefore);

  it('buildPayload returns standard shape with nulls when empty', () => {
    const p = buildPayload();
    assert.ok('gclid' in p);
    assert.ok('utm_source' in p);
    assert.ok('utm_campaign' in p);
    assert.ok('landing_path' in p);
    assert.ok('referrer' in p);
    assert.ok('captured_at' in p);
    assert.ok('storage_version' in p);
    assert.strictEqual(p.storage_version, '1.0');
  });

  it('buildPayload(overrideData) uses provided data', () => {
    const p = buildPayload({
      gclid: 'OVERRIDE',
      utm_source: 'bing',
    });
    assert.strictEqual(p.gclid, 'OVERRIDE');
    assert.strictEqual(p.utm_source, 'bing');
  });

  it('buildPayload from storage after save', () => {
    saveAttribution({
      gclid: 'S1',
      utm_medium: 'cpc',
      landing_path: '/lp',
    });
    const p = buildPayload();
    assert.strictEqual(p.gclid, 'S1');
    assert.strictEqual(p.utm_medium, 'cpc');
    assert.strictEqual(p.landing_path, '/lp');
  });

  it('buildLegacyPayload returns { gclid, source }', () => {
    saveAttribution({ gclid: 'L1' });
    const leg = buildLegacyPayload({ source: 'formulario' });
    assert.strictEqual(leg.gclid, 'L1');
    assert.strictEqual(leg.source, 'formulario');
  });
});
