# CHANGELOG — web-attribution-kit

## [0.3.0] — Release Candidate (CERT01-REM03)

### Cierre de cobertura y alineación editorial (REM03 — H003-5, sin cambios en `src/`)

- Restauradas en `tests/remediationRegressions.test.js` las dos pruebas de regresión de REM01 adaptadas al contrato REM02 (`corrupted JSON in primary storage purges both keys safely and does not fetch` y `replacing attribution with non-gclid params removes stale legacy gclid`; suite total: 48 pruebas).
- Unificadas las firmas iniciales de `CONTRACT.md` con los retornos y parámetros vigentes de REM02 (`saveAttribution`, `clearAttribution`, `getLegacyGclid`, `getStorageHealth`, `attachHiddenFieldsToForm`, `clearHiddenFieldsFromForm`, `buildLegacyPayload` y `sendLegacyPayload`).

## [0.3.0-rem02] — Release Candidate (CERT01-REM02)

### Remediación integral de consistencia de almacenamiento y formularios (REM02 — H003-1 a H003-4)

- **Fuente de verdad lógica en sesión (`sessionState`):** nueva máquina de estados (`active`, `invalidated`, `uninitialized`) con reconciliación automática ante recuperación de `localStorage` y reporte explícito de fallos de persistencia (`{ persisted, persistenceErrors }` y `getStorageHealth()`).
- **H003-1 y H003-2:** ni fallos selectivos de `removeItem` sobre `gclid` ni fallos de limpieza en `clearAttribution()` pueden revivir un identificador vencido o revocado; `sendLegacyPayload()` garantiza `0` llamadas a `fetch` ante vencimiento, revocación o incertidumbre. Claves legadas huérfanas sin TTL pasan a ser **opt-in explícito** (`{ allowLegacyFallback: true }` / `{ allowOrphan: true }`).
- **H003-3:** fallos independientes o combinados de `getter`, `getItem`, `setItem` y `removeItem` jamás permiten que un dato antiguo en `localStorage` prevalezca sobre un estado lógico posterior aceptado.
- **H003-4:** contrato explícito de formularios con `clearHiddenFieldsFromForm()` y actualización de `examples/demo.html` para limpiar campos ocultos tras revocación o expiración TTL.
- **CI y regresiones:** incorporados todos los diagnósticos independientes de QA01 en `tests/remediationRegressions.test.js` y verificación/instalación explícita de Chromium en `.github/workflows/ci.yml`.

## [0.3.0-rem01] — Release Candidate (CERT01-REM01)

### Corregido y endurecido (CERT01-REM01)

- **Expiración efectiva de clave heredada (`gclid`):** la expiración o corrupción de `web_attribution_data` purga ambas claves; `buildLegacyPayload()` y `sendLegacyPayload()` ya nunca reviven ni transmiten identificadores expirados.
- **Revocación y sustitución:** `clearAttribution()` purga ambas claves por defecto (`clearLegacy !== false`); guardar una nueva atribución actualiza o limpia cualquier `gclid` heredado previo.
- **Fallback resiliente en memoria:** todas las operaciones de almacenamiento caen transparentemente en memoria cuando `localStorage` no está disponible o lanza excepciones (`SecurityError`, `QuotaExceededError`, etc.).
- **Alineación `fbclid` / `msclkid`:** reconocidos como atribución significativa en `hasMeaningfulAttribution()`, persistidos en almacenamiento, expuestos en `buildPayload()` e inyectados en formularios (`attachHiddenFieldsToForm()`, 10 campos ocultos).
- **Pruebas y CI:** añadidos `tests/remediationRegressions.test.js` (10 pruebas de regresión) y `tests/e2e.browser.mjs` (E2E automatizado reproducible en navegador real, integrado en `npm run test:e2e` y GitHub Actions CI).

---

## [0.3.0-base] — 2026-03-15

### Añadido (helper opcional de envío HTTP)

