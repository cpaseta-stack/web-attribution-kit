/**
 * web-attribution-kit — Public API
 * Capture and preserve GCLID/UTM attribution; expose for forms and WhatsApp CTA.
 */

import { captureFromUrl } from './capture.js';
import {
  saveAttribution,
  getStored,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  getStorageHealth,
} from './storage.js';
import { buildPayload, buildLegacyPayload } from './payload.js';
import { buildAttributionEvent } from './persistenceEvents.js';
import { sendToEndpoint, sendLegacyPayload } from './send.js';
import { attachHiddenFieldsToForm, clearHiddenFieldsFromForm } from './formBinder.js';
import { trackWhatsAppClick, bindWhatsAppClick } from './whatsappClick.js';
import { STORAGE_KEY, LEGACY_GCLID_KEY, STORAGE_VERSION, DEFAULT_TTL_DAYS, EVENT_NAMES, EVENT_TYPES } from './constants.js';

/**
 * Get current attribution data (from storage). Same shape as buildPayload().
 * @returns {object | null}
 */
function getAttribution() {
  const stored = getStored();
  if (!stored || !stored.data) return null;
  return buildPayload(stored.data);
}

/**
 * Capture from current URL and persist if meaningful. Call once on load.
 * @param {{ ttlDays?: number, legacyMode?: boolean }} [opts] - legacyMode: also write gclid to localStorage['gclid'] for compatibility with original scripts
 * @returns {{ captured: boolean, data: object }}
 */
function captureAndSave(opts = {}) {
  const { data, hasMeaningful } = captureFromUrl();
  const result = saveAttribution(data, {
    ttlDays: opts.ttlDays,
    force: false,
    legacyMode: opts.legacyMode === true,
  });
  return {
    captured: result.saved && hasMeaningful,
    data: result.payload?.data ?? data,
  };
}

export {
  captureFromUrl,
  getAttribution,
  saveAttribution,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  getStorageHealth,
  attachHiddenFieldsToForm,
  clearHiddenFieldsFromForm,
  buildPayload,
  buildLegacyPayload,
  buildAttributionEvent,
  sendToEndpoint,
  sendLegacyPayload,
  trackWhatsAppClick,
  bindWhatsAppClick,
  captureAndSave,
  STORAGE_KEY,
  LEGACY_GCLID_KEY,
  STORAGE_VERSION,
  DEFAULT_TTL_DAYS,
  EVENT_NAMES,
  EVENT_TYPES,
};

export default {
  captureFromUrl,
  getAttribution,
  saveAttribution,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  getStorageHealth,
  attachHiddenFieldsToForm,
  clearHiddenFieldsFromForm,
  buildPayload,
  buildLegacyPayload,
  buildAttributionEvent,
  sendToEndpoint,
  sendLegacyPayload,
  trackWhatsAppClick,
  bindWhatsAppClick,
  captureAndSave,
  STORAGE_KEY,
  LEGACY_GCLID_KEY,
  STORAGE_VERSION,
  DEFAULT_TTL_DAYS,
  EVENT_NAMES,
  EVENT_TYPES,
};
