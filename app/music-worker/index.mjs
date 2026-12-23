// Cloudflare Worker: public playback, not a DRM or an authentication service.
// R2 is private; this is the only read interface. Do not enable it without streaming rights.
const trackPath = /^\/__desk_music\/(letters|elma)\/(0[1-9]|1[0-4])\.mp3$/;
const methods = 'GET, HEAD, OPTIONS';
function configuredOrigins(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const origins = new Set();
  for (const value of raw.split(',').map(s => s.trim())) {
    try {
      const url = new URL(value);
      const loopback = ['127.0.0.1','localhost','[::1]'].includes(url.hostname);
      if (url.origin !== value || url.username || url.password ||
          (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) return null;
      origins.add(url.origin);
    } catch { return null; }
  }
  return origins;
}
function headersFor(origin = null) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Vary': 'Origin, Referer'
  });
  if (origin) {
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Expose-Headers', 'Accept-Ranges, Content-Length, Content-Range, ETag');
  }
  return headers;
}
function response(request, status, message, headers) {
  if (message) headers.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(request.method === 'HEAD' || status === 204 ? null : message, { status, headers });
}
function normalizeRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match || !size || !(match[1] || match[2])) return null;
  let start, end;
  if (!match[1]) {
    const count = Number(match[2]);
    if (!Number.isSafeInteger(count) || count <= 0) return null;
    start = Math.max(0, size - count); end = size - 1;
  } else {
    start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || start >= size || start > end) return null;
    end = Math.min(end, size - 1);
  }
  return { offset: start, length: end - start + 1 };
}
function audioHeaders(headers, object, length) {
  headers.set('Content-Type', 'audio/mpeg');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Length', String(length));
  if (object.httpEtag) headers.set('ETag', object.httpEtag);
  if (object.uploaded instanceof Date && Number.isFinite(object.uploaded.getTime()))
    headers.set('Last-Modified', object.uploaded.toUTCString());
  return headers;
}
export default {
  async fetch(request, env) {
    const blank = headersFor();
    const origins = configuredOrigins(env.AUDIO_ALLOWED_ORIGINS);
    if (env.AUDIO_PUBLIC_ENABLED !== 'true' || !origins ||
        !env.AUDIO_BUCKET?.get || !env.AUDIO_BUCKET?.head || !env.AUDIO_RATE_LIMITER?.limit)
      return response(request, 503, 'Audio unavailable', blank);
    let match;
    const url = new URL(request.url);
    if (url.search || !(match = trackPath.exec(url.pathname)))
      return response(request, 404, 'Not found', blank);
    const origin = request.headers.get('Origin');
    if (!origin || !origins.has(origin))
      return response(request, 403, 'Forbidden', blank);
    const headers = headersFor(origin);
    const referer = request.headers.get('Referer');
    // OPTIONS carries no audio and may omit Referer. All real reads require both.
    if (request.method !== 'OPTIONS' || referer) {
      try {
        if (!referer || new URL(referer).origin !== origin)
          return response(request, 403, 'Forbidden', blank);
      } catch { return response(request, 403, 'Forbidden', blank); }
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
      headers.set('Allow', methods);
      return response(request, 405, 'Method not allowed', headers);
    }
    // Approximate rate limit per Cloudflare location and client IP.
    try {
      const rate = await env.AUDIO_RATE_LIMITER.limit({
        key: request.headers.get('CF-Connecting-IP') || 'unknown-client'
      });
      if (!rate.success) {
        headers.set('Retry-After', '60');
        return response(request, 429, 'Too many requests', headers);
      }
    } catch { return response(request, 503, 'Audio unavailable', headers); }
    if (request.method === 'OPTIONS') {
      const want = request.headers.get('Access-Control-Request-Method');
      const requested = (request.headers.get('Access-Control-Request-Headers') || '')
        .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
      if (!['GET', 'HEAD'].includes(want) || requested.some(h => !['range', 'if-range'].includes(h)))
        return response(request, 403, 'Forbidden', blank);
      headers.set('Access-Control-Allow-Methods', methods);
      headers.set('Access-Control-Allow-Headers', 'Range, If-Range');
      headers.set('Access-Control-Max-Age', '300');
      headers.set('Vary', 'Origin, Referer, Access-Control-Request-Method, Access-Control-Request-Headers');
      return response(request, 204, null, headers);
    }
    // Exactly two albums, 14 numbered tracks each; no wildcard or bucket listing.
    const key = match[1] + '/' + match[2] + '.mp3';
    const bucket = env.AUDIO_BUCKET;
    try {
      if (request.method === 'HEAD') {
        const object = await bucket.head(key);
        if (!object) return response(request, 404, 'Not found', headers);
        return new Response(null, { status: 200, headers: audioHeaders(headers, object, object.size) });
      }
      const rangeHeader = request.headers.get('Range');
      if (rangeHeader) {
        const meta = await bucket.head(key);
        if (!meta) return response(request, 404, 'Not found', headers);
        const ifRange = request.headers.get('If-Range');
        const lastModified = meta.uploaded instanceof Date && Number.isFinite(meta.uploaded.getTime())
          ? meta.uploaded.toUTCString() : null;
        // An old If-Range validator means send the current complete object.
        if (!ifRange || ifRange === meta.httpEtag || ifRange === lastModified) {
          const range = normalizeRange(rangeHeader, meta.size);
          if (!range) {
            headers.set('Content-Range', 'bytes */' + meta.size);
            headers.set('Accept-Ranges', 'bytes');
            return response(request, 416, 'Range not satisfiable', headers);
          }
          const options = { range };
          if (meta.etag) options.onlyIf = { etagMatches: meta.etag };
          const object = await bucket.get(key, options);
          if (!object) return response(request, 404, 'Not found', headers);
          if (!object.body || object.size !== meta.size) {
            if (object.body) await object.body.cancel().catch(() => {});
            return response(request, 503, 'Audio unavailable', headers);
          }
          headers.set('Content-Range', 'bytes ' + range.offset + '-' +
            (range.offset + range.length - 1) + '/' + meta.size);
          return new Response(object.body, { status: 206, headers: audioHeaders(headers, object, range.length) });
        }
      }
      const object = await bucket.get(key);
      if (!object) return response(request, 404, 'Not found', headers);
      if (!object.body) return response(request, 503, 'Audio unavailable', headers);
      return new Response(object.body, { status: 200, headers: audioHeaders(headers, object, object.size) });
    } catch {
      return response(request, 503, 'Audio unavailable', headers);
    }
  }
};
