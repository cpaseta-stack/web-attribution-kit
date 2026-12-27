import { describe, it } from 'node:test';
import assert from 'node:assert';
import { captureFromUrl } from '../src/capture.js';

describe('capture', () => {
  it('extracts gclid and utm params from URL', () => {
    const { data, hasMeaningful } = captureFromUrl({
      search: '?gclid=ABC123&utm_source=google&utm_campaign=test',
      pathname: '/landing',
      referrer: 'https://www.google.com/',
    });
    assert.strictEqual(data.gclid, 'ABC123');
    assert.strictEqual(data.utm_source, 'google');
    assert.strictEqual(data.utm_campaign, 'test');
    assert.strictEqual(data.landing_path, '/landing');
    assert.strictEqual(data.referrer, 'https://www.google.com/');
    assert.strictEqual(hasMeaningful, true);
  });

  it('returns hasMeaningful false when no gclid nor utm', () => {
    const { data, hasMeaningful } = captureFromUrl({
      search: '?foo=bar',
      pathname: '/',
      referrer: '',
    });
    assert.strictEqual(hasMeaningful, false);
    assert.ok(data.storage_version);
  });

  it('handles empty search', () => {
    const { data } = captureFromUrl({ search: '', pathname: '/', referrer: '' });
    assert.strictEqual(data.gclid, null);
    assert.strictEqual(data.utm_source, null);
  });
});
