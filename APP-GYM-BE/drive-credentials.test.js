import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDriveVideoCatalog } from './src/services/video-sync.service.js';

const apiKey = 'unit-test-drive-credential';
const options = { apiKey, horizontalFolderId: 'test-folder' };

test('Drive sends its credential in a header, never the request URL', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.searchParams.has('key'), false);
    assert.equal(url.toString().includes(apiKey), false);
    assert.equal(init.headers['X-Goog-Api-Key'], apiKey);
    return new Response(JSON.stringify({ files: [] }), { status: 200 });
  });
  const catalog = await loadDriveVideoCatalog(options);
  assert.deepEqual(catalog.roots.landscape, []);
});

test('Drive errors never return provider response bodies containing credentials', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(`request credential=${apiKey}`, { status: 403 }));
  await assert.rejects(loadDriveVideoCatalog(options), (error) => {
    assert.match(error.message, /403/);
    assert.equal(error.message.includes(apiKey), false);
    return true;
  });
});

test('Drive network failures never propagate credential-bearing errors', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error(`request credential=${apiKey}`); });
  await assert.rejects(loadDriveVideoCatalog(options), (error) => {
    assert.match(error.message, /No se pudo conectar/);
    assert.equal(error.message.includes(apiKey), false);
    assert.equal(error.cause, undefined);
    return true;
  });
});