- **sendToEndpoint(url, payload [, opts]):** Envía un payload por POST (o method en opts) a la URL indicada. No hardcodea URLs; requiere fetch disponible. Rechaza si url no es válida o fetch no existe.
- **sendLegacyPayload(url [, opts]):** Construye el payload legado con buildLegacyPayload(opts) y lo envía a la URL si hay gclid. Si no hay gclid, no hace fetch y resuelve con `{ sent: false, reason: 'no_gclid', payload }` (Opción A). Equivalente práctico al POST automático del Script 2; la URL la pasa el consumidor.
- **src/send.js:** Módulo con la lógica de envío; sin mezcla con storage.
- **Tests:** send.test.js — rechazo sin URL, sin fetch, serialización y headers por defecto, sendLegacyPayload con/sin gclid.
- **Documentación:** CONTRACT, README, docs/examples.md, docs/scripts-replacement.md actualizados. Diferencia entre buildLegacyPayload, sendLegacyPayload y sendToEndpoint explicada.

### Sin cambios de diseño

- No se autoenvía al capturar; la llamada a sendLegacyPayload o sendToEndpoint es explícita.
- No hay URLs hardcodeadas; el consumidor pasa la URL.

---

## [0.2.0] — 2026-03-15

### Añadido (gap closure vs scripts originales y SQL 02)

- **Compatibilidad legacy:** Clave `LEGACY_GCLID_KEY` ('gclid'). Opción `legacyMode` en `saveAttribution`, `captureAndSave` y `clearAttribution` para dual-write y borrado en esa clave. `getLegacyGclid()` para leerla.
- **buildLegacyPayload(opts):** Devuelve `{ gclid, source }` (ej. `{ source: 'formulario' }`) para replicar el body del Script 2; el consumidor hace el POST a su URL.
- **buildAttributionEvent(eventType, metadata, opts):** Objeto listo para persistir en `lead_attribution_events` (estructura de evento de persistencia): event_type, attribution_id, lead_id, payload_snapshot, metadata, occurred_at. Constante `EVENT_TYPES` (capture_success, form_submit, whatsapp_click, payload_built).
- **Documentación:** docs/scripts-replacement.md (cómo reemplazar Script 1 y Script 2; qué cambió). README, CONTRACT, CONFIG, architecture y examples actualizados con flujo gclid → payload → evento persistible.
- **Tests:** scriptsEquivalence.test.js (Script 1 y Script 2), persistenceEvents.test.js (buildAttributionEvent), whatsappClick.test.js (forma del payload), TTL expiry en storage.test.js, buildLegacyPayload en payload.test.js.

### Sin cambios de diseño (v0.2)

- No se escribe a DB desde frontend; buildAttributionEvent entrega el objeto para que el backend lo inserte.
- A partir de v0.3 el kit puede enviar opcionalmente con sendLegacyPayload/sendToEndpoint (URL por el consumidor).

---

## [0.1.0] — 2026-03-15

### Añadido

- Kit inicial en `/Kits/web-attribution-kit`.
- Captura de gclid, utm_source, utm_medium, utm_campaign, utm_term, utm_content; opcionalmente fbclid, msclkid, landing_path, referrer.
- Persistencia en localStorage con timestamp, TTL (30 días) y versión; fallback en memoria.
- API pública: captureFromUrl, getAttribution, saveAttribution, clearAttribution, isAttributionPresent, isAttributionExpired, attachHiddenFieldsToForm, buildPayload, trackWhatsAppClick, bindWhatsAppClick, captureAndSave.
- Eventos CustomEvent: attribution:capture_success, loaded_from_storage, attached_to_form, whatsapp_click_bound.
- Validación: no guardar vacíos; hasMeaningfulAttribution para decidir persistencia.
- Tests: capture, storage, payload, formBinder (node --test).
- Documentación: README, KIT_MANIFEST, CONTRACT, CONFIG, DEPENDENCIES, TESTING; docs/architecture, runbook, migration, examples.
- Plantillas: env.example, config.example.json, payloads/example_handoff.json.
- SQL: 001_init_gclid_attribution.sql, 002_lead_attribution_events.sql para persistencia futura en backend.

### No incluido (límites del kit)

- Librería autónoma sin dependencias externas.
- Sin llamadas a WhatsApp API, Google Ads ni CRM.
- Sin scoring ni IA.
- Endpoint de backend no incluido (handoff documentado; implementación en consumidor).

### Nota de naming

- Naming canónico: GCLID en documentación y constantes. El kit se nombra web-attribution-kit.
