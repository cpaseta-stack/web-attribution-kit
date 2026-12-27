# CONTRACT — web-attribution-kit

## API pública

### captureFromUrl([locationLike])

- **Entrada:** Opcional objeto `{ search, pathname, referrer }` (si no hay `window`, p. ej. en Node).
- **Salida:** `{ data: Record<string, string|null>, hasMeaningful: boolean }`.
- **Nota:** En navegador usa `window.location` y `document.referrer` si no se pasa argumento.

### getAttribution()

- **Salida:** Objeto de atribución estándar o `null` si no hay datos guardados o están expirados.
- **Forma:** Ver "Forma estándar del payload" más abajo.

### saveAttribution(data [, opts])

- **Entrada:** `data` — objeto con claves `gclid`, `utm_*`, `fbclid`, `msclkid`, etc. `opts`: `{ ttlDays?: number, force?: boolean, legacyMode?: boolean }`. Si `legacyMode: true` y existe `gclid`, además escribe `data.gclid` en la clave `'gclid'`; en caso contrario elimina cualquier `'gclid'` previo.
- **Salida:** `{ saved: boolean, payload: object | null, persisted: boolean, persistenceErrors: Array<{ operation: string, key: string, message: string }> }`.
- **Invariante:** Solo persiste si hay al menos un campo significativo (`gclid`, `fbclid`, `msclkid` o algún `utm_*`) o `force: true`.

### clearAttribution([opts])

- **Entrada:** `opts`: `{ legacyMode?: boolean, clearLegacy?: boolean }`. Por defecto purga tanto `web_attribution_data` como `'gclid'` (`clearLegacy !== false`).
- **Salida:** `{ cleared: true, persisted: boolean, persistenceErrors: Array<{ operation: string, key: string, message: string }> }`.

### getLegacyGclid([opts])

- **Entrada:** `opts`: `{ allowOrphan?: boolean }` (por defecto `false`).
- **Salida:** `string | null`. Devuelve el `gclid` del registro principal vigente; ante clave huérfana sin registro principal/TTL devuelve `null` salvo opt-in explícito `{ allowOrphan: true }` con sesión no invalidada y almacenamiento legible.

### getStorageHealth()

- **Salida:** `{ mode: 'uninitialized' | 'active' | 'invalidated', dirtyPersist: boolean, lastErrors: Array<object> }`. Permite al integrador inspeccionar el estado lógico y los fallos de persistencia pendientes de reconciliación.

### isAttributionPresent()

- **Salida:** `boolean`. True si hay datos guardados y no expirados con al menos un campo significativo.

### isAttributionExpired()

- **Salida:** `boolean`. True si no hay datos o `expires_at` <= ahora.

### attachHiddenFieldsToForm(formElement [, opts])

- **Entrada:** `formElement` — HTMLFormElement. `opts`: `{ fieldPrefix?: string }`.
- **Salida:** `{ attached: number, updated: number, payload: object }`. Crea o actualiza 10 inputs `type="hidden"` (`gclid`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `fbclid`, `msclkid`, `attribution_captured_at`, `attribution_storage_version`, con `fieldPrefix` si se indica), vaciándolos si no hay atribución vigente.
- **Comportamiento:** Idempotente por nombre de campo; no duplica inputs ni instala observadores globales del DOM.

### clearHiddenFieldsFromForm(formElement [, opts])

- **Entrada:** `formElement` — HTMLFormElement. `opts`: `{ fieldPrefix?: string }`.
- **Salida:** `{ cleared: number }`. Vacía explícitamente los 10 inputs ocultos de atribución en el formulario (recomendado tras `clearAttribution()` o expiración TTL).

### buildPayload([overrideData])

- **Entrada:** Opcional objeto de datos para sobrescribir (si no se pasa, usa storage).
- **Salida:** Objeto estándar de atribución (siempre mismo shape).

### buildLegacyPayload([opts])

- **Entrada:** `opts`: `{ source?: string, allowLegacyFallback?: boolean }` (`allowLegacyFallback` por defecto `false`).
- **Salida:** `{ gclid: string | null, source: string | null }`. Usa el registro principal vigente; no trata claves `'gclid'` huérfanas sin TTL como vigentes salvo opt-in explícito `{ allowLegacyFallback: true }` en sesión no invalidada.

### buildAttributionEvent(eventType [, metadata [, opts]])

