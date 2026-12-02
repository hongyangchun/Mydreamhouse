/**
 * Cloudflare Worker handling HTTP byte-range streaming for static `/media/*` assets
 * so HTML5 video scrubbing and Safari `Range: bytes=0-1` probes receive proper `206` responses.
 */
import { MEDIA_SIZES } from './mediaManifest.js';

/**
 * Parse a single HTTP `Range: bytes=...` header against a known total byte length.
 * @param {string | null} rangeHeader
 * @param {number} totalSize
 * @returns {null | { error: 416 } | { start: number, end: number }}
 */
export function parseByteRange(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const trimmed = rangeHeader.trim();
  if (!trimmed) return null;

  if (!Number.isSafeInteger(totalSize) || totalSize <= 0) {
    return { error: 416 };
  }

  const unitMatch = /^bytes=(.+)$/i.exec(trimmed);
  if (!unitMatch || unitMatch[1].includes(',')) {
    return { error: 416 };
  }

  const specMatch = /^(\d*)-(\d*)$/.exec(unitMatch[1].trim());
  if (!specMatch) return { error: 416 };

  const [, startStr, endStr] = specMatch;
  if (!startStr && !endStr) return { error: 416 };

  if (!startStr) {
    const suffix = Number(endStr);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return { error: 416 };
    return { start: Math.max(0, totalSize - suffix), end: totalSize - 1 };
  }

  const start = Number(startStr);
  const end = endStr ? Math.min(Number(endStr), totalSize - 1) : totalSize - 1;
  if (!Number.isSafeInteger(start) || start < 0 || start >= totalSize || Number.isNaN(end) || start > end) {
    return { error: 416 };
  }

  return { start, end };
}

/**
 * Create an O(1)-memory ReadableStream emitting `[start, end]` inclusive bytes from `sourceStream`.
 * Cancels the upstream reader immediately once byte `end` has been delivered.
 * @param {ReadableStream<Uint8Array>} sourceStream
 * @param {number} start
 * @param {number} end
 * @returns {ReadableStream<Uint8Array>}
 */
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

          const sliceStart = Math.max(0, start - chunkStart);
          const sliceEnd = Math.min(chunk.byteLength, end - chunkStart + 1);
          controller.enqueue(chunk.subarray(sliceStart, sliceEnd));

          if (chunkEnd - 1 >= end) {
            await reader.cancel();
            controller.close();
            return;
          }
          return;
        }
      } catch (err) {
        await reader.cancel(err).catch(() => {});
        controller.error(err);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * Resolve total asset byte length from upstream headers or build-verified manifest.
 * Real Cloudflare `env.ASSETS.fetch()` omits `content-length` on upstream responses.
 * @param {string} pathname
 * @param {Response} upstream
 * @param {Record<string, number>} mediaSizes
 * @returns {number}
 */
export function resolveTotalSize(pathname, upstream, mediaSizes = MEDIA_SIZES) {
  const rawLen = upstream.headers.get('content-length');
  if (rawLen && /^\d+$/.test(rawLen.trim())) {
    const parsedLen = Number(rawLen);
    if (Number.isSafeInteger(parsedLen) && parsedLen > 0) return parsedLen;
  }
  const manifestLen = mediaSizes[pathname];
  return Number.isSafeInteger(manifestLen) && manifestLen > 0 ? manifestLen : NaN;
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
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });
    }

    const upstream = await env.ASSETS.fetch(
      new Request(request.url, { method: request.method === 'HEAD' ? 'HEAD' : 'GET' })
    );
    if (upstream.status !== 200) return upstream;

    const url = new URL(request.url);
    const headers = new Headers();
    headers.set('content-type', resolveContentType(url.pathname, upstream));
    headers.set('accept-ranges', 'bytes');
    headers.set('cache-control', 'public, max-age=86400');
    const etag = upstream.headers.get('etag');
    if (etag) headers.set('etag', etag);

    const totalSize = resolveTotalSize(url.pathname, upstream);

    if (request.method === 'HEAD') {
      if (Number.isSafeInteger(totalSize)) headers.set('content-length', String(totalSize));
      return new Response(null, { status: 200, headers });
    }

    const rangeHeader = request.headers.get('range');
    if (!rangeHeader || !Number.isSafeInteger(totalSize)) {
      if (Number.isSafeInteger(totalSize)) headers.set('content-length', String(totalSize));
      return new Response(upstream.body, { status: 200, headers });
    }

    const parsed = parseByteRange(rangeHeader, totalSize);
    if (parsed && parsed.error === 416) {
      await upstream.body?.cancel().catch(() => {});
      headers.set('content-range', `bytes */${totalSize}`);
      headers.set('content-length', '0');
      return new Response(null, { status: 416, headers });
    }

    if (!parsed) {
      headers.set('content-length', String(totalSize));
      return new Response(upstream.body, { status: 200, headers });
    }

    const { start, end } = parsed;
    const sliceLen = end - start + 1;
    headers.set('content-range', `bytes ${start}-${end}/${totalSize}`);
    headers.set('content-length', String(sliceLen));

    let body = upstream.body ? createSliceStream(upstream.body, start, end) : null;
    if (body && typeof FixedLengthStream === 'function') {
      const fixed = new FixedLengthStream(sliceLen);
      const pump = body.pipeTo(fixed.writable).catch(() => {});
      ctx?.waitUntil?.(pump);
      body = fixed.readable;
    }
    return new Response(body, { status: 206, headers });
  },
};
