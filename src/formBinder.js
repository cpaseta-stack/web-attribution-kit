/**
 * Form binder: explicit binding, update, and clearing of hidden attribution inputs.
 *
 * Integration contract (no global DOM observers):
 * - Call `attachHiddenFieldsToForm(form)` before form submission to synchronize all 10
 *   hidden fields with the current authoritative attribution (emptying any fields no longer valid).
 * - Call `clearHiddenFieldsFromForm(form)` (or re-call `attachHiddenFieldsToForm(form)`)
 *   immediately after `clearAttribution()` or TTL expiration to purge values from the DOM.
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
 * Inject or update hidden fields in `formElement` with current attribution.
 * Idempotent per field name: existing hidden fields are overwritten (or emptied if
 * attribution was replaced, expired, or revoked).
 * @param {HTMLFormElement} formElement
 * @param {{ fieldPrefix?: string }} [opts] - Optional prefix for input names (e.g. "attribution_")
 * @returns {{ attached: number, updated: number, payload: object }}
 */
export function attachHiddenFieldsToForm(formElement, opts = {}) {
  const prefix = opts.fieldPrefix ?? '';
  const payload = buildPayload();
  let attached = 0;
  let updated = 0;

  if (!formElement || typeof formElement.querySelector !== 'function') {
    return { attached: 0, updated: 0, payload };
  }

  const hasAnyAttribution = Boolean(
    payload.gclid ||
      payload.utm_source ||
      payload.utm_medium ||
      payload.utm_campaign ||
      payload.utm_term ||
      payload.utm_content ||
      payload.fbclid ||
      payload.msclkid
  );

  for (const key of HIDDEN_FIELD_NAMES) {
    let value = '';
    if (hasAnyAttribution) {
      if (key === 'attribution_captured_at') value = payload.captured_at ?? '';
      else if (key === 'attribution_storage_version') value = payload.storage_version ?? '';
      else value = payload[key] ?? '';
    }

    const name = prefix + key;
    let input = formElement.querySelector(`input[name="${name}"]`);
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      formElement.appendChild(input);
      attached++;
    } else {
      updated++;
    }
    input.value = value;
  }

  emit(EVENT_NAMES.ATTACHED_TO_FORM, { form: formElement, payload, attached, updated });
  return { attached, updated, payload };
}

/**
 * Explicitly clear all hidden attribution inputs inside `formElement` (e.g. on consent revocation).
 * @param {HTMLFormElement} formElement
 * @param {{ fieldPrefix?: string }} [opts]
 * @returns {{ cleared: number }}
 */
export function clearHiddenFieldsFromForm(formElement, opts = {}) {
  const prefix = opts.fieldPrefix ?? '';
  let cleared = 0;

  if (!formElement || typeof formElement.querySelector !== 'function') {
    return { cleared: 0 };
  }

  for (const key of HIDDEN_FIELD_NAMES) {
    const name = prefix + key;
    const input = formElement.querySelector(`input[name="${name}"]`);
    if (input) {
      input.value = '';
      cleared++;
    }
  }

  return { cleared };
}
