/**
 * Storage: persist/read/clear attribution with timestamp, TTL and version.
 * Uses localStorage when available and writable; transparently falls back to
 * in-memory storage when localStorage is unavailable or throws exceptions.
 *
 * Legacy key policy ('gclid'):
 * - Expiration of the primary record purges BOTH STORAGE_KEY and LEGACY_GCLID_KEY.
 * - Explicit revocation via clearAttribution() purges BOTH keys by default.
 * - Replacing attribution updates or removes LEGACY_GCLID_KEY so stale gclids never linger.
 * - A standalone pre-existing LEGACY_GCLID_KEY (when STORAGE_KEY is absent) is readable
 *   only for legacy migration compatibility until replaced or cleared.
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
import { sanitizeForStorage, hasMeaningfulAttribution, isNonEmptyString } from './validators.js';

const memoryFallback = Object.create(null);

function tryNativeLocalStorage() {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

const resilientStorage = {
  getItem(key) {
    const native = tryNativeLocalStorage();
    if (native) {
      try {
        const val = native.getItem(key);
        if (val !== null && val !== undefined) return val;
      } catch {
        // Fall through to in-memory fallback when native throws
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryFallback, key)
      ? memoryFallback[key]
      : null;
  },
  setItem(key, value) {
    const strVal = String(value);
    const native = tryNativeLocalStorage();
    if (native) {
      try {
        native.setItem(key, strVal);
        delete memoryFallback[key];
        return;
      } catch {
        // Native threw (e.g. QuotaExceededError / SecurityError); fall back to memory
      }
    }
    memoryFallback[key] = strVal;
  },
  removeItem(key) {
    const native = tryNativeLocalStorage();
    if (native) {
      try {
        native.removeItem(key);
      } catch {
        // Ignore native error and still clear memory fallback
      }
    }
    delete memoryFallback[key];
  },
};

function getStorage() {
  return resilientStorage;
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
 * @param {{ ttlDays?: number, force?: boolean, legacyMode?: boolean }} [opts]
 * @returns {{ saved: boolean, payload: object | null }}
 */
export function saveAttribution(data, opts = {}) {
  const ttlDays = opts.ttlDays ?? DEFAULT_TTL_DAYS;
  const force = opts.force === true;
  const cleaned = sanitizeForStorage(data, PAYLOAD_KEYS);
  if (!force && !hasMeaningfulAttribution(cleaned)) {
    if (isDebug()) console.debug('[web-attribution-kit] saveAttribution: no meaningful data, skip');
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
    if (opts.legacyMode === true && isNonEmptyString(cleaned.gclid)) {
      storage.setItem(LEGACY_GCLID_KEY, cleaned.gclid);
    } else {
      // Prevent stale legacy gclid from persisting across identifier replacements
      storage.removeItem(LEGACY_GCLID_KEY);
    }
    if (isDebug() && cleaned.gclid) {
      console.debug('[web-attribution-kit] GCLID stored', opts.legacyMode ? '(+ legacy key gclid)' : '');
    }
    emit(EVENT_NAMES.CAPTURE_SUCCESS, payload);
    return { saved: true, payload };
  } catch (e) {
    if (isDebug()) console.warn('[web-attribution-kit] saveAttribution failed', e);
    return { saved: false, payload: null };
  }
}

/**
 * Read stored attribution. Returns null if missing, corrupted, or expired.
 * When expired or corrupted, purges both STORAGE_KEY and LEGACY_GCLID_KEY.
 * @returns {object | null} { data, captured_at, expires_at, version } or null
 */
export function getStored() {
  const storage = getStorage();
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return null;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    clearAttribution({ clearLegacy: true });
    return null;
  }

  if (!payload || typeof payload !== 'object' || !payload.data || typeof payload.data !== 'object') {
    clearAttribution({ clearLegacy: true });
    return null;
  }

  if (payload.expires_at !== undefined && payload.expires_at !== null) {
    const expMs = new Date(payload.expires_at).getTime();
    if (Number.isNaN(expMs) || expMs <= Date.now()) {
      clearAttribution({ clearLegacy: true });
      return null;
    }
  }

  emit(EVENT_NAMES.LOADED_FROM_STORAGE, payload);
  return payload;
}

/**
 * Remove stored attribution (explicit revocation / cleanup).
 * Removes both STORAGE_KEY and LEGACY_GCLID_KEY by default.
 * @param {{ legacyMode?: boolean, clearLegacy?: boolean }} [opts]
 */
export function clearAttribution(opts = {}) {
  try {
    const storage = getStorage();
    storage.removeItem(STORAGE_KEY);
    const shouldClearLegacy = opts.clearLegacy !== false;
    if (shouldClearLegacy || opts.legacyMode === true) {
      storage.removeItem(LEGACY_GCLID_KEY);
    }
  } catch (_) {}
}

/**
 * Read gclid from legacy key ('gclid').
 * - If a primary record exists and is expired/corrupted, both keys are purged and null is returned.
 * - If a valid primary record exists, its gclid is authoritative (never falls back to stale legacy).
 * - Only when no primary record exists does it return a standalone pre-existing legacy gclid.
 * @returns {string | null}
 */
export function getLegacyGclid() {
  const storage = getStorage();
  const hasPrimaryRaw = storage.getItem(STORAGE_KEY) !== null;
  if (hasPrimaryRaw) {
    const stored = getStored();
    if (!stored) return null;
    const primaryGclid = stored.data?.gclid;
    return isNonEmptyString(primaryGclid) ? primaryGclid.trim() : null;
  }
  const legacy = storage.getItem(LEGACY_GCLID_KEY);
  return isNonEmptyString(legacy) ? legacy.trim() : null;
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
