/**
 * Storage: persist/read/clear attribution with timestamp, TTL and version.
 * Uses localStorage when available; fallback in-memory for SSR or private mode.
 */

import {
  STORAGE_KEY,
  LEGACY_GCLID_KEY,
  STORAGE_VERSION,
  DEFAULT_TTL_DAYS,
  PAYLOAD_KEYS,
  DEBUG_FLAG,
  EVENT_NAMES,
} from './constants.js';
import { sanitizeForStorage, hasMeaningfulAttribution } from './validators.js';

let memoryFallback = null;

function getStorage() {
  if (typeof localStorage !== 'undefined') return localStorage;
  if (memoryFallback === null) memoryFallback = Object.create(null);
  return {
    getItem(k) { return memoryFallback[k] ?? null; },
    setItem(k, v) { memoryFallback[k] = String(v); },
    removeItem(k) { delete memoryFallback[k]; },
  };
}

function isDebug() {
  try {
    const s = getStorage();
    return s.getItem(DEBUG_FLAG) === 'true' || s.getItem(DEBUG_FLAG) === '1';
  } catch {
    return false;
  }
}

function emit(name, detail) {
  if (typeof window === 'undefined' || !window.dispatchEvent) return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch (_) {}
}

/**
 * @param {number} days
 * @returns {string} ISO date string
 */
function addDays(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

/**
 * Save attribution data. Only persists if hasMeaningful or force.
 * @param {Record<string, *>} data - Raw attribution data
 * @param {{ ttlDays?: number, force?: boolean }} [opts]
 * @returns {{ saved: boolean, payload: object | null }}
 */
export function saveAttribution(data, opts = {}) {
  const ttlDays = opts.ttlDays ?? DEFAULT_TTL_DAYS;
  const force = opts.force === true;
  const cleaned = sanitizeForStorage(data, PAYLOAD_KEYS);
  if (!force && !hasMeaningfulAttribution(cleaned)) {
    if (isDebug()) console.debug('[kit-gclid] saveAttribution: no meaningful data, skip');
    return { saved: false, payload: null };
  }
  const capturedAt = new Date().toISOString();
  const expiresAt = addDays(ttlDays);
  const payload = {
    data: cleaned,
    captured_at: capturedAt,
    expires_at: expiresAt,
    version: STORAGE_VERSION,
  };
  try {
    const storage = getStorage();
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    if (opts.legacyMode === true && cleaned.gclid) {
      storage.setItem(LEGACY_GCLID_KEY, cleaned.gclid);
    }
    if (isDebug() && cleaned.gclid) {
      console.debug('[kit-gclid] GCLID stored', opts.legacyMode ? '(+ legacy key gclid)' : '');
    }
    emit(EVENT_NAMES.CAPTURE_SUCCESS, payload);
    return { saved: true, payload };
  } catch (e) {
    if (isDebug()) console.warn('[kit-gclid] saveAttribution failed', e);
    return { saved: false, payload: null };
  }
}

/**
 * Read stored attribution. Returns null if missing or expired.
 * @returns {object | null} { data, captured_at, expires_at, version } or null
 */
export function getStored() {
  try {
    const raw = getStorage().getItem(STORAGE_KEY);
    if (!raw) return null;
    const payload = JSON.parse(raw);
    if (!payload || typeof payload !== 'object') return null;
    if (payload.expires_at && new Date(payload.expires_at) <= new Date()) {
      clearAttribution();
      return null;
    }
    emit(EVENT_NAMES.LOADED_FROM_STORAGE, payload);
    return payload;
  } catch {
    return null;
  }
}

/**
 * Remove stored attribution.
 * @param {{ legacyMode?: boolean }} [opts] - If true, also remove LEGACY_GCLID_KEY ('gclid').
 */
export function clearAttribution(opts = {}) {
  try {
    const storage = getStorage();
    storage.removeItem(STORAGE_KEY);
    if (opts.legacyMode === true) storage.removeItem(LEGACY_GCLID_KEY);
  } catch (_) {}
}

/**
 * Read gclid from legacy key only (localStorage['gclid']). For compatibility with scripts that used that key.
 * @returns {string | null}
 */
export function getLegacyGclid() {
  try {
    return getStorage().getItem(LEGACY_GCLID_KEY);
  } catch {
    return null;
  }
}

/**
 * @returns {boolean}
 */
export function isAttributionPresent() {
  const stored = getStored();
  return stored !== null && hasMeaningfulAttribution(stored.data || {});
}

/**
 * @returns {boolean}
 */
export function isAttributionExpired() {
  const stored = getStored();
  if (!stored) return true;
  if (!stored.expires_at) return false;
  return new Date(stored.expires_at) <= new Date();
}

export { getStorage, isDebug };
