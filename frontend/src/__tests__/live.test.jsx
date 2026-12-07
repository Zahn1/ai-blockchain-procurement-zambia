// Live updates (lib/live.js): reading the server's event stream.
import { describe, expect, test } from 'vitest';
import { readEvents } from '../lib/live.js';

const streamOf = (...chunks) => new ReadableStream({
  start(c) { for (const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk)); c.close(); },
});

describe('reading the live update stream', () => {
  test('each change message calls back once; keep-alive lines and the retry setting do not', async () => {
    let n = 0;
    await readEvents(streamOf('retry: 5000\n\n', ': keep-alive\n\n', 'event: change\ndata: {}\n\n', 'event: change\ndata: {}\n\n'), () => { n += 1; });
    expect(n).toBe(2);
  });

  test('a message split across pieces of the stream still counts once', async () => {
    let n = 0;
    await readEvents(streamOf('event: cha', 'nge\nda', 'ta: {}\n', '\n'), () => { n += 1; });
    expect(n).toBe(1);
  });

  test('other kinds of message are ignored', async () => {
    let n = 0;
    await readEvents(streamOf('event: something-else\ndata: {}\n\n'), () => { n += 1; });
    expect(n).toBe(0);
  });
});

describe('noticing whether the stream gets through', () => {
  test('anything arriving, even a keep-alive line, counts as the stream working', async () => {
    let data = 0;
    await readEvents(streamOf('retry: 5000\n\n', ': keep-alive\n\n'), () => {}, () => { data += 1; });
    expect(data).toBe(2);
  });
});