- **Entrada:** `eventType` — uno de `EVENT_TYPES`: `capture_success`, `form_submit`, `whatsapp_click`, `payload_built`. `metadata` — objeto opcional (JSONB). `opts`: `{ attribution_id?: string, lead_id?: string }`.
- **Salida:** Objeto listo para persistir en `lead_attribution_events` (SQL 02): `{ event_type, attribution_id, lead_id, payload_snapshot, metadata, occurred_at }`. El backend puede mapear `occurred_at` a `created_at`.

### trackWhatsAppClick([metadata])

- **Entrada:** Opcional objeto `metadata` (ej. cta, label).
- **Salida:** `{ attribution, metadata, event_type: 'whatsapp_click', timestamp }`. Dispara evento `attribution:whatsapp_click_bound`.

### bindWhatsAppClick(element, [onClick])

- **Entrada:** Elemento DOM, opcional callback `(payload) => void`.
- **Salida:** void. Añade listener click que llama a trackWhatsAppClick y al callback si existe.

### captureAndSave([opts])

- **Entrada:** `opts`: `{ ttlDays?: number, legacyMode?: boolean }`. `legacyMode: true` hace dual-write en la clave `'gclid'`.
- **Salida:** `{ captured: boolean, data: object }`. Captura desde URL y guarda si hay datos significativos.

### sendToEndpoint(url, payload [, opts])

- **Entrada:** `url` — string no vacía (obligatoria; no se hardcodea en el kit). `payload` — objeto a enviar (se serializa con JSON.stringify). `opts`: `{ method?: string, headers?: object, mode?: string }` (method default `'POST'`, headers default `{ 'Content-Type': 'application/json' }`).
- **Salida:** `Promise<Response>`. La promesa del fetch. Rechaza si la URL no es válida, si `fetch` no está disponible en el entorno, o si falla la red.
- **Headers:** Si se pasan `opts.headers` custom, **reemplazan por completo** el default; el kit **no** hace merge con `Content-Type: application/json`. Si el consumidor necesita ese header, debe incluirlo explícitamente en `opts.headers`.
- **Errores:** Rechaza con Error `[kit-gclid] sendToEndpoint: url is required and must be a non-empty string` si url falta o está vacía. Rechaza con `fetch is not available in this environment` si `typeof fetch === 'undefined'`.

### sendLegacyPayload(url [, opts])

- **Entrada:** `url` — string no vacía (obligatoria). `opts`: `{ source?: string, allowLegacyFallback?: boolean, method?: string, headers?: object, mode?: string }` — `source` y `allowLegacyFallback` (por defecto `false`) se pasan a `buildLegacyPayload`; el resto a `sendToEndpoint`.
- **Salida:** `Promise<{ sent: true, response: Response } | { sent: false, reason: 'no_gclid', payload: object }>`. Si no hay gclid vigente en el payload legado, **no hace fetch** y resuelve con `{ sent: false, reason: 'no_gclid', payload }` (Opción A: resultado controlado, no lanza). Si hay gclid, envía y resuelve con `{ sent: true, response }`. Rechaza si url no es válida o fetch no está disponible (mismo criterio que sendToEndpoint).

---

## Forma estándar del payload

```json
{
  "gclid": "ABC123",
  "utm_source": "google",
  "utm_medium": "cpc",
  "utm_campaign": "clinica-madrid",
  "utm_term": null,
  "utm_content": null,
  "fbclid": null,
  "msclkid": null,
  "landing_path": "/landing",
  "referrer": "https://www.google.com/",
  "captured_at": "2026-03-15T16:00:00.000Z",
  "storage_version": "1.0"
}
```

## Eventos publicados (CustomEvent en window)

- `attribution:capture_success` — detail: payload guardado
- `attribution:capture_skipped` — (si se implementa en futuras versiones)
- `attribution:loaded_from_storage` — detail: payload leído
- `attribution:attached_to_form` — detail: `{ form, payload, attached, updated }`
- `attribution:whatsapp_click_bound` — detail: `{ attribution, metadata, event_type, timestamp }`

## Invariantes

- No se guardan valores vacíos o solo espacios en storage.
- `expires_at` = captured_at + TTL (días).
- Versión en storage = "1.0" (constante).

## Errores esperables

- Si `localStorage` no está disponible: fallback en memoria (sin persistencia entre recargas).
- Si `formElement` no es un form válido: `attachHiddenFieldsToForm` devuelve `{ attached: 0, payload }`.

## Alineación con SQL del kit

