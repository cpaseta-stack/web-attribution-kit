/**
 * trackWhatsAppClick: payload enriquecido con atribución.
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { trackWhatsAppClick } from '../src/whatsappClick.js';
import { saveAttribution, getStorage } from '../src/storage.js';

function clearBefore() {
  try { getStorage().removeItem('web_attribution_data'); } catch (_) {}
}

describe('trackWhatsAppClick', () => {
  beforeEach(clearBefore);

  it('returns shape: attribution, metadata, event_type, timestamp', () => {
    const payload = trackWhatsAppClick({ cta: 'hero' });
    assert.ok(typeof payload.attribution === 'object');
    assert.strictEqual(payload.event_type, 'whatsapp_click');
    assert.ok(typeof payload.timestamp === 'string');
    assert.strictEqual(payload.metadata.cta, 'hero');
  });

  it('attribution includes gclid when present in storage', () => {
    saveAttribution({ gclid: 'WA1', utm_source: 'google' });
    const payload = trackWhatsAppClick({});
    assert.strictEqual(payload.attribution.gclid, 'WA1');
    assert.strictEqual(payload.attribution.utm_source, 'google');
  });
});
