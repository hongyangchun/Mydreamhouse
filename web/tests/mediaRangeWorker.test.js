import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { parseByteRange } from '../worker.js';
import { MEDIA_SIZES } from '../mediaManifest.js';

function makeStream(chunks) {
  let index = 0;
  let cancelled = false;
  const stream = new ReadableStream(
    {
      pull(controller) {
        if (index < chunks.length) {
          controller.enqueue(chunks[index++]);
        } else {
          controller.close();
        }
      },
      cancel() {
        cancelled = true;
      },
    },
    { highWaterMark: 0 }
  );
  return {
    stream,
    wasCancelled: () => cancelled,
    readsCount: () => index,
  };
}

function makeEnv(bytes, { status = 200, contentType = 'video/mp4', chunks = null } = {}) {
  const data = bytes instanceof Uint8Array ? bytes : new TextEncoder().encode(bytes);
  let lastTracker = null;
  return {
    getLastTracker: () => lastTracker,
    ASSETS: {
      async fetch(req) {
        if (status !== 200) {
          return new Response('Not Found', { status });
        }
        const headers = new Headers({
          'content-length': String(data.byteLength),
          etag: '"abc123"',
        });
        if (contentType) headers.set('content-type', contentType);
        if (req.method === 'HEAD') {
          return new Response(null, { status: 200, headers });
        }
        const parts = chunks || [data];
        lastTracker = makeStream(parts);
        return new Response(lastTracker.stream, { status: 200, headers });
      },
    },
  };
}

test('parseByteRange handles explicit ranges, open-ended, suffix, clamping, and 416 errors', () => {
  assert.equal(parseByteRange(null, 100), null);
  assert.equal(parseByteRange('   ', 100), null);

  assert.deepEqual(parseByteRange('bytes=0-1', 100), { start: 0, end: 1 });
  assert.deepEqual(parseByteRange('bytes=5-', 100), { start: 5, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-4', 100), { start: 96, end: 99 });
  assert.deepEqual(parseByteRange('bytes=90-500', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-200', 100), { start: 0, end: 99 });

  assert.deepEqual(parseByteRange('bytes=100-105', 100), { error: 416 });
  assert.deepEqual(parseByteRange('bytes=50-10', 100), { error: 416 });
  assert.deepEqual(parseByteRange('bytes=-0', 100), { error: 416 });
  assert.deepEqual(parseByteRange('bytes=0-1, 4-5', 100), { error: 416 });
  assert.deepEqual(parseByteRange('items=0-5', 100), { error: 416 });
  assert.deepEqual(parseByteRange('bytes=0-1', 0), { error: 416 });
});

test('worker returns HEAD 200 and full GET 200 without Range header', async () => {
  const payload = '0123456789ABCDEF';
  const env = makeEnv(payload);

  const headRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', { method: 'HEAD' }),
    env
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('accept-ranges'), 'bytes');
  assert.equal(headRes.headers.get('content-length'), '16');
  assert.equal(headRes.headers.get('content-type'), 'video/mp4');
  assert.equal(await headRes.text(), '');

  const getRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', { method: 'GET' }),
    env
  );
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('accept-ranges'), 'bytes');
  assert.equal(await getRes.text(), payload);
});

test('worker supports Safari bytes=0-1 probe and mid-stream multi-chunk 206 slices with early cancel', async () => {
  const enc = new TextEncoder();
  const c1 = enc.encode('01234');
  const c2 = enc.encode('56789');
  const c3 = enc.encode('ABCDE');
  const c4 = enc.encode('FGHIJ');
  const env = makeEnv('0123456789ABCDEFGHIJ', { chunks: [c1, c2, c3, c4] });

  const probeRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', {
      headers: { Range: 'bytes=0-1' },
    }),
    env
  );
  assert.equal(probeRes.status, 206);
  assert.equal(probeRes.headers.get('content-range'), 'bytes 0-1/20');
  assert.equal(probeRes.headers.get('content-length'), '2');
  assert.equal(probeRes.headers.get('accept-ranges'), 'bytes');
  assert.equal(await probeRes.text(), '01');
  assert.equal(env.getLastTracker().wasCancelled(), true);
  assert.equal(env.getLastTracker().readsCount(), 1);

  const midRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', {
      headers: { Range: 'bytes=6-12' },
    }),
    env
  );
  assert.equal(midRes.status, 206);
  assert.equal(midRes.headers.get('content-range'), 'bytes 6-12/20');
  assert.equal(midRes.headers.get('content-length'), '7');
  assert.equal(await midRes.text(), '6789ABC');
  assert.equal(env.getLastTracker().wasCancelled(), true);
  assert.equal(env.getLastTracker().readsCount(), 3);
});

test('worker returns 416 on invalid range, passes through 404, and rejects POST with 405', async () => {
  const env = makeEnv('0123456789');

  const badRangeRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', {
      headers: { Range: 'bytes=99-120' },
    }),
    env
  );
  assert.equal(badRangeRes.status, 416);
  assert.equal(badRangeRes.headers.get('content-range'), 'bytes */10');
  assert.equal(badRangeRes.headers.get('accept-ranges'), 'bytes');
  assert.equal(env.getLastTracker().wasCancelled(), true);

  const missingEnv = makeEnv('', { status: 404 });
  const notFoundRes = await worker.fetch(
    new Request('https://example.com/media/missing.mp4'),
    missingEnv
  );
  assert.equal(notFoundRes.status, 404);

  const postRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', { method: 'POST' }),
    env
  );
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('allow'), 'GET, HEAD');
});

test('MEDIA_SIZES matches exact files and byte lengths on disk under web/public/media/', () => {
  const mediaDir = path.resolve(import.meta.dirname, '..', 'public', 'media');
  const entries = fs.readdirSync(mediaDir).sort();
  const actualSizes = {};
  for (const name of entries) {
    actualSizes[`/media/${name}`] = fs.statSync(path.join(mediaDir, name)).size;
  }
  assert.deepEqual(MEDIA_SIZES, actualSizes);
});

test('worker falls back to MEDIA_SIZES for HEAD content-length and GET 206 when ASSETS omits content-length', async () => {
  const tracker = makeStream([new TextEncoder().encode('FTYP_HEADER_BYTES')]);
  const env = {
    ASSETS: {
      async fetch(req) {
        const headers = new Headers({
          'content-type': 'video/mp4',
          etag: '"cloudflare-no-len"',
        });
        if (req.method === 'HEAD') return new Response(null, { status: 200, headers });
        return new Response(tracker.stream, { status: 200, headers });
      },
    },
  };

  const headRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', { method: 'HEAD' }),
    env
  );
  assert.equal(headRes.status, 200);
  assert.equal(headRes.headers.get('accept-ranges'), 'bytes');
  const expectedSize = String(MEDIA_SIZES['/media/dream_house_tour_2min.mp4']);
  assert.equal(headRes.headers.get('content-length'), expectedSize);

  const rangeRes = await worker.fetch(
    new Request('https://example.com/media/dream_house_tour_2min.mp4', {
      headers: { Range: 'bytes=0-1' },
    }),
    env
  );
  assert.equal(rangeRes.status, 206);
  assert.equal(rangeRes.headers.get('content-range'), `bytes 0-1/${expectedSize}`);
  assert.equal(rangeRes.headers.get('content-length'), '2');
  assert.equal(rangeRes.headers.get('accept-ranges'), 'bytes');
  assert.equal(await rangeRes.text(), 'FT');
  assert.equal(tracker.wasCancelled(), true);
});
