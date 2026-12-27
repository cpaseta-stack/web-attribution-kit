/**
 * Payload: build the standard attribution object for backend/handoff.
 */

import { STORAGE_VERSION } from './constants.js';
import { getStored, getLegacyGclid } from './storage.js';

/**
 * Build public payload from stored attribution (or from provided data).
 * @param {Record<string, *> | null} [overrideData] - If provided, use this instead of storage
 * @returns {object} Standard payload: gclid, utm_*, landing_path, referrer, captured_at, storage_version
 */
export function buildPayload(overrideData = null) {
  const data = overrideData !== undefined && overrideData !== null
    ? overrideData
    : (getStored()?.data ?? {});

  return {
    gclid: data.gclid ?? null,
    utm_source: data.utm_source ?? null,
    utm_medium: data.utm_medium ?? null,
    utm_campaign: data.utm_campaign ?? null,
    utm_term: data.utm_term ?? null,
    utm_content: data.utm_content ?? null,
    fbclid: data.fbclid ?? null,
    msclkid: data.msclkid ?? null,
    landing_path: data.landing_path ?? null,
    referrer: data.referrer ?? null,
    captured_at: data.captured_at ?? getStored()?.captured_at ?? new Date().toISOString(),
    storage_version: data.storage_version ?? STORAGE_VERSION,
  };
}

/**
 * Build payload compatible with Script 2 original: { gclid, source }.
 * Use for POST body when replicating the partner's Apps Script handoff (endpoint configurable by consumer).
 * @param {{ source?: string }} [opts] - e.g. { source: 'formulario' }
 * @returns {{ gclid: string | null, source: string | null }}
 */
export function buildLegacyPayload(opts = {}) {
  const stored = getStored();
  const gclid = stored?.data?.gclid ?? getLegacyGclid() ?? null;
  return {
    gclid: gclid && String(gclid).trim() ? String(gclid).trim() : null,
    source: opts.source ?? null,
  };
}
