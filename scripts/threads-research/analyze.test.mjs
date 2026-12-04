import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, parseCsv } from './analyze.mjs';

test('CSV accepts quoted commas and newlines', () => {
  assert.deepEqual(parseCsv('url,topic,first_line\nhttps://www.threads.net/@a/post/abc,dev,"Hello,\nworld"\n'), [
    { url: 'https://www.threads.net/@a/post/abc', topic: 'dev', first_line: 'Hello,\nworld' },
  ]);
});

test('deduplicates posts, preserves missing metrics, and compares same topic and age only', () => {
  const result = analyze([
    { url: 'https://www.threads.net/@a/post/abc?x=1', topic: 'dev', published_at: '2026-11-30', observed_at: '2026-12-03', replies: '0' },
    { url: 'https://www.threads.net/@a/post/abc', topic: 'dev', published_at: '2026-11-30', observed_at: '2026-12-03', replies: '4' },
    { url: 'https://www.threads.net/@b/post/def', topic: 'dev', published_at: '2026-11-30', observed_at: '2026-12-03', replies: '8' },
    { url: 'https://www.threads.net/@c/post/ghi', topic: 'dev', published_at: '2026-11-30', observed_at: '2026-12-03', replies: '' },
    { url: 'https://www.threads.net/@d/post/jkl', topic: 'other', published_at: '2026-11-30', observed_at: '2026-12-03', replies: '30' },
    { url: 'https://www.threads.net/@e/post/mno', topic: 'dev', published_at: '2026-11-01', observed_at: '2026-12-03', replies: '40' },
  ]);
  assert.equal(result.duplicates.length, 1);
  assert.equal(result.posts[0].replies, 0);
  assert.equal(result.posts[2].replies, null);
  const group = result.groups.find((g) => g.topic === 'dev' && g.age_bucket === '2–7 days');
  assert.equal(group.with_replies, 2);
  assert.equal(group.median_replies, 4);
  assert.equal(group.missing_replies, 1);
});

test('rejects invalid URLs and does not compare unknown ages', () => {
  const result = analyze([
    { url: 'https://example.com/post/abc', topic: 'dev', replies: 5 },
    { url: 'https://www.threads.net/@a/post/abc', topic: 'dev', replies: 5 },
  ]);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.groups.length, 0);
  assert.equal(result.posts[0].age_days, null);
});
