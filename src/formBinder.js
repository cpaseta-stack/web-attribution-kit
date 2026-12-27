/**
 * Form binder: attach hidden inputs to a form with current attribution.
 */

import { EVENT_NAMES } from './constants.js';
import { buildPayload } from './payload.js';

const HIDDEN_FIELD_NAMES = [
  'gclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'msclkid',
  'attribution_captured_at',
  'attribution_storage_version',
];

function emit(name, detail) {
  if (typeof window !== 'undefined' && window.dispatchEvent) {
    try {
      window.dispatchEvent(new CustomEvent(name, { detail }));
    } catch (_) {}
  }
}

/**
 * Inject hidden fields into form with current attribution. Idempotent per field name.
 * @param {HTMLFormElement} formElement
 * @param {{ fieldPrefix?: string }} [opts] - Optional prefix for input names (e.g. "attribution_")
 * @returns {{ attached: number, payload: object }}
 */
export function attachHiddenFieldsToForm(formElement, opts = {}) {
  const prefix = opts.fieldPrefix ?? '';
  const payload = buildPayload();
  let attached = 0;

  if (!formElement || typeof formElement.querySelector !== 'function') {
    return { attached: 0, payload };
  }

  for (const key of HIDDEN_FIELD_NAMES) {
    let value = '';
    if (key === 'attribution_captured_at') value = payload.captured_at ?? '';
    else if (key === 'attribution_storage_version') value = payload.storage_version ?? '';
    else value = payload[key] ?? '';

    const name = prefix + key;
    let input = formElement.querySelector(`input[name="${name}"]`);
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      formElement.appendChild(input);
      attached++;
    }
    input.value = value;
  }

  emit(EVENT_NAMES.ATTACHED_TO_FORM, { form: formElement, payload, attached });
  return { attached, payload };
}
