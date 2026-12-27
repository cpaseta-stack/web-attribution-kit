/**
 * WhatsApp click: enrich CTA click with attribution payload for handoff.
 * This kit does NOT call WhatsApp API; it only records/enriches the click event.
 */

import { EVENT_NAMES } from './constants.js';
import { buildPayload } from './payload.js';

function emit(name, detail) {
  if (typeof window !== 'undefined' && window.dispatchEvent) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail }));
    } catch (_) {}
  }
}

/**
 * Build metadata for a WhatsApp button click (attribution + optional extra).
 * Use this in your click handler to send the payload to your backend or analytics collector.
 * @param {object} [metadata] - Optional extra (e.g. button_id, cta_label)
 * @returns {{ attribution: object, metadata: object, event_type: string }}
 */
export function trackWhatsAppClick(metadata = {}) {
  const attribution = buildPayload();
  const payload = {
    attribution,
    metadata: typeof metadata === 'object' && metadata !== null ? metadata : {},
    event_type: 'whatsapp_click',
    timestamp: new Date().toISOString(),
  };
  emit(EVENT_NAMES.WHATSAPP_CLICK_BOUND, payload);
  return payload;
}

/**
 * Bind a click listener to an element that opens WhatsApp (e.g. wa.me link).
 * Does not prevent default; only enriches the event and emits attribution:whatsapp_click_bound.
 * @param {Element} element
 * @param {(payload: object) => void} [onClick] - Optional callback with payload for sending to backend
 */
export function bindWhatsAppClick(element, onClick) {
  if (!element || typeof element.addEventListener !== 'function') return;
  element.addEventListener('click', (e) => {
    const payload = trackWhatsAppClick({
      target: element.getAttribute('data-cta') || element.getAttribute('aria-label') || 'whatsapp_cta',
    });
    if (typeof onClick === 'function') onClick(payload);
  });
}
