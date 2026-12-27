/**
 * Capture: read URL (and optional referrer/path), extract params, validate.
 * Does not persist; returns normalized data for storage.
 */

import { parseAndValidateFromParams, hasMeaningfulAttribution } from './validators.js';

/**
 * Capture attribution from current window location.
 * Safe to call in browser; in Node, returns empty data.
 * @param {{ search?: string, pathname?: string, referrer?: string }} [locationLike]
 * @returns {{ data: Record<string, string|null>, hasMeaningful: boolean }}
 */
export function captureFromUrl(locationLike) {
  const loc = typeof window !== 'undefined' && window.location
    ? {
        search: window.location.search,
        pathname: window.location.pathname,
        referrer: document.referrer || '',
      }
    : locationLike || { search: '', pathname: '', referrer: '' };

  const search = loc.search || '';
  const pathname = loc.pathname || '/';
  const referrer = loc.referrer || '';

  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const data = parseAndValidateFromParams(params, {
    landing_path: pathname,
    referrer: referrer || null,
  });

  const hasMeaningful = hasMeaningfulAttribution(data);
  return { data, hasMeaningful };
}
