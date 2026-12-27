/**
 * Eventos persistibles alineados a sql/002_lead_attribution_events.sql.
 * El kit no escribe a DB; construye el objeto que un backend puede insertar.
 */

import { EVENT_TYPES } from './constants.js';
import { buildPayload } from './payload.js';

function generateAttributionId() {
  return 'attr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);
}

/**
 * Construye un objeto evento listo para persistir en lead_attribution_events (SQL 02).
 * Columnas: event_type, attribution_id, lead_id, payload_snapshot, metadata, created_at (backend usa occurred_at como created_at).
 * @param {string} eventType - Uno de EVENT_TYPES: capture_success | form_submit | whatsapp_click | payload_built
 * @param {object} [metadata] - Cta, label, etc. (JSONB)
 * @param {{ attribution_id?: string, lead_id?: string }} [opts]
 * @returns {object} { event_type, attribution_id, lead_id, payload_snapshot, metadata, occurred_at }
 */
export function buildAttributionEvent(eventType, metadata = {}, opts = {}) {
  const allowed = Object.values(EVENT_TYPES);
  const type = allowed.includes(eventType) ? eventType : EVENT_TYPES.PAYLOAD_BUILT;
  const payloadSnapshot = buildPayload();
  return {
    event_type: type,
    attribution_id: opts.attribution_id ?? generateAttributionId(),
    lead_id: opts.lead_id ?? null,
    payload_snapshot: payloadSnapshot,
    metadata: typeof metadata === 'object' && metadata !== null ? metadata : {},
    occurred_at: new Date().toISOString(),
  };
}
