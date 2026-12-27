/**
 * buildAttributionEvent: objeto alineado a sql/002_lead_attribution_events.sql
 */
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { buildAttributionEvent } from '../src/index.js';
import { EVENT_TYPES } from '../src/constants.js';
import { saveAttribution, getStorage } from '../src/storage.js';

function clearBefore() {
  try {
    getStorage().removeItem('web_attribution_data');
  } catch (_) {}
}

describe('buildAttributionEvent', () => {
  beforeEach(clearBefore);

  it('returns shape aligned to SQL 02: event_type, attribution_id, lead_id, payload_snapshot, metadata, occurred_at', () => {
    const ev = buildAttributionEvent(EVENT_TYPES.CAPTURE_SUCCESS, {});
    assert.strictEqual(ev.event_type, 'capture_success');
    assert.ok(typeof ev.attribution_id === 'string' && ev.attribution_id.startsWith('attr_'));
    assert.strictEqual(ev.lead_id, null);
    assert.ok(typeof ev.payload_snapshot === 'object');
    assert.ok(ev.payload_snapshot.gclid !== undefined);
    assert.ok(Array.isArray(ev.metadata) === false && typeof ev.metadata === 'object');
    assert.ok(typeof ev.occurred_at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(ev.occurred_at));
  });

  it('payload_snapshot matches buildPayload()', () => {
    saveAttribution({ gclid: 'EV1', utm_campaign: 'c1' });
    const ev = buildAttributionEvent(EVENT_TYPES.WHATSAPP_CLICK, { cta: 'hero' });
    assert.strictEqual(ev.payload_snapshot.gclid, 'EV1');
    assert.strictEqual(ev.payload_snapshot.utm_campaign, 'c1');
    assert.strictEqual(ev.metadata.cta, 'hero');
  });

  it('accepts opts.attribution_id and opts.lead_id', () => {
    const ev = buildAttributionEvent(EVENT_TYPES.FORM_SUBMIT, {}, {
      attribution_id: 'custom-id',
      lead_id: 'lead-123',
    });
    assert.strictEqual(ev.attribution_id, 'custom-id');
    assert.strictEqual(ev.lead_id, 'lead-123');
  });

  it('invalid eventType falls back to PAYLOAD_BUILT', () => {
    const ev = buildAttributionEvent('invalid_type', {});
    assert.strictEqual(ev.event_type, EVENT_TYPES.PAYLOAD_BUILT);
  });
});
