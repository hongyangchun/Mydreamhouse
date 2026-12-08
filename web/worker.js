/**
 * Cloudflare Worker handling HTTP byte-range streaming for static `/media/*` assets
 * so HTML5 video scrubbing and Safari `Range: bytes=0-1` probes receive proper `206` responses.
 */
import { MEDIA_SIZES } from './mediaManifest.js';

const ERR_416 = { error: 416 };
const isPosInt = (n) => Number.isSafeInteger(n) && n > 0;

export function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const trimmed = rangeHeader.trim();
  if (!trimmed) return null;
  if (!isPosInt(totalSize)) return ERR_416;

  const unitMatch = /^bytes=(.+)$/i.exec(trimmed);
  if (!unitMatch || unitMatch[1].includes(',')) return ERR_416;

  const specMatch = /^(\d*)-(\d*)$/.exec(unitMatch[1].trim());
  if (!specMatch) return ERR_416;

  const [, startStr, endStr] = specMatch;
  if (!startStr && !endStr) return ERR_416;

  if (!startStr) {
    const suffix = Number(endStr);
    if (!isPosInt(suffix)) return ERR_416;
    return { start: Math.max(0, totalSize - suffix), end: totalSize - 1 };
  }

  const start = Number(startStr);
  const end = endStr ? Math.min(Number(endStr), totalSize - 1) : totalSize - 1;
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize || Number.isNaN(end) || start > end) {
    return ERR_416;
  }
  return { start, end };
}

export function createSliceStream(sourceStream, start, end) {
  const reader = sourceStream.getReader();
  let offset = 0;

  return new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            controller.close();
            return;
          }
          const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
          if (chunk.byteLength === 0) continue;

          const chunkStart = offset;
          const chunkEnd = offset + chunk.byteLength;
          offset = chunkEnd;
          if (chunkEnd <= start) continue;

          if (chunkStart > end) {
            await reader.cancel();
            controller.close();
            return;
          }
          controller.enqueue(chunk.subarray(Math.max(0, start - chunkStart), Math.min(chunk.byteLength, end - chunkStart + 1)));
          if (chunkEnd - 1 >= end) {
            await reader.cancel();
            controller.close();
          }
          return;
        }
      } catch (err) {
        await reader.cancel(err).catch(() => {});
        controller.error(err);
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

export function resolveTotalSize(pathname, upstream, mediaSizes = MEDIA_SIZES) {
  const rawLen = upstream.headers.get('content-length')?.trim();
  if (rawLen && /^\d+$/.test(rawLen)) {
    const parsedLen = Number(rawLen);
    if (isPosInt(parsedLen)) return parsedLen;
  }
  const manifestLen = mediaSizes[pathname];
  return isPosInt(manifestLen) ? manifestLen : NaN;
}

function resolveContentType(pathname, upstream) {
  const existing = upstream.headers.get('content-type');
  if (existing) return existing;
  if (pathname.endsWith('.mp4')) return 'video/mp4';
  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  return 'application/octet-stream';
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const upstream = await env.ASSETS.fetch(
      new Request(request.url, { method: request.method === 'HEAD' ? 'HEAD' : 'GET' })
    );
    if (upstream.status !== 200) return upstream;

    const { pathname } = new URL(request.url);
    const headers = new Headers({
      'content-type': resolveContentType(pathname, upstream),
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=86400',
    });
    const etag = upstream.headers.get('etag');
    if (etag) headers.set('etag', etag);

    const totalSize = resolveTotalSize(pathname, upstream);
    const knownSize = Number.isSafeInteger(totalSize);

    if (request.method === 'HEAD') {
      if (knownSize) headers.set('content-length', String(totalSize));
      return new Response(null, { status: 200, headers });
    }

    const rangeHeader = request.headers.get('range');
    const parsed = rangeHeader && knownSize ? parseByteRange(rangeHeader, totalSize) : null;
    if (!parsed) {
      if (knownSize) headers.set('content-length', String(totalSize));
      return new Response(upstream.body, { status: 200, headers });
    }

    if (parsed.error === 416) {
      await upstream.body?.cancel().catch(() => {});
      headers.set('content-range', `bytes */${totalSize}`);
      headers.set('content-length', '0');
      return new Response(null, { status: 416, headers });
    }

    const { start, end } = parsed;
    const sliceLen = end - start + 1;
    headers.set('content-range', `bytes ${start}-${end}/${totalSize}`);
    headers.set('content-length', String(sliceLen));

    let body = upstream.body ? createSliceStream(upstream.body, start, end) : null;
    if (body && typeof FixedLengthStream === 'function') {
      const fixed = new FixedLengthStream(sliceLen);
      ctx?.waitUntil?.(body.pipeTo(fixed.writable).catch(() => {}));
      body = fixed.readable;
    }
    return new Response(body, { status: 206, headers });
  },
};
