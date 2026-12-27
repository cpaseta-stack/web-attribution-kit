/**
 * Payload: build the standard attribution object for backend/handoff.
 */

import { STORAGE_VERSION } from './constants.js';
import { getStored, getLegacyGclid } from './storage.js';

/**
 * Build public payload from stored attribution (or from provided data).
 * @param {Record<string, *> | null} [overrideData] - If provided, use this instead of storage
 * @returns {object} Standard payload: gclid, utm_*, fbclid, msclkid, landing_path, referrer, captured_at, storage_version
 */
export function buildPayload(overrideData = null) {
  const hasOverride = overrideData !== undefined && overrideData !== null;
  const stored = hasOverride ? null : getStored();
  const data = hasOverride ? overrideData : (stored?.data ?? {});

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
    captured_at: data.captured_at ?? stored?.captured_at ?? new Date().toISOString(),
    storage_version: data.storage_version ?? STORAGE_VERSION,
  };
}

/**
 * Build legacy handoff payload: { gclid, source }.
 *
 * Security & TTL policy:
 * - Uses the authoritative unexpired primary record from `getStored()`.
 * - An orphan legacy 'gclid' key (without a primary record/TTL) is NOT considered
 *   sufficient proof of validity by default (`allowLegacyFallback` defaults to `false`).
 * - Callers migrating from legacy scripts may explicitly opt in with `{ allowLegacyFallback: true }`,
 *   which is still blocked whenever the session has observed an expiration or revocation.
 *
 * @param {{ source?: string, allowLegacyFallback?: boolean }} [opts]
 * @returns {{ gclid: string | null, source: string | null }}
 */
export function buildLegacyPayload(opts = {}) {
  const stored = getStored();
  let gclid = null;
  if (stored) {
    gclid = stored.data?.gclid ?? null;
  } else if (opts.allowLegacyFallback === true) {
    gclid = getLegacyGclid({ allowOrphan: true });
  }
  return {
    gclid: gclid && String(gclid).trim() ? String(gclid).trim() : null,
    source: opts.source ?? null,
  };
}
