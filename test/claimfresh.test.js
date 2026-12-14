import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  addClaim, addUsage, checkClaim, claimStatus, htmlToText,
  normalizeText, renderReport, validateClaim,
} from '../src/index.js';

const now = new Date('2026-12-14T00:00:00Z');

function baseClaim(overrides = {}) {
  return {
    id: 'demo-price',
    statement: 'Widget costs NT$709',
    kind: 'price',
    source: { url: 'https://example.com/widget', evidence: 'NT$709', checkedAt: '2026-12-14T00:00:00Z' },
    expect: ['NT$709'],
    validUntil: '2026-12-25',
    reviewEveryDays: 7,
    usages: [{ type: 'post', title: 'Christmas gift list', url: 'https://example.com/post/1' }],
    ...overrides,
  };
}

test('validateClaim requires source and evidence strings', () => {
  assert.deepEqual(validateClaim(baseClaim()), []);
  assert.ok(validateClaim({ id: 'x', statement: 'y' }).length >= 2);
  assert.ok(validateClaim(baseClaim({ kind: 'nope' })).some((e) => e.includes('kind')));
});

test('claimStatus: verified, review-due, expired, changed', () => {
  assert.equal(claimStatus(baseClaim(), now), 'verified');
  assert.equal(
    claimStatus(baseClaim({ source: { url: 'https://e.com', checkedAt: '2026-11-01T00:00:00Z' } }), now),
    'review-due',
  );
  assert.equal(claimStatus(baseClaim({ validUntil: '2026-12-01' }), now), 'expired');
  assert.equal(
    claimStatus(baseClaim({ lastCheck: { result: 'changed' } }), now),
    'changed',
  );
});

test('htmlToText + normalizeText handle entities and tags', () => {
  const text = normalizeText(htmlToText('<p>Price &amp; tax: <b>NT$709</b></p><script>ignore()</script>'));
  assert.equal(text, 'price & tax: nt$709');
});

test('addClaim rejects duplicates; addUsage binds claim to publication', () => {
  const registry = { version: 1, claims: [] };
  addClaim(registry, baseClaim());
  assert.throws(() => addClaim(registry, baseClaim()), /already exists/);
  addUsage(registry, 'demo-price', { type: 'video', title: 'Short video v2' });
  assert.equal(registry.claims[0].usages.length, 2);
});

test('checkClaim verifies, then flags changed when evidence disappears', async () => {
  let body = '<html><body>Now NT$709 only</body></html>';
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, r));
  const { port } = server.address();
  try {
    const claim = baseClaim({ source: { url: `http://127.0.0.1:${port}/`, checkedAt: '2026-12-01T00:00:00Z' } });
    const ok = await checkClaim(claim, { now });
    assert.equal(ok.result, 'verified');
    assert.equal(claim.source.checkedAt, now.toISOString());

    body = '<html><body>Now NT$899 only</body></html>';
    const changed = await checkClaim(claim, { now });
    assert.equal(changed.result, 'changed');
    assert.equal(claimStatus(claim, now), 'changed');
  } finally {
    server.close();
  }
});

test('checkClaim reports unreachable instead of calling the claim false', async () => {
  const claim = baseClaim();
  const result = await checkClaim(claim, {
    now,
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(result.result, 'unreachable');
  assert.equal(claimStatus(claim, now), 'unreachable');
});

test('report lists usages and drafts a correction for expired claims', () => {
  const registry = { version: 1, claims: [baseClaim({ validUntil: '2026-12-01' })] };
  const report = renderReport(registry, now);
  assert.match(report, /expired: 1/);
  assert.match(report, /Christmas gift list/);
  assert.match(report, /Correction draft: 更正/);
});
