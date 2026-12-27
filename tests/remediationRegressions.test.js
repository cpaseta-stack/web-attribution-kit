/**
 * Regression tests for OSS01-CERT01-REM01 and OSS01-HYP-CERT01-REM02 (QA01 diagnostics):
 * - H003-1: Expired primary record + selective removeItem failure on 'gclid' -> 0 fetch, never revives.
 * - H003-2: Revocation when removeItem fails -> logical invalidation holds during session, reports persistence failure, 0 fetch even after recovery.
 * - H003-3: Integral fallback consistency across independent & combined failures of getter, getItem, setItem, removeItem, and post-failure recovery.
 * - H003-4: Explicit form binding contract (attachHiddenFieldsToForm before submit + clearHiddenFieldsFromForm on revocation/expiry).
 * - Orphan legacy key without TTL is NOT valid by default (explicit opt-in only) and never revives after invalidation.
 * - Simulated reload boundary: documents & tests cross-reload behavior when persistent cleanup succeeded vs failed.
 * - Standalone FBCLID and MSCLKID capture and persistence.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  captureFromUrl,
  saveAttribution,
  getAttribution,
  clearAttribution,
  isAttributionPresent,
  isAttributionExpired,
  getLegacyGclid,
  getStorageHealth,
  buildPayload,
  buildLegacyPayload,
  sendLegacyPayload,
  attachHiddenFieldsToForm,
  clearHiddenFieldsFromForm,
  STORAGE_KEY,
  LEGACY_GCLID_KEY,
} from '../src/index.js';
import { getStored, getStorage } from '../src/storage.js';

const TEST_URL = 'https://example.test/collect';

function createControllableLocalStorage() {
  const map = new Map();
  let failMode = '';
  const native = {
    getItem(k) {
      if (failMode === 'get' || failMode === 'all') throw new Error('synthetic getItem failure');
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (failMode === 'set' || failMode === 'all' || (failMode === 'set-legacy' && k === LEGACY_GCLID_KEY)) {
        throw new Error('synthetic setItem failure');
      }
      map.set(k, String(v));
    },
    removeItem(k) {
      if (
        failMode === 'remove' ||
        failMode === 'all' ||
        (failMode === 'remove-legacy' && k === LEGACY_GCLID_KEY) ||
        (failMode === 'remove-primary' && k === STORAGE_KEY)
      ) {
        throw new Error('synthetic removeItem failure');
      }
      map.delete(k);
    },
  };
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (failMode === 'getter') throw new Error('synthetic getter failure');
      return native;
    },
  });
  return {
    map,
    setFail(mode) {
      failMode = mode;
    },
    restore() {
      failMode = '';
      if (origDesc) Object.defineProperty(globalThis, 'localStorage', origDesc);
      else delete globalThis.localStorage;
    },
  };
}

describe('REM02 / QA01 diagnostics: H003-1 & H003-2 expiration and revocation under partial storage failures', () => {
  it('H003-1: expired_legacy_remove_failure — selective removeItem failure on gclid never revives or calls fetch', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      clearAttribution();
      env.map.clear();

      saveAttribution({ gclid: 'SYNTH_EXPIRED' }, { ttlDays: -1, legacyMode: true });
      env.setFail('remove-legacy');

      const res = await sendLegacyPayload(TEST_URL, { source: 'qa01' });
      assert.strictEqual(res.sent, false);
      assert.strictEqual(res.reason, 'no_gclid');
      assert.strictEqual(fetchCalls, 0);
      assert.strictEqual(getLegacyGclid({ allowOrphan: true }), null);
      assert.strictEqual(buildLegacyPayload({ allowLegacyFallback: true }).gclid, null);

      // Even after storage recovers, expired record stays invalidated and reconciles legacy deletion
      env.setFail('');
      const resAfter = await sendLegacyPayload(TEST_URL, { source: 'qa01', allowLegacyFallback: true });
      assert.strictEqual(resAfter.sent, false);
      assert.strictEqual(fetchCalls, 0);
      assert.strictEqual(env.map.has(LEGACY_GCLID_KEY), false);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });

  it('H003-1: expired_remove_failure & expired_after_recovery — both removals failing still yields 0 fetch', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      clearAttribution();
      env.map.clear();

      saveAttribution({ gclid: 'SYNTH_EXPIRED' }, { ttlDays: -1, legacyMode: true });
      env.setFail('remove');
      const r1 = await sendLegacyPayload(TEST_URL);
      assert.strictEqual(r1.sent, false);
      assert.strictEqual(fetchCalls, 0);

      env.setFail('');
      const r2 = await sendLegacyPayload(TEST_URL);
      assert.strictEqual(r2.sent, false);
      assert.strictEqual(fetchCalls, 0);
      assert.strictEqual(env.map.has(STORAGE_KEY), false);
      assert.strictEqual(env.map.has(LEGACY_GCLID_KEY), false);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });

  it('H003-2: revocation_remove_failure — reports persistence error, stays revoked during session & after recovery, 0 fetch', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      clearAttribution();
      env.map.clear();

      saveAttribution({ gclid: 'SYNTH_OLD' }, { legacyMode: true });
      env.setFail('remove');

      const clearRes = clearAttribution();
      assert.strictEqual(clearRes.cleared, true);
      assert.strictEqual(clearRes.persisted, false);
      assert.ok(clearRes.persistenceErrors.length >= 1);
      assert.strictEqual(getStorageHealth().dirtyPersist, true);

      // While failing AND after recovery: never resurrects SYNTH_OLD, 0 fetch
      assert.strictEqual(buildLegacyPayload({ allowLegacyFallback: true }).gclid, null);
      env.setFail('');
      const sendRes = await sendLegacyPayload(TEST_URL, { allowLegacyFallback: true });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(fetchCalls, 0);
      assert.strictEqual(getStorageHealth().dirtyPersist, false);
      assert.strictEqual(env.map.has(STORAGE_KEY), false);
      assert.strictEqual(env.map.has(LEGACY_GCLID_KEY), false);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });

  it('orphan legacy key without TTL is rejected by default and requires explicit opt-in', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      // Simulate fresh uninitialized session (fresh storage.js instance) with an orphan legacy gclid key
      const freshStorage = await import(`../src/storage.js?orphan=${Date.now()}`);
      env.map.clear();
      env.map.set(LEGACY_GCLID_KEY, 'ORPHAN_NO_TTL');

      // Default: NOT trusted, 0 fetch
      assert.strictEqual(freshStorage.getLegacyGclid(), null);
      assert.strictEqual(freshStorage.getStored(), null);

      // Explicit opt-in: readable when session is uninitialized & storage readable
      assert.strictEqual(freshStorage.getLegacyGclid({ allowOrphan: true }), 'ORPHAN_NO_TTL');

      // After explicit revocation, even opt-in refuses it
      freshStorage.clearAttribution();
      assert.strictEqual(freshStorage.getLegacyGclid({ allowOrphan: true }), null);
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });

  it('corrupted JSON in primary storage purges both keys safely and does not fetch', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      clearAttribution();
      env.map.clear();

      // Seed corrupted primary record alongside a stale legacy gclid key
      getStorage().setItem(STORAGE_KEY, '{corrupted-json');
      getStorage().setItem(LEGACY_GCLID_KEY, 'STALE_GCLID');

      assert.strictEqual(getStored(), null);
      assert.strictEqual(getLegacyGclid({ allowOrphan: true }), null);
      assert.strictEqual(env.map.has(STORAGE_KEY), false);
      assert.strictEqual(env.map.has(LEGACY_GCLID_KEY), false);

      const sendRes = await sendLegacyPayload(TEST_URL, {
        source: 'corrupt',
        allowLegacyFallback: true,
      });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(sendRes.reason, 'no_gclid');
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });

  it('replacing attribution with non-gclid params removes stale legacy gclid', async () => {
    const env = createControllableLocalStorage();
    let fetchCalls = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      fetchCalls++;
      return { ok: true };
    };
    try {
      clearAttribution();
      env.map.clear();

      saveAttribution({ gclid: 'OLD_GCLID' }, { legacyMode: true });
      assert.strictEqual(getLegacyGclid(), 'OLD_GCLID');
      assert.strictEqual(env.map.get(LEGACY_GCLID_KEY), 'OLD_GCLID');

      const replaced = saveAttribution(
        { utm_source: 'newsletter', utm_medium: 'email' },
        { legacyMode: true }
      );
      assert.strictEqual(replaced.saved, true);
      assert.strictEqual(replaced.persisted, true);
      assert.strictEqual(getAttribution().utm_source, 'newsletter');
      assert.strictEqual(getAttribution().gclid, null);
      assert.strictEqual(getLegacyGclid({ allowOrphan: true }), null);
      assert.strictEqual(env.map.has(LEGACY_GCLID_KEY), false);

      const legacyPayload = buildLegacyPayload({ source: 'email', allowLegacyFallback: true });
      assert.strictEqual(legacyPayload.gclid, null);

      const sendRes = await sendLegacyPayload(TEST_URL, {
        source: 'email',
        allowLegacyFallback: true,
      });
      assert.strictEqual(sendRes.sent, false);
      assert.strictEqual(sendRes.reason, 'no_gclid');
      assert.strictEqual(fetchCalls, 0);
    } finally {
      globalThis.fetch = origFetch;
      env.restore();
    }
  });
});

describe('REM02 / QA01 diagnostics: H003-3 integral fallback consistency and recovery', () => {
  it('set_failure_while_old_persists & set_recovery — newer logical state always wins and reconciles on recovery', () => {
    const env = createControllableLocalStorage();
    try {
      clearAttribution();
      env.map.clear();

      saveAttribution({ gclid: 'SYNTH_OLD' }, { legacyMode: true });
      env.setFail('set');
      const saveNew = saveAttribution({ gclid: 'SYNTH_NEW' }, { legacyMode: true });
      assert.strictEqual(saveNew.saved, true);
      assert.strictEqual(saveNew.persisted, false);
      assert.ok(saveNew.persistenceErrors.length >= 1);

      // During setItem failure: must read SYNTH_NEW, never stale SYNTH_OLD
      assert.strictEqual(buildLegacyPayload().gclid, 'SYNTH_NEW');
      assert.strictEqual(getAttribution().gclid, 'SYNTH_NEW');

      // After recovery: reconciles SYNTH_NEW to native storage and still reads SYNTH_NEW
      env.setFail('');
      assert.strictEqual(buildLegacyPayload().gclid, 'SYNTH_NEW');
      assert.strictEqual(JSON.parse(env.map.get(STORAGE_KEY)).data.gclid, 'SYNTH_NEW');
      assert.strictEqual(env.map.get(LEGACY_GCLID_KEY), 'SYNTH_NEW');
      assert.strictEqual(getStorageHealth().dirtyPersist, false);
    } finally {
      env.restore();
    }
  });

  it('getter_failure, get_failure, and combined failures preserve authoritative logical state', () => {
    const env = createControllableLocalStorage();
    try {
      clearAttribution();
      env.map.clear();

      // getter failure
      env.setFail('getter');
      const s1 = saveAttribution({ fbclid: 'SYNTH_FB' });
      assert.strictEqual(s1.saved, true);
      assert.strictEqual(s1.persisted, false);
      assert.strictEqual(buildPayload().fbclid, 'SYNTH_FB');

      // getItem failure while setItem works
      env.setFail('');
      clearAttribution();
      env.map.clear();
      env.setFail('get');
      const s2 = saveAttribution({ msclkid: 'SYNTH_MS' });
      assert.strictEqual(s2.saved, true);
      assert.strictEqual(buildPayload().msclkid, 'SYNTH_MS');

      // combined all-methods failure
      env.setFail('all');
      const s3 = saveAttribution({ gclid: 'SYNTH_ALL_FAIL' }, { legacyMode: true });
      assert.strictEqual(s3.saved, true);
      assert.strictEqual(s3.persisted, false);
      assert.strictEqual(getAttribution().gclid, 'SYNTH_ALL_FAIL');
      const c3 = clearAttribution();
      assert.strictEqual(c3.cleared, true);
      assert.strictEqual(c3.persisted, false);
      assert.strictEqual(getAttribution(), null);
    } finally {
      env.restore();
    }
  });

  it('simulated reload boundary: persisted revocation survives reload; unpersisted revocation cannot guarantee cross-reload', async () => {
    const env = createControllableLocalStorage();
    try {
      // Case A: normal persisted revocation survives simulated page reload (fresh storage.js module)
      const s1 = await import(`../src/storage.js?reloadA1=${Date.now()}`);
      env.map.clear();
      s1.saveAttribution({ gclid: 'RELOAD_OK' }, { legacyMode: true });
      const clrOk = s1.clearAttribution();
      assert.strictEqual(clrOk.persisted, true);

      const s2 = await import(`../src/storage.js?reloadA2=${Date.now()}`);
      assert.strictEqual(s2.getStored(), null);
      assert.strictEqual(s2.getLegacyGclid({ allowOrphan: true }), null);

      // Case B: if removeItem fails and browser reloads before recovery, integrator was explicitly warned (persisted: false)
      const s3 = await import(`../src/storage.js?reloadB1=${Date.now()}`);
      env.map.clear();
      s3.saveAttribution({ gclid: 'RELOAD_WARN' }, { legacyMode: true });
      env.setFail('remove');
      const clrFail = s3.clearAttribution();
      assert.strictEqual(clrFail.persisted, false);
      assert.ok(clrFail.persistenceErrors.length >= 1);
      // Within same session it stays revoked
      assert.strictEqual(s3.getStored(), null);
      env.setFail('');
      // Simulated fresh reload before reconciliation sees residual native record (documented cross-reload boundary)
      const s4 = await import(`../src/storage.js?reloadB2=${Date.now()}`);
      assert.strictEqual(s4.getStored().data.gclid, 'RELOAD_WARN');
    } finally {
      env.restore();
    }
  });
});

describe('REM02 / QA01 diagnostics: H003-4 explicit form binding and clearing contract', () => {
  beforeEach(() => clearAttribution());

  it('re-binding before submit replaces stale fields and clearHiddenFieldsFromForm clears DOM after revocation', () => {
    const fields = new Map();
    const origDoc = globalThis.document;
    globalThis.document = {
      createElement() {
        return { type: '', name: '', value: '' };
      },
    };
    const form = {
      querySelector(sel) {
        const m = sel.match(/name="([^"]+)"/);
        return fields.get(m?.[1]) ?? null;
      },
      appendChild(input) {
        fields.set(input.name, input);
      },
    };
    try {
      saveAttribution({ gclid: 'SYNTH_FORM_OLD' }, { legacyMode: true });
      const first = attachHiddenFieldsToForm(form);
      assert.strictEqual(first.attached, 10);
      assert.strictEqual(fields.get('gclid').value, 'SYNTH_FORM_OLD');

      // Replace with FBCLID and re-bind before submit
      saveAttribution({ fbclid: 'SYNTH_FORM_NEW' });
      const rebind = attachHiddenFieldsToForm(form);
      assert.strictEqual(rebind.updated, 10);
      assert.strictEqual(fields.get('gclid').value, '');
      assert.strictEqual(fields.get('fbclid').value, 'SYNTH_FORM_NEW');

      // Explicit revocation + explicit DOM clear
      clearAttribution();
      const cleared = clearHiddenFieldsFromForm(form);
      assert.strictEqual(cleared.cleared, 10);
      assert.strictEqual(fields.get('fbclid').value, '');
      assert.strictEqual(fields.get('attribution_captured_at').value, '');
    } finally {
      if (origDoc === undefined) delete globalThis.document;
      else globalThis.document = origDoc;
    }
  });
});

describe('FBCLID and MSCLKID standalone capture and persistence', () => {
  beforeEach(() => clearAttribution());

  it('captures and persists standalone fbclid and msclkid', () => {
    const c1 = captureFromUrl({ search: '?fbclid=FB_777', pathname: '/p', referrer: '' });
    assert.strictEqual(c1.hasMeaningful, true);
    assert.strictEqual(saveAttribution(c1.data).saved, true);
    assert.strictEqual(isAttributionPresent(), true);
    assert.strictEqual(getAttribution().fbclid, 'FB_777');

    const c2 = captureFromUrl({ search: '?msclkid=MS_888', pathname: '/p', referrer: '' });
    assert.strictEqual(c2.hasMeaningful, true);
    assert.strictEqual(saveAttribution(c2.data).saved, true);
    assert.strictEqual(getAttribution().msclkid, 'MS_888');
    assert.strictEqual(getAttribution().fbclid, null);
  });
});
