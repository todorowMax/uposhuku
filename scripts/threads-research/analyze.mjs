import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// RFC 4180-style fields, including escaped quotes and embedded newlines.
const csvCharacter = (state, c, next) => {
  if (state.quoted) {
    if (c === '"' && next === '"') { state.field += '"'; return true; }
    if (c === '"') { state.quoted = false; state.closedQuote = true; }
    else state.field += c;
    return false;
  }
  if (c === '"' && state.field === '' && !state.closedQuote) { state.quoted = true; return false; }
  if (c === ',' || c === '\n' || c === '\r') {
    state.row.push(state.field); state.field = ''; state.closedQuote = false;
    if (c === ',') return false;
    state.rows.push(state.row);
    state.row = [];
    return c === '\r' && next === '\n';
  }
  if (state.closedQuote || c === '"') throw new Error('Invalid CSV quoting');
  state.field += c;
  return false;
};

export const parseCsv = (input) => {
  const state = { rows: [], row: [], field: '', quoted: false, closedQuote: false };
  input = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i++) {
    if (csvCharacter(state, input[i], input[i + 1])) i++;
  }
  if (state.quoted) throw new Error('Unclosed CSV quote');
  if (state.field !== '' || state.row.length) { state.row.push(state.field); state.rows.push(state.row); }
  state.rows = state.rows.filter((row) => row.some((cell) => cell !== ''));
  if (!state.rows.length) return [];
  const headers = state.rows.shift().map((header) => header.trim());
  if (new Set(headers).size !== headers.length || headers.some((h) => !h)) throw new Error('Invalid CSV headers');
  return state.rows.map((cells, i) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${i + 2} has wrong field count`);
    return Object.fromEntries(headers.map((h, j) => [h, cells[j]]));
  });
};

const postUrl = (value) => {
  try {
    const url = new URL(String(value));
    if (url.protocol !== 'https:' || !['threads.net', 'www.threads.net', 'threads.com', 'www.threads.com'].includes(url.hostname)) return null;
    const match = url.pathname.match(/^\/@[^/]+\/post\/([A-Za-z0-9_-]+)\/?$/);
    if (!match) return null;
    return { key: match[1], url: `https://www.threads.net${url.pathname.replace(/\/$/, '')}` };
  } catch { return null; }
}

const count = (value) => {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : null;
}

const ageDays = (published, observed) => {
  if (!published || !observed) return null;
  const p = Date.parse(published), o = Date.parse(observed);
  return Number.isFinite(p) && Number.isFinite(o) && o >= p ? Math.floor((o - p) / 86400000) : null;
}

const ageBucket = (age) => {
  if (age === null) return null;
  if (age < 2) return '0–1 days';
  if (age <= 7) return '2–7 days';
  if (age <= 30) return '8–30 days';
  return '31+ days';
}

export const analyze = (rows) => {
  if (!Array.isArray(rows)) throw new Error('Input must be an array of objects');
  const posts = [], duplicates = [], rejected = [], seen = new Set();
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) { rejected.push({ row: i + 1, reason: 'not an object' }); return; }
    const link = postUrl(row.url);
    if (!link) { rejected.push({ row: i + 1, reason: 'invalid Threads post URL' }); return; }
    if (seen.has(link.key)) { duplicates.push({ row: i + 1, url: link.url }); return; }
    seen.add(link.key);
    const age = ageDays(row.published_at, row.observed_at);
    const issues = [];
    for (const key of ['replies', 'likes', 'reposts', 'quotes', 'views']) {
      if (row[key] !== undefined && String(row[key] ?? '').trim() && count(row[key]) === null) issues.push(`invalid ${key}`);
    }
    if (age === null) issues.push('missing or invalid publication/observation date');
    if (!String(row.topic ?? '').trim()) issues.push('missing topic');
    posts.push({ ...row, url: link.url, topic: String(row.topic ?? '').trim(),
      replies: count(row.replies), likes: count(row.likes), reposts: count(row.reposts),
      quotes: count(row.quotes), views: count(row.views), age_days: age, age_bucket: ageBucket(age), issues });
  });
  const buckets = new Map();
  for (const post of posts) {
    if (!post.topic || post.age_bucket === null) continue;
    const key = JSON.stringify([post.topic.toLocaleLowerCase('uk'), post.age_bucket]);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(post);
  }
  const groups = [...buckets.values()].map((items) => {
    const replies = items.map((p) => p.replies).filter((n) => n !== null).sort((a, b) => a - b);
    const mid = Math.floor(replies.length / 2);
    const median = replies.length ? (replies.length % 2 ? replies[mid] : (replies[mid - 1] + replies[mid]) / 2) : null;
    return { topic: items[0].topic, age_bucket: items[0].age_bucket, total: items.length,
      with_replies: replies.length, missing_replies: items.length - replies.length, median_replies: median,
      posts_by_replies: items.filter((p) => p.replies !== null).sort((a, b) => b.replies - a.replies)
        .map((p) => ({ url: p.url, replies: p.replies })) };
  });
  return { input_rows: rows.length, posts, duplicates, rejected, groups };
}

const main = async () => {
  const filename = process.argv[2];
  if (!filename || !/\.(csv|json)$/i.test(filename)) throw new Error('Usage: node scripts/threads-research/analyze.mjs <file.csv|file.json>');
  const content = await readFile(filename, 'utf8');
  const rows = /\.csv$/i.test(filename) ? parseCsv(content) : JSON.parse(content.replace(/^\uFEFF/, ''));
  process.stdout.write(`${JSON.stringify(analyze(rows), null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