- **sql/001_init_gclid_attribution.sql:** El payload estándar (`buildPayload()`) y los campos del kit coinciden con las columnas de la tabla (gclid, utm_*, landing_path, referrer, captured_at, etc.). El backend persiste cuando registra lead o evento.
- **sql/002_lead_attribution_events.sql:** `buildAttributionEvent(eventType, metadata, opts)` construye un objeto con `event_type`, `attribution_id`, `lead_id`, `payload_snapshot`, `metadata`, `occurred_at`, listo para que el backend lo inserte. Columnas de la tabla: event_type, attribution_id, lead_id, payload_snapshot (JSONB), metadata (JSONB), created_at (backend usa occurred_at).

## Limitaciones conocidas

- Sin localStorage (privado/SSR): solo memoria.
- El kit **no autoenvía** al capturar; el envío es explícito y opcional (sendLegacyPayload o sendToEndpoint con URL que pasa el consumidor). No hay URLs hardcodeadas.
- Si el entorno no tiene `fetch` (p. ej. algún Node antiguo), sendToEndpoint/sendLegacyPayload rechazan con error claro.
- No llama a WhatsApp API ni a Google Ads.


---

## Política de claves heredadas (`gclid`), fallback y click IDs (actualización CERT01-REM01)

1. **Expiración efectiva:** si `web_attribution_data` vence por TTL o contiene datos corruptos, `getStored()` purga tanto `web_attribution_data` como `gclid`. Ni `getLegacyGclid()`, ni `buildLegacyPayload()`, ni `sendLegacyPayload()` reviven ni transmiten un identificador vencido.
2. **Revocación y limpieza explícita:** `clearAttribution()` elimina ambas claves por defecto (`clearLegacy !== false`).
3. **Sustitución de identificadores:** `saveAttribution()` actualiza `gclid` solo cuando `legacyMode: true` y existe un `gclid` válido; en caso contrario elimina cualquier `gclid` heredado previo.
4. **Compatibilidad heredada aislada:** únicamente cuando `web_attribution_data` no existe se permite leer un `gclid` preexistente sin TTL para migración (desactivable con `{ allowLegacyFallback: false }`).
5. **Fallback resiliente en memoria:** todas las operaciones de almacenamiento (`getItem`, `setItem`, `removeItem` y acceso a `globalThis.localStorage`) caen transparentemente en almacenamiento en memoria si `localStorage` no existe o lanza excepciones.
6. **Alineación `fbclid` / `msclkid`:** `fbclid` y `msclkid` aislados son reconocidos como atribución significativa en `hasMeaningfulAttribution()`, persistidos en almacenamiento, expuestos en `buildPayload()` e inyectados como campos ocultos en `attachHiddenFieldsToForm()` (10 campos ocultos).


---

## Consistencia integral de almacenamiento, claves huérfanas y contrato de formularios (actualización REM02)

1. **Fuente de verdad lógica en sesión (`sessionState`):** `active` | `invalidated` | `uninitialized`. Ningún valor persistente antiguo prevalece sobre un estado lógico posterior aceptado; ante fallos parciales o combinados de `getter`, `getItem`, `setItem` o `removeItem`, `sessionState` conserva la verdad lógica y reconcilia `localStorage` automáticamente al recuperarse.
2. **Reporte de fallos de persistencia y límite entre recargas:** `saveAttribution()` y `clearAttribution()` devuelven `{ persisted, persistenceErrors }` (además de `getStorageHealth()`). Si el navegador impide eliminar en `localStorage` (`persisted: false`), la revocación es efectiva durante toda la sesión actual pero **no se garantiza entre recargas** si la página se recarga antes de la reconciliación.
3. **Claves legadas huérfanas sin TTL (opt-in explícito):** una clave `gclid` huérfana no se considera válida por defecto (`allowLegacyFallback: false`, `allowOrphan: false`). Solo se recupera con opt-in explícito y nunca si la sesión está `invalidated` o si la lectura de almacenamiento es incierta. `sendLegacyPayload()` garantiza `0` llamadas a `fetch` ante vencimiento, revocación o incertidumbre.
4. **Contrato explícito de formularios (H003-4):** sin observadores globales del DOM. El integrador debe llamar a `attachHiddenFieldsToForm(form)` antes del envío (sobrescribe o vacía los 10 campos ocultos) y a `clearHiddenFieldsFromForm(form)` tras revocación o expiración.
