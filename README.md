# web-attribution-kit

[![English](https://img.shields.io/badge/lang-en-blue.svg)](README.md)
[![Español](https://img.shields.io/badge/lang-es-green.svg)](README.es.md)

Zero-dependency ES module library for capturing and preserving **GCLID**, **UTM**, **FBCLID**, and **MSCLKID** attribution parameters in the browser, with TTL-based persistence, hidden form field injection, structured handoff payloads, and WhatsApp CTA click enrichment.

## Key Features

- **Zero production dependencies:** pure ES modules (`"type": "module"`), compatible with modern browsers and Node.js >= 18.
- **URL capture:** extracts `gclid`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `fbclid`, `msclkid`, `landing_path`, and `referrer` via `captureFromUrl()` / `captureAndSave()`.
- **Authoritative logical state & resilient fallback:** uses a single in-session logical state machine (`active`, `invalidated`, `uninitialized`) as the source of truth, synchronized with `localStorage` (`web_attribution_data`, configurable `ttlDays`, default `30`). If `localStorage` is unavailable or any operation (`getter`, `getItem`, `setItem`, `removeItem`) throws, the logical state remains authoritative (no silent resurrection of stale persisted data), reconciles automatically upon storage recovery, and reports persistence failures via `{ persisted, persistenceErrors }` and `getStorageHealth()`.
- **Strict legacy key (`gclid`) lifecycle policy:**
  - *Expiration:* when the primary record expires or is corrupted, the session transitions to `invalidated` and purges both `web_attribution_data` and `gclid`. Even if `removeItem` fails selectively on `gclid`, expired identifiers are **never** revived or sent by `sendLegacyPayload()`.
  - *Revocation & persistence boundary:* calling `clearAttribution()` immediately invalidates the session state, attempts to remove both keys, and returns `{ cleared: true, persisted, persistenceErrors }`. **Important limit:** if the browser blocks persistent `removeItem` (`persisted: false`), revocation holds for the entire current session, but cross-reload revocation cannot be guaranteed if the page reloads before storage recovers.
  - *Orphan legacy keys (opt-in only):* an orphan `gclid` key without a primary TTL record is **not** considered proof of validity by default (`allowLegacyFallback` defaults to `false`). Legacy migration recovery requires explicit opt-in (`{ allowLegacyFallback: true }` / `{ allowOrphan: true }`) and is blocked whenever the session is invalidated or storage is unreadable.
- **Explicit form binding contract (no global DOM observers):**
  - Call `attachHiddenFieldsToForm(form, { fieldPrefix })` right before form submission (and on load if desired) to synchronize all 10 hidden `<input>` elements (`gclid`, `utm_*`, `fbclid`, `msclkid`, `attribution_captured_at`, `attribution_storage_version`) using `.value` assignment (never `innerHTML`).
  - Call `clearHiddenFieldsFromForm(form, { fieldPrefix })` (or re-call `attachHiddenFieldsToForm(form)`) immediately after `clearAttribution()` or TTL expiration so the form never submits stale values.
- **Payloads & persistence events:** `buildPayload()`, `buildLegacyPayload()`, and `buildAttributionEvent()` generate normalized objects for backend handoff or analytics.
- **WhatsApp CTA enrichment (no API calls):** `trackWhatsAppClick()` and `bindWhatsAppClick()` enrich click events with current attribution and emit a `CustomEvent` (`attribution:whatsapp_click_bound`). This kit **never** calls the WhatsApp API or sends messages on its own.
- **Opt-in HTTP helper:** `sendToEndpoint(url, payload, opts)` and `sendLegacyPayload(url, opts)` never hardcode URLs and never auto-execute on capture; the caller explicitly supplies the destination URL and decides when to invoke them.

## Privacy & Consent Notice

> **Important:** Obtaining user consent and complying with applicable privacy regulations (such as GDPR, ePrivacy, CCPA/CPRA, or local cookie/storage laws) is **exclusively the responsibility of the integrating application**. This library does **not** implement a Consent Management Platform (CMP) and does **not** guarantee automatic regulatory compliance. Gate calls to `captureAndSave()`, `saveAttribution()`, and `sendToEndpoint()` behind your application's consent state, and call `clearAttribution()` immediately upon consent revocation (which purges both primary and legacy keys). The included [examples/demo.html](examples/demo.html) simulates granted consent for demonstration only and is **not** a CMP.

## Installation

```bash
npm install web-attribution-kit
```

Or import directly from the repository as ES modules (no build step required):

```js
import {
  captureAndSave,
  getAttribution,
  attachHiddenFieldsToForm,
  bindWhatsAppClick,
  buildPayload,
} from 'web-attribution-kit';
```

## Minimal Working Example

```js
import {
  captureAndSave,
  attachHiddenFieldsToForm,
  bindWhatsAppClick,
} from 'web-attribution-kit';

// 1. Call only after your application has obtained the required user consent
captureAndSave({ ttlDays: 30, legacyMode: true });

// 2. Attach hidden attribution fields to a form
const form = document.querySelector('#contact-form');
attachHiddenFieldsToForm(form);

// 3. Enrich a WhatsApp CTA click without calling WhatsApp API
const cta = document.querySelector('[data-cta="whatsapp"]');
bindWhatsAppClick(cta, (payload) => {
  // Send `payload` to your own backend or analytics endpoint if desired
  console.log('Enriched CTA payload:', payload);
});
```

An offline interactive synthetic demo is included in [examples/demo.html](examples/demo.html). See [CONTRACT.md](CONTRACT.md) for the full API specification and [templates/config.example.json](templates/config.example.json) for a fictional configuration template.

## Testing

Run the complete Node.js test suite (no external test runner required):

```bash
npm test
# or directly:
node --test tests/*.test.js

# Reproducible real-browser E2E (requires Node >= 22 for global WebSocket and Chromium/Chrome/Edge, or CHROME_BIN):
npm run test:e2e
```

In CI (`.github/workflows/ci.yml`), the workflow runs on `ubuntu-latest` with Node 22, verifies `google-chrome` / `chromium-browser` / `chromium` (installing `chromium-browser` via `apt-get` if absent), and exports `CHROME_BIN` before running `npm run test:e2e`.

## Authorship & Contributions

- **Original Author:** Carlos Paseta
- **Contributions:** Public release sanitization, bilingual documentation, DOM safety tests, and browser E2E verification assisted within the OSS01 preparation workflow.

## License

Proposed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE). *(Subject to final compatibility audit and author ratification prior to public release.)*
