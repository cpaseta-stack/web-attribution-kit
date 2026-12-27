import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert';
import { attachHiddenFieldsToForm } from '../src/formBinder.js';
import { saveAttribution, clearAttribution, getStorage } from '../src/storage.js';

const STORAGE_KEY = 'web_attribution_data';
function clearBefore() {
  try { getStorage().removeItem(STORAGE_KEY); } catch (_) {}
}

describe('formBinder', () => {
  beforeEach(clearBefore);

  it('creates hidden inputs with correct names', () => {
    if (typeof document === 'undefined') {
      console.log('formBinder DOM tests skipped (no document)');
      return;
    }
    const form = document.createElement('form');
    saveAttribution({ gclid: 'F1', utm_campaign: 'c1' });
    const { attached, payload } = attachHiddenFieldsToForm(form);
    assert.ok(attached >= 1);
    const gclidInput = form.querySelector('input[name="gclid"]');
    assert.ok(gclidInput);
    assert.strictEqual(gclidInput.value, 'F1');
    assert.strictEqual(gclidInput.type, 'hidden');
  });

  it('uses prefix when provided', () => {
    if (typeof document === 'undefined') return;
    const form = document.createElement('form');
    saveAttribution({ utm_source: 's1' });
    attachHiddenFieldsToForm(form, { fieldPrefix: 'attribution_' });
    const input = form.querySelector('input[name="attribution_utm_source"]');
    assert.ok(input);
    assert.strictEqual(input.value, 's1');
  });

  it('returns attached 0 when form is invalid', () => {
    const { attached } = attachHiddenFieldsToForm(null);
    assert.strictEqual(attached, 0);
  });
});
