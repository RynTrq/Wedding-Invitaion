'use strict';

// Decode a short run of samples once, then keep it around for nearby seeks.
const phoneFrames = (() => {
  let manifest;
  let generation = 0;
  const clips = new Map();
  const cache = new Map();
  const limit = 3;
  const blockSize = 10;
  const blocks = new Map();

  async function clipFor(url) {
    const name = new URL(url).pathname.split('/').pop();
    if (!clips.has(url)) {
      manifest ??= fetch('assets/phone-frames.json?v=1').then(response => {
        if (!response.ok) throw new Error('Frame index unavailable');
        return response.json();
      });
      clips.set(url, manifest.then(async entries => {
        const [codec, description, groups] = entries[name];
        const config = {codec, description: Uint8Array.from(description),
          hardwareAcceleration: 'prefer-hardware', optimizeForLatency: true};
        if (!(await VideoDecoder.isConfigSupported(config)).supported) {
          throw new Error('Video decoder unavailable');
        }
        const byFrame = [];
        groups.forEach((group, number) => {
          for (const sample of group[2]) byFrame[sample[2]] = number;
        });
        return {config, groups, byFrame};
      }));
    }
    return clips.get(url);
  }

  function blockFor(url, clip, number) {
    const first = Math.floor(number / blockSize) * blockSize;
    const key = `${url}#${first}`;
    let bytes = blocks.get(key);
    blocks.delete(key);
    if (!bytes) {
      const start = clip.groups[first][0];
      const end = clip.groups[Math.min(first + blockSize, clip.groups.length) - 1][1];
      bytes = fetch(url, {headers: {Range: `bytes=${start}-${end}`}}).then(async response => {
        if (response.status !== 206) {
          await response.body?.cancel();
          throw new Error('Video range unavailable');
        }
        const data = new Uint8Array(await response.arrayBuffer());
        if (data.length !== end - start + 1) throw new Error('Video range incomplete');
        return {start, data};
      });
      bytes.catch(() => { if (blocks.get(key) === bytes) blocks.delete(key); });
    }
    blocks.set(key, bytes);
    while (blocks.size > 3) blocks.delete(blocks.keys().next().value);
    return bytes;
  }

  async function decode(url, clip, number, signal) {
    const [start, end, samples] = clip.groups[number];
    const block = await blockFor(url, clip, number);
    if (signal.aborted) throw new Error('Frame request replaced');
    const bytes = block.data.subarray(start - block.start, end - block.start + 1);

    const frames = new Map();
    let failure;
    const decoder = new VideoDecoder({
      output: frame => frames.set(frame.timestamp, frame),
      error: error => { failure = error; }
    });
    try {
      decoder.configure(clip.config);
      for (const [offset, size, frame, key] of samples) {
        decoder.decode(new EncodedVideoChunk({
          type: key ? 'key' : 'delta',
          timestamp: frame * 20000,
          duration: 20000,
          data: bytes.subarray(offset, offset + size)
        }));
      }
      await decoder.flush();
      if (failure) throw failure;
      return frames;
    } catch (error) {
      for (const frame of frames.values()) frame.close();
      throw error;
    } finally {
      if (decoder.state !== 'closed') decoder.close();
    }
  }

  function remove(key) {
    const entry = cache.get(key);
    cache.delete(key);
    entry.controller.abort();
    entry.promise.then(frames => {
      for (const frame of frames.values()) frame.close();
    }).catch(() => {});
  }

  function groupFor(url, clip, number) {
    const key = `${url}#${number}`;
    let entry = cache.get(key);
    if (entry) cache.delete(key);
    else {
      const controller = new AbortController();
      entry = {controller, promise: decode(url, clip, number, controller.signal)};
      entry.promise.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
    }
    cache.set(key, entry);
    while (cache.size > limit) remove(cache.keys().next().value);
    return entry.promise;
  }

  async function get(url, index, direction) {
    const ticket = generation;
    const clip = await clipFor(url);
    if (ticket !== generation) return null;
    const number = clip.byFrame[index];
    const frames = await groupFor(url, clip, number);
    if (ticket !== generation) return null;
    const frame = frames.get(index * 20000);
    if (!frame) throw new Error('Frame missing after decoding');
    const upcoming = clip.byFrame[index + direction * 40];
    if (upcoming !== undefined && Math.floor(upcoming / blockSize) !== Math.floor(number / blockSize)) {
      blockFor(url, clip, upcoming).catch(() => {});
    }
    const next = clip.byFrame[index + direction * 7];
    if (next !== undefined && next !== number) groupFor(url, clip, next).catch(() => {});
    return frame;
  }

  return {
    get,
    clear() {
      generation++;
      for (const key of cache.keys()) remove(key);
    }
  };
})();
