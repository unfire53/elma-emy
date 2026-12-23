// Synthetic data only. No dependency on any local album or R2 account.
export function silentMp3(frames = 220) {
  // MPEG-1 Layer III, 128 kbps, 44.1 kHz, zeroed side information and main data.
  // Synthetic silence, suitable for testing browser decode and byte-range reads.
  const data = Buffer.alloc(frames * 417);
  for (let i = 0; i < frames; i++) {
    const offset = i * 417;
    data[offset] = 0xff;
    data[offset + 1] = 0xfb;
    data[offset + 2] = 0x90;
    data[offset + 3] = 0x00;
  }
  return data;
}
export function fakeR2(content = silentMp3()) {
  const calls = [];
  const metadata = {
    size: content.length, etag:'fixture', httpEtag:'"fixture"',
    uploaded:new Date('2026-12-01T00:00:00Z')
  };
  const has = key => /^(letters|elma)\/(0[1-9]|1[0-4])\.mp3$/.test(key);
  const bucket = {
    async head(key) {
      calls.push({method:'head', key});
      return has(key) ? {...metadata} : null;
    },
    async get(key, options = {}) {
      calls.push({method:'get', key, options});
      if (!has(key)) return null;
      if (options.onlyIf && options.onlyIf.etagMatches !== metadata.etag)
        return {...metadata};
      let bytes = content;
      if (options.range) {
        const {offset,length} = options.range;
        bytes = bytes.subarray(offset, offset + length);
      }
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(bytes));
          controller.close();
        }
      });
      return {...metadata, body:stream};
    },
    async list() { throw new Error('Object listing is forbidden'); },
    async put() { throw new Error('Object writing is forbidden'); }
  };
  return {bucket, calls, content};
}
