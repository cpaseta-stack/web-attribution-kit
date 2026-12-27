/**
 * Helpers opcionales de envío HTTP. No hardcodean URLs; el consumidor pasa la URL.
 * Solo usan fetch si está disponible. No se auto-ejecutan al capturar.
 */

import { buildLegacyPayload } from './payload.js';

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Envía un payload por POST (o method en opts) a la URL indicada.
 * Requiere fetch disponible y URL válida.
 * @param {string} url - URL del endpoint (obligatoria; no hardcodeada en el kit).
 * @param {object} payload - Objeto a enviar (se serializa con JSON.stringify).
 * @param {{ method?: string, headers?: object, mode?: string }} [opts] - method default 'POST', headers default { 'Content-Type': 'application/json' }.
 * @returns {Promise<Response>} Promesa del fetch. Rechaza si no hay URL válida, no hay fetch, o falla la red.
 */
export function sendToEndpoint(url, payload, opts = {}) {
  if (!isNonEmptyString(url)) {
    return Promise.reject(new Error('[kit-gclid] sendToEndpoint: url is required and must be a non-empty string'));
  }
  if (typeof fetch === 'undefined') {
    return Promise.reject(new Error('[kit-gclid] sendToEndpoint: fetch is not available in this environment'));
  }
  const method = opts.method || 'POST';
  const headers = opts.headers ?? { 'Content-Type': 'application/json' };
  const body = typeof payload === 'object' && payload !== null ? JSON.stringify(payload) : JSON.stringify({});
  const init = { method, headers, body, ...(opts.mode != null && { mode: opts.mode }) };
  return fetch(url, init);
}

/**
 * Construye el payload legado con buildLegacyPayload(opts) y lo envía a la URL si hay gclid.
 * Opción A: si no hay gclid, no hace fetch y resuelve con { sent: false, reason: 'no_gclid', payload }.
 * @param {string} url - URL del endpoint (obligatoria).
 * @param {{ source?: string, method?: string, headers?: object, mode?: string }} [opts] - source se pasa a buildLegacyPayload; resto a sendToEndpoint.
 * @returns {Promise<{ sent: true, response: Response } | { sent: false, reason: 'no_gclid', payload: object }>}
 */
export function sendLegacyPayload(url, opts = {}) {
  const { source, allowLegacyFallback, ...fetchOpts } = opts;
  const payload = buildLegacyPayload({ source, allowLegacyFallback });
  const hasGclid = payload.gclid != null && String(payload.gclid).trim() !== '';
  if (!hasGclid) {
    return Promise.resolve({ sent: false, reason: 'no_gclid', payload });
  }
  return sendToEndpoint(url, payload, fetchOpts).then((response) => ({ sent: true, response }));
}
