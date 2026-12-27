/**
 * DOM safety tests: URL parameters must never introduce executable HTML/scripts into the DOM.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { captureFromUrl } from '../src/capture.js';
import { saveAttribution, getStorage } from '../src/storage.js';
import { attachHiddenFieldsToForm } from '../src/formBinder.js';
import { STORAGE_KEY } from '../src/constants.js';

function createMockForm() {
  const inputs = [];
  let innerHtmlWrites = 0;
  return {
    inputs,
    get innerHtmlWrites() {
      return innerHtmlWrites;
    },
    set innerHTML(_) {
      innerHtmlWrites++;
      throw new Error('innerHTML must never be written');
    },
    querySelector(sel) {
      const m = sel.match(/input\[name="([^"]+)"\]/);
      if (!m) return null;
      return inputs.find((i) => i.name === m[1]) || null;
    },
    appendChild(el) {
      inputs.push(el);
      return el;
    },
  };
}

function setupMockDocument() {
  globalThis.document = {
    createElement(tag) {
      assert.strictEqual(tag, 'input', 'Only <input> elements may be created');
      return { tagName: 'INPUT', type: '', name: '', value: '' };
    },
  };
}

describe('DOM security and untrusted URL input handling', () => {
  beforeEach(() => {
    try {
      getStorage().removeItem(STORAGE_KEY);
    } catch (_) {}
  });

  it('keeps script/HTML payloads in URL parameters strictly as inert hidden input values', () => {
    const xssGclid = '<script>window.__xss=1</script>';
    const xssUtm = '"><img src=x onerror=alert(1)>';
    const search = `?gclid=${encodeURIComponent(xssGclid)}&utm_source=${encodeURIComponent(xssUtm)}`;

    const { data, hasMeaningful } = captureFromUrl({
      search,
      pathname: '/landing',
      referrer: 'https://example.test/',
    });
    assert.strictEqual(hasMeaningful, true);
    saveAttribution(data, { force: true });

    setupMockDocument();
    const form = createMockForm();
    const { attached } = attachHiddenFieldsToForm(form);

    assert.strictEqual(attached, 10);
    assert.strictEqual(form.innerHtmlWrites, 0);
    assert.ok(form.inputs.every((el) => el.tagName === 'INPUT' && el.type === 'hidden'));

    const gclidInput = form.inputs.find((i) => i.name === 'gclid');
    const utmInput = form.inputs.find((i) => i.name === 'utm_source');
    assert.strictEqual(gclidInput.value, xssGclid);
    assert.strictEqual(utmInput.value, xssUtm);
  });
});
