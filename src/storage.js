/**
 * Storage: authoritative in-session logical state machine with persistent localStorage
 * synchronization and resilient in-memory fallback.
 *
 * Logical source of truth & priority policy:
 * 1. In-session logical state (`sessionState`) is authoritative once any write, expiration,
 *    or explicit revocation occurs in the current session:
 *    - `mode: 'active'`      -> latest accepted valid attribution record.
 *    - `mode: 'invalidated'` -> expired, corrupted, or explicitly revoked; never resurrects
 *                               from stale localStorage or surviving legacy keys.
 *    - `mode: 'uninitialized'` -> fresh session; hydrates from localStorage primary record.
 * 2. When native localStorage fails (getter, getItem, setItem, or removeItem throws),
 *    `sessionState` remains authoritative and marks `dirtyPersist = true`, reconciling
 *    native storage automatically once it recovers.
 * 3. Legacy key ('gclid') without TTL is NOT treated as valid by default. Orphan recovery
 *    requires explicit opt-in (`{ allowOrphan: true }` / `{ allowLegacyFallback: true }`)
 *    and is strictly forbidden whenever the session is invalidated or storage is uncertain.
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

const memoryMirror = Object.create(null);

const sessionState = {
  /** @type {'uninitialized' | 'active' | 'invalidated'} */
  mode: 'uninitialized',
  /** @type {object | null} */
  record: null,
  legacyModeActive: false,
  clearLegacyPending: true,
  dirtyPersist: false,
  /** @type {Array<{ operation: string, key: string, message: string }>} */
  lastErrors: [],
};

function tryNativeLocalStorage() {
  try {
    if (typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined') {
      return { ok: true, storage: globalThis.localStorage };
    }
    return { ok: false, storage: null, error: null };
  } catch (err) {
    return {
      ok: false,
      storage: null,
      error: { operation: 'getter', key: '*', message: String(err?.message || err) },
    };
  }
}

function nativeGet(key) {
  const access = tryNativeLocalStorage();
  if (!access.storage) {
    return { ok: false, value: null, error: access.error };
  }
  try {
    const val = access.storage.getItem(key);
    return { ok: true, value: val === undefined ? null : val, error: null };
  } catch (err) {
    return {
      ok: false,
      value: null,
      error: { operation: 'getItem', key, message: String(err?.message || err) },
    };
  }
}

function nativeSet(key, value) {
  const strVal = String(value);
  const access = tryNativeLocalStorage();
  if (!access.storage) {
    return { ok: false, error: access.error || { operation: 'setItem', key, message: 'localStorage unavailable' } };
  }
  try {
    access.storage.setItem(key, strVal);
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: { operation: 'setItem', key, message: String(err?.message || err) },
    };
  }
}

function nativeRemove(key) {
  const access = tryNativeLocalStorage();
  if (!access.storage) {
    return { ok: false, error: access.error || { operation: 'removeItem', key, message: 'localStorage unavailable' } };
  }
  try {
    access.storage.removeItem(key);
    return { ok: true, error: null };
  } catch (err) {
    return {
      ok: false,
      error: { operation: 'removeItem', key, message: String(err?.message || err) },
    };
  }
}

function isRecordExpired(record) {
  if (!record || typeof record !== 'object') return true;
  if (record.expires_at === undefined || record.expires_at === null) return false;
  const expMs = new Date(record.expires_at).getTime();
  return Number.isNaN(expMs) || expMs <= Date.now();
}

function parsePrimaryRecord(raw) {
  if (!raw) return { status: 'missing', record: null };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'corrupted', record: null };
  }
  if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
    return { status: 'corrupted', record: null };
  }
  if (isRecordExpired(parsed)) {
    return { status: 'expired', record: null };
  }
  return { status: 'valid', record: parsed };
}

/**
 * Reconcile native localStorage with the authoritative logical `sessionState`.
 * @returns {{ persisted: boolean, errors: Array<{ operation: string, key: string, message: string }> }}
 */
function reconcilePersistence() {
  const errors = [];

  if (sessionState.mode === 'active' && sessionState.record) {
    const serialized = JSON.stringify(sessionState.record);
    memoryMirror[STORAGE_KEY] = serialized;
    const setPrimary = nativeSet(STORAGE_KEY, serialized);
    if (!setPrimary.ok && setPrimary.error) errors.push(setPrimary.error);

    if (sessionState.legacyModeActive && isNonEmptyString(sessionState.record.data?.gclid)) {
      const g = sessionState.record.data.gclid;
      memoryMirror[LEGACY_GCLID_KEY] = g;
      const setLegacy = nativeSet(LEGACY_GCLID_KEY, g);
      if (!setLegacy.ok && setLegacy.error) errors.push(setLegacy.error);
    } else {
      delete memoryMirror[LEGACY_GCLID_KEY];
      const rmLegacy = nativeRemove(LEGACY_GCLID_KEY);
      if (!rmLegacy.ok && rmLegacy.error) errors.push(rmLegacy.error);
    }
  } else if (sessionState.mode === 'invalidated') {
    delete memoryMirror[STORAGE_KEY];
    const rmPrimary = nativeRemove(STORAGE_KEY);
    if (!rmPrimary.ok && rmPrimary.error) errors.push(rmPrimary.error);

    if (sessionState.clearLegacyPending) {
      delete memoryMirror[LEGACY_GCLID_KEY];
      const rmLegacy = nativeRemove(LEGACY_GCLID_KEY);
      if (!rmLegacy.ok && rmLegacy.error) errors.push(rmLegacy.error);
    }
  }

  const persisted = errors.length === 0;
  sessionState.dirtyPersist = !persisted;
  sessionState.lastErrors = errors;
  return { persisted, errors };
}

