/**
 * Constants for web-attribution-kit.
 * All configurable keys and defaults in one place.
 */

export const STORAGE_KEY = 'web_attribution_data';
/** Legacy key: original scripts stored only gclid under 'gclid'. Optional dual-write via legacyMode. */
export const LEGACY_GCLID_KEY = 'gclid';
export const STORAGE_VERSION = '1.0';
export const DEFAULT_TTL_DAYS = 30;
export const DEBUG_FLAG = 'web_attribution_debug';

/** Standard attribution lifecycle event types */
export const EVENT_TYPES = {
  CAPTURE_SUCCESS: 'capture_success',
  FORM_SUBMIT: 'form_submit',
  WHATSAPP_CLICK: 'whatsapp_click',
  PAYLOAD_BUILT: 'payload_built',
};

export const URL_PARAMS = {
  gclid: 'gclid',
  utm_source: 'utm_source',
  utm_medium: 'utm_medium',
  utm_campaign: 'utm_campaign',
  utm_term: 'utm_term',
  utm_content: 'utm_content',
  fbclid: 'fbclid',
  msclkid: 'msclkid',
};

export const PAYLOAD_KEYS = [
  'gclid',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'msclkid',
  'landing_path',
  'referrer',
  'captured_at',
  'storage_version',
];

export const EVENT_NAMES = {
  CAPTURE_SUCCESS: 'attribution:capture_success',
  CAPTURE_SKIPPED: 'attribution:capture_skipped',
  LOADED_FROM_STORAGE: 'attribution:loaded_from_storage',
  ATTACHED_TO_FORM: 'attribution:attached_to_form',
  WHATSAPP_CLICK_BOUND: 'attribution:whatsapp_click_bound',
};
