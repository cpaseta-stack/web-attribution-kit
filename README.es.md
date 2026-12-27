# web-attribution-kit

[![English](https://img.shields.io/badge/lang-en-blue.svg)](README.md)
[![Español](https://img.shields.io/badge/lang-es-green.svg)](README.es.md)

Librería en módulos ES **sin dependencias de producción** para capturar y preservar parámetros de atribución web (**GCLID**, **UTM**, **FBCLID**, **MSCLKID**) en el navegador, con persistencia con expiración (TTL), inyección de campos ocultos en formularios, payloads estructurados y enriquecimiento de clics en CTA de WhatsApp.

## Características principales

- **Cero dependencias de producción:** módulos ES puros (`"type": "module"`), compatibles con navegadores modernos y Node.js >= 18.
- **Captura desde URL:** extrae `gclid`, `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `fbclid`, `msclkid`, `landing_path` y `referrer` mediante `captureFromUrl()` / `captureAndSave()`.
- **Almacenamiento con expiración y respaldo automático:** persiste en `localStorage` bajo `web_attribution_data` con `timestamp`, `expires_at` (`ttlDays` configurable, por defecto `30`) y `version`. Recurre automáticamente a almacenamiento en memoria cuando `localStorage` no está disponible o está restringido, y soporta lectura/escritura de la clave heredada `gclid` (`legacyMode`, `getLegacyGclid()`).
- **Inyección segura en formularios:** `attachHiddenFieldsToForm(form, { fieldPrefix })` crea elementos `<input type="hidden">` con `document.createElement('input')` y asignación a `.value` (nunca `innerHTML`), de forma idempotente.
- **Payloads y eventos de persistencia:** `buildPayload()`, `buildLegacyPayload()` y `buildAttributionEvent()` generan objetos normalizados para entregar a tu backend o analítica.
- **Enriquecimiento de CTA de WhatsApp (sin llamadas a la API):** `trackWhatsAppClick()` y `bindWhatsAppClick()` enriquecen el evento de clic con la atribución vigente y emiten el `CustomEvent` `attribution:whatsapp_click_bound`. Este kit **nunca** llama a la API de WhatsApp ni envía mensajes por su cuenta.
- **Envío HTTP opcional y explícito:** `sendToEndpoint(url, payload, opts)` y `sendLegacyPayload(url, opts)` no tienen URLs fijas ni se auto-ejecutan al capturar; el integrador pasa la URL de destino y decide cuándo invocarlos.

## Aviso de privacidad y consentimiento

> **Importante:** Obtener el consentimiento del usuario y cumplir con la normativa de privacidad aplicable (RGPD/GDPR, ePrivacy, CCPA/CPRA u otras leyes locales sobre cookies y almacenamiento local) es **responsabilidad exclusiva de la aplicación integradora**. Esta librería **no** implementa un gestor de consentimiento (CMP) ni garantiza cumplimiento normativo automático. Condiciona las llamadas a `captureAndSave()`, `saveAttribution()` y `sendToEndpoint()` al estado de consentimiento otorgado por el usuario en tu sitio.

## Instalación

```bash
npm install web-attribution-kit
```

O importa directamente los módulos ES sin paso de compilación:

```js
import {
  captureAndSave,
  getAttribution,
  attachHiddenFieldsToForm,
  bindWhatsAppClick,
  buildPayload,
} from 'web-attribution-kit';
```

## Ejemplo mínimo funcional

```js
import {
  captureAndSave,
  attachHiddenFieldsToForm,
  bindWhatsAppClick,
} from 'web-attribution-kit';

// 1. Invocar únicamente tras obtener el consentimiento requerido en tu aplicación
captureAndSave({ ttlDays: 30, legacyMode: true });

// 2. Adjuntar campos ocultos de atribución a un formulario
const form = document.querySelector('#contact-form');
attachHiddenFieldsToForm(form);

// 3. Enriquecer el clic en un CTA de WhatsApp sin llamar a la API de WhatsApp
const cta = document.querySelector('[data-cta="whatsapp"]');
bindWhatsAppClick(cta, (payload) => {
  // Envía `payload` a tu propio backend o colector si corresponde
  console.log('Payload de CTA enriquecido:', payload);
});
```

Se incluye una página sintética interactiva sin red en [examples/demo.html](examples/demo.html). Consulta [CONTRACT.md](CONTRACT.md) para el contrato completo de la API y [templates/config.example.json](templates/config.example.json) para una plantilla ficticia de configuración.

## Pruebas

Ejecuta toda la batería de pruebas con Node.js (sin dependencias externas):

```bash
npm test
# o directamente:
node --test tests/*.test.js
```

## Autoría y contribuciones

- **Autor original:** Carlos Paseta
- **Contribuciones:** Saneamiento para distribución pública, documentación bilingüe, pruebas de seguridad DOM y verificación E2E en navegador asistidas dentro del flujo OSS01.

## Licencia

Propuesta bajo **GNU General Public License v3.0 o posterior (`GPL-3.0-or-later`)** — ver [LICENSE](LICENSE). *(Pendiente de auditoría final de compatibilidad y ratificación individual del autor antes de publicación.)*