/**
 * Low-level resilient storage adapter (preserved for compatibility & diagnostics).
 * External mutations to STORAGE_KEY reset the session cache to 'uninitialized' so
 * external storage edits (e.g. test fixtures simulating expiry) are observed cleanly.
 */
const resilientStorage = {
  getItem(key) {
    if (key === STORAGE_KEY) {
      if (sessionState.mode === 'invalidated') return null;
      if (sessionState.mode === 'active' && sessionState.record && sessionState.dirtyPersist) {
        return JSON.stringify(sessionState.record);
      }
    }
    if (key === LEGACY_GCLID_KEY && sessionState.mode === 'invalidated' && sessionState.clearLegacyPending) {
      return null;
    }
    const res = nativeGet(key);
    if (res.ok && res.value !== null) return res.value;
    return Object.prototype.hasOwnProperty.call(memoryMirror, key) ? memoryMirror[key] : null;
  },
  setItem(key, value) {
    const strVal = String(value);
    memoryMirror[key] = strVal;
    nativeSet(key, strVal);
    if (key === STORAGE_KEY) {
      sessionState.mode = 'uninitialized';
      sessionState.record = null;
      sessionState.dirtyPersist = false;
    }
  },
  removeItem(key) {
    delete memoryMirror[key];
    nativeRemove(key);
    if (key === STORAGE_KEY) {
      sessionState.mode = 'uninitialized';
      sessionState.record = null;
      sessionState.dirtyPersist = false;
    }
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
 * Save attribution data. Updates the authoritative in-session state first, then
 * persists to localStorage (reconciling later if persistent storage fails).
 * @param {Record<string, *>} data - Raw attribution data
 * @param {{ ttlDays?: number, force?: boolean, legacyMode?: boolean }} [opts]
 * @returns {{ saved: boolean, payload: object | null, persisted: boolean, persistenceErrors: Array<object> }}
 */
export function saveAttribution(data, opts = {}) {
  const ttlDays = opts.ttlDays ?? DEFAULT_TTL_DAYS;
  const force = opts.force === true;
  const cleaned = sanitizeForStorage(data, PAYLOAD_KEYS);
  if (!force && !hasMeaningfulAttribution(cleaned)) {
    if (isDebug()) console.debug('[web-attribution-kit] saveAttribution: no meaningful data, skip');
    return { saved: false, payload: null, persisted: true, persistenceErrors: [] };
  }
  const capturedAt = new Date().toISOString();
  const expiresAt = addDays(ttlDays);
  const payload = {
    data: cleaned,
    captured_at: capturedAt,
    expires_at: expiresAt,
    version: STORAGE_VERSION,
  };

  sessionState.mode = 'active';
  sessionState.record = payload;
  sessionState.legacyModeActive = opts.legacyMode === true;
  sessionState.clearLegacyPending = true;

  const { persisted, errors } = reconcilePersistence();
  if (isDebug() && cleaned.gclid) {
    console.debug(
      '[web-attribution-kit] GCLID stored',
      opts.legacyMode ? '(+ legacy key gclid)' : '',
      persisted ? '' : '(in-memory fallback; persistent write failed)'
    );
  }
  emit(EVENT_NAMES.CAPTURE_SUCCESS, payload);
  return { saved: true, payload, persisted, persistenceErrors: errors };
}

/**
 * Read stored attribution from the authoritative logical state.
 * Returns null if missing, corrupted, expired, or invalidated.
 * Never resurrects stale localStorage over a newer accepted logical state.
 * @returns {object | null} { data, captured_at, expires_at, version } or null
 */
export function getStored() {
  if (sessionState.mode === 'invalidated') {
    if (sessionState.dirtyPersist) {
      reconcilePersistence();
    }
    return null;
  }

  if (sessionState.mode === 'active' && sessionState.record) {
    if (isRecordExpired(sessionState.record)) {
      clearAttribution({ clearLegacy: true });
      return null;
    }

    if (sessionState.dirtyPersist) {
      reconcilePersistence();
    } else {
      // If native storage is healthy and an external caller mutated expires_at to expired, respect it.
      const nativeCheck = nativeGet(STORAGE_KEY);
      if (nativeCheck.ok && nativeCheck.value !== null) {
        const parsedCheck = parsePrimaryRecord(nativeCheck.value);
        if (parsedCheck.status === 'expired' || parsedCheck.status === 'corrupted') {
          clearAttribution({ clearLegacy: true });
          return null;
        }
      }
    }

    emit(EVENT_NAMES.LOADED_FROM_STORAGE, sessionState.record);
    return sessionState.record;
  }

  // mode === 'uninitialized': hydrate from native localStorage or memoryMirror
  const nativeRes = nativeGet(STORAGE_KEY);
  let raw = null;
  if (nativeRes.ok) {
    raw = nativeRes.value;
    if (raw === null && Object.prototype.hasOwnProperty.call(memoryMirror, STORAGE_KEY)) {
      raw = memoryMirror[STORAGE_KEY];
    }
  } else {
    raw = Object.prototype.hasOwnProperty.call(memoryMirror, STORAGE_KEY)
      ? memoryMirror[STORAGE_KEY]
      : null;
  }

  const parsed = parsePrimaryRecord(raw);
  if (parsed.status === 'missing') {
    return null;
  }
  if (parsed.status === 'expired' || parsed.status === 'corrupted') {
    clearAttribution({ clearLegacy: true });
    return null;
  }

  sessionState.mode = 'active';
  sessionState.record = parsed.record;
  sessionState.dirtyPersist = false;
  emit(EVENT_NAMES.LOADED_FROM_STORAGE, parsed.record);
  return parsed.record;
}

/**
 * Explicitly revoke and clear stored attribution.
 * Immediately invalidates the authoritative in-session logical state (so no stale value
 * can resurface during this session even if persistent removal fails), attempts to purge
 * both STORAGE_KEY and LEGACY_GCLID_KEY from localStorage, and reports any persistence error.
 * @param {{ legacyMode?: boolean, clearLegacy?: boolean }} [opts]
 * @returns {{ cleared: true, persisted: boolean, persistenceErrors: Array<{ operation: string, key: string, message: string }> }}
 */
export function clearAttribution(opts = {}) {
  const shouldClearLegacy = opts.clearLegacy !== false || opts.legacyMode === true;
  sessionState.mode = 'invalidated';
  sessionState.record = null;
  sessionState.legacyModeActive = false;
  sessionState.clearLegacyPending = shouldClearLegacy;

  const { persisted, errors } = reconcilePersistence();
  if (!persisted && isDebug()) {
    console.warn('[web-attribution-kit] clearAttribution: persistent cleanup incomplete', errors);
  }
  return { cleared: true, persisted, persistenceErrors: errors };
}

/**
 * Read gclid under the strict legacy key policy.
 * - If the session is invalidated (expired/corrupted/revoked): returns null (never revives).
 * - If a valid primary record is active: returns its gclid (authoritative).
 * - If no primary record exists (orphan legacy key without TTL): returns null by default,
 *   unless caller explicitly opts in via `{ allowOrphan: true }` AND storage is readable.
 * @param {{ allowOrphan?: boolean }} [opts]
 * @returns {string | null}
 */
export function getLegacyGclid(opts = {}) {
  const stored = getStored();
  if (sessionState.mode === 'invalidated') {
    return null;
  }
  if (stored) {
    const primaryGclid = stored.data?.gclid;
    return isNonEmptyString(primaryGclid) ? primaryGclid.trim() : null;
  }

  // No primary record: orphan legacy key has no TTL; require explicit opt-in
  if (opts.allowOrphan !== true) {
    return null;
  }

  // Verify storage is readable (if uncertain, refuse to treat orphan as valid)
  const primaryCheck = nativeGet(STORAGE_KEY);
  const legacyRes = nativeGet(LEGACY_GCLID_KEY);
  if (primaryCheck.error || legacyRes.error) {
    return null;
  }
  const rawLegacy =
    legacyRes.ok && legacyRes.value !== null
      ? legacyRes.value
      : Object.prototype.hasOwnProperty.call(memoryMirror, LEGACY_GCLID_KEY)
        ? memoryMirror[LEGACY_GCLID_KEY]
        : null;
  return isNonEmptyString(rawLegacy) ? rawLegacy.trim() : null;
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
  return isRecordExpired(stored);
}

/**
 * Inspect logical persistence status (useful for integrators handling storage failures).
 * @returns {{ mode: string, dirtyPersist: boolean, lastErrors: Array<object> }}
 */
export function getStorageHealth() {
  return {
    mode: sessionState.mode,
    dirtyPersist: sessionState.dirtyPersist,
    lastErrors: [...sessionState.lastErrors],
  };
}

export { getStorage, isDebug };
