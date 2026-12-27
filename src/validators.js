/**
 * Validators: discard empty/invalid values and ensure minimal structure.
 */

import { URL_PARAMS, STORAGE_VERSION } from './constants.js';

/**
 * Returns true if value is a non-empty string.
 * @param {*} v
 * @returns {boolean}
 */
export function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Build attribution data from URL search params. Only includes non-empty values.
 * @param {URLSearchParams} params
 * @param {{ landing_path?: string, referrer?: string }} extra
 * @returns {Record<string, string|null>}
 */
export function parseAndValidateFromParams(params, extra = {}) {
  const data = {};
  for (const [key, paramName] of Object.entries(URL_PARAMS)) {
    const val = params.get(paramName);
    data[key] = isNonEmptyString(val) ? val.trim() : null;
  }
  if (isNonEmptyString(extra.landing_path)) data.landing_path = extra.landing_path;
  else data.landing_path = null;
  if (isNonEmptyString(extra.referrer)) data.referrer = extra.referrer;
  else data.referrer = null;
  data.storage_version = STORAGE_VERSION;
  return data;
}

/**
 * Check if attribution data has at least one meaningful field (gclid, fbclid, msclkid, or any utm).
 * @param {Record<string, *>} data
 * @returns {boolean}
 */
export function hasMeaningfulAttribution(data) {
  if (!data || typeof data !== 'object') return false;
  const meaningful = [
    'gclid',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
    'fbclid',
    'msclkid',
  ];
  return meaningful.some((k) => isNonEmptyString(data[k]));
}

/**
 * Sanitize object for storage: only keep known string keys with non-empty values.
 * @param {Record<string, *>} data
 * @param {string[]} allowedKeys
 * @returns {Record<string, string>}
 */
export function sanitizeForStorage(data, allowedKeys) {
  const out = {};
  if (!data || typeof data !== 'object') return out;
  for (const k of allowedKeys) {
    const v = data[k];
    if (isNonEmptyString(v)) out[k] = String(v).trim();
  }
  return out;
}
