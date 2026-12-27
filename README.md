# web-attribution-kit

[![English](https://img.shields.io/badge/lang-en-blue.svg)](README.md)
[![Español](https://img.shields.io/badge/lang-es-green.svg)](README.es.md)

Zero-dependency ES module library for capturing and preserving **GCLID**, **UTM**, **FBCLID**, and **MSCLKID** attribution parameters in the browser, with TTL-based persistence, hidden form field injection, structured handoff payloads, and WhatsApp CTA click enrichment.

## Key Features

- **Zero production dependencies:** pure ES modules (`"type": "module"`), compatible with modern browsers and Node.js >= 18.
- **URL capture:** extracts `gclid`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `fbclid`, `msclkid`, `landing_path`, and `referrer` via `captureFromUrl()` / `captureAndSave()`.
- **Expiring storage with resilient fallback:** stores attribution in `localStorage` under `web_attribution_data` with `timestamp`, `expires_at` (configurable `ttlDays`, default `30`), and `version`. Automatically falls back to in-memory storage when `localStorage` is unavailable or restricted, and supports reading/writing the legacy `gclid` key (`legacyMode`, `getLegacyGclid()`).
- **Safe form binding:** `attachHiddenFieldsToForm(form, { fieldPrefix })` creates hidden `<input>` elements using `document.createElement('input')` and `.value` assignment (never `innerHTML`), idempotently attaching attribution fields.
- **Payloads & persistence events:** `buildPayload()`, `buildLegacyPayload()`, and `buildAttributionEvent()` generate normalized objects for backend handoff or analytics.
- **WhatsApp CTA enrichment (no API calls):** `trackWhatsAppClick()` and `bindWhatsAppClick()` enrich click events with current attribution and emit a `CustomEvent` (`attribution:whatsapp_click_bound`). This kit **never** calls the WhatsApp API or sends messages on its own.
- **Opt-in HTTP helper:** `sendToEndpoint(url, payload, opts)` and `sendLegacyPayload(url, opts)` never hardcode URLs and never auto-execute on capture; the caller explicitly supplies the destination URL and decides when to invoke them.

## Privacy & Consent Notice

> **Important:** Obtaining user consent and complying with applicable privacy regulations (such as GDPR, ePrivacy, CCPA/CPRA, or local cookie/storage laws) is **exclusively the responsibility of the integrating application**. This library does **not** implement a Consent Management Platform (CMP) and does **not** guarantee automatic regulatory compliance. Gate calls to `captureAndSave()`, `saveAttribution()`, and `sendToEndpoint()` behind your application's consent state.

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
```

## Authorship & Contributions

- **Original Author:** Carlos Paseta
- **Contributions:** Public release sanitization, bilingual documentation, DOM safety tests, and browser E2E verification assisted within the OSS01 preparation workflow.

## License

Proposed under the **GNU General Public License v3.0 or later (`GPL-3.0-or-later`)** — see [LICENSE](LICENSE). *(Subject to final compatibility audit and author ratification prior to public release.)*
