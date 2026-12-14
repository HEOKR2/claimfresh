// Claimfresh core: a registry of published claims, each bound to a source
// and to every place the claim was used. Re-checking a claim re-fetches its
// source and verifies the evidence strings are still there, so stale prices,
// deadlines, and eligibility rules surface together with the posts, decks,
// and product pages that need correcting.

import { readFile, writeFile } from 'node:fs/promises';

export const KINDS = ['price', 'deadline', 'eligibility', 'terms', 'fact'];
const DAY = 86400000;

export function normalizeText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToText(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
}

export function slugify(text) {
  const slug = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'claim';
}

export function validateClaim(claim) {
  const errors = [];
  if (!claim || typeof claim !== 'object') return ['claim must be an object'];
  if (!claim.id) errors.push('id is required');
  if (!claim.statement) errors.push('statement is required');
  if (claim.kind && !KINDS.includes(claim.kind)) {
    errors.push(`kind must be one of: ${KINDS.join(', ')}`);
  }
  if (!claim.source?.url) errors.push('source.url is required');
  else {
    try { new URL(claim.source.url); } catch { errors.push('source.url must be a valid URL'); }
  }
  if (!Array.isArray(claim.expect) || claim.expect.length === 0) {
    errors.push('expect must list at least one evidence string that should stay on the source page');
  }
  if (claim.validUntil && Number.isNaN(Date.parse(claim.validUntil))) {
    errors.push('validUntil must be an ISO date');
  }
  if (claim.usages && !Array.isArray(claim.usages)) errors.push('usages must be an array');
  return errors;
}

export function claimStatus(claim, now = new Date()) {
  const t = now.getTime();
  if (claim.validUntil && Date.parse(claim.validUntil) < t) return 'expired';
  const last = claim.lastCheck?.result;
  if (last === 'changed') return 'changed';
  if (last === 'unreachable') return 'unreachable';
  const checkedAt = claim.source?.checkedAt ? Date.parse(claim.source.checkedAt) : null;
  const reviewEveryMs = (claim.reviewEveryDays ?? 30) * DAY;
  if (!checkedAt || checkedAt + reviewEveryMs < t) return 'review-due';
  return 'verified';
}

export function daysUntil(date, now = new Date()) {
  if (!date) return null;
  return Math.ceil((Date.parse(date) - now.getTime()) / DAY);
}

export async function loadRegistry(file) {
  const raw = await readFile(file, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data.claims)) throw new Error(`${file}: expected { "claims": [...] }`);
  return data;
}

export async function saveRegistry(file, registry) {
  await writeFile(file, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
}

export function addClaim(registry, claim) {
  const errors = validateClaim(claim);
  if (errors.length) throw new Error(errors.join('; '));
  if (registry.claims.some((c) => c.id === claim.id)) {
    throw new Error(`claim id already exists: ${claim.id}`);
  }
  const stored = {
    kind: 'fact',
    reviewEveryDays: 30,
    usages: [],
    checks: [],
    ...claim,
  };
  registry.claims.push(stored);
  return stored;
}

export function addUsage(registry, claimId, usage) {
  const claim = registry.claims.find((c) => c.id === claimId);
  if (!claim) throw new Error(`unknown claim: ${claimId}`);
  if (!usage?.title && !usage?.url) throw new Error('usage needs a title or a url');
  claim.usages = claim.usages ?? [];
  claim.usages.push({ type: 'post', ...usage });
  return claim;
}

export async function checkClaim(claim, { fetchImpl = fetch, timeoutMs = 20000, now = new Date() } = {}) {
  const at = now.toISOString();
  let result;
  let detail;
  try {
    const res = await fetchImpl(claim.source.url, {
      headers: { 'User-Agent': 'Claimfresh/0.1 (+https://github.com)', Accept: 'text/html,application/json,text/plain' },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'follow',
    });
    if (!res.ok) {
      result = 'unreachable';
      detail = `HTTP ${res.status}`;
    } else {
      const text = normalizeText(htmlToText(await res.text()));
      const missing = (claim.expect ?? []).filter((e) => !text.includes(normalizeText(e)));
      if (missing.length) {
        result = 'changed';
        detail = `evidence no longer on source page: ${missing.map((m) => JSON.stringify(m)).join(', ')}`;
      } else {
        result = 'verified';
        detail = 'all evidence strings still present';
      }
    }
  } catch (err) {
    result = 'unreachable';
    detail = String(err?.message ?? err);
  }
  claim.lastCheck = { at, result, detail };
  claim.checks = [...(claim.checks ?? []), claim.lastCheck].slice(-20);
  if (result === 'verified') claim.source.checkedAt = at;
  return claim.lastCheck;
}

export async function checkRegistry(registry, options = {}) {
  const results = [];
  for (const claim of registry.claims) {
    results.push({ id: claim.id, ...(await checkClaim(claim, options)) });
  }
  return results;
}

const STATUS_ORDER = ['expired', 'changed', 'unreachable', 'review-due', 'verified'];
const STATUS_LABEL = {
  expired: 'Expired — correct or remove everywhere it was used',
  changed: 'Changed — source no longer supports the claim',
  unreachable: 'Unreachable — source could not be fetched (not proof the claim is false)',
  'review-due': 'Review due — evidence is getting old',
  verified: 'Verified',
};

export function correctionDraft(claim) {
  return `更正：先前「${claim.statement}」的資訊已變更或過期，請以最新公告為準：${claim.source.url}`;
}

export function renderReport(registry, now = new Date()) {
  const lines = [`# Claimfresh report — ${now.toISOString().slice(0, 10)}`, ''];
  const byStatus = new Map(STATUS_ORDER.map((s) => [s, []]));
  for (const claim of registry.claims) byStatus.get(claimStatus(claim, now)).push(claim);
  const counts = STATUS_ORDER.map((s) => `${s}: ${byStatus.get(s).length}`).join(' · ');
  lines.push(counts, '');
  for (const status of STATUS_ORDER) {
    const claims = byStatus.get(status);
    if (!claims.length) continue;
    lines.push(`## ${STATUS_LABEL[status]}`, '');
    for (const claim of claims) {
      lines.push(`### ${claim.id} — ${claim.statement}`);
      lines.push(`- Kind: ${claim.kind ?? 'fact'}`);
      lines.push(`- Source: ${claim.source.url}`);
      if (claim.source.evidence) lines.push(`- Evidence: ${claim.source.evidence}`);
      if (claim.source.checkedAt) lines.push(`- Last verified: ${claim.source.checkedAt.slice(0, 10)}`);
      if (claim.validUntil) {
        const d = daysUntil(claim.validUntil, now);
        lines.push(`- Valid until: ${claim.validUntil.slice(0, 10)} (${d < 0 ? `${-d} days ago` : `${d} days left`})`);
      }
      if (claim.lastCheck?.detail) lines.push(`- Last check: ${claim.lastCheck.result} — ${claim.lastCheck.detail}`);
      if (claim.usages?.length) {
        lines.push('- Used in:');
        for (const u of claim.usages) {
          lines.push(`  - [${u.type ?? 'post'}] ${u.title ?? ''}${u.url ? ` — ${u.url}` : ''}`);
        }
      } else {
        lines.push('- Used in: (nowhere recorded yet)');
      }
      if (status === 'expired' || status === 'changed') {
        lines.push(`- Correction draft: ${correctionDraft(claim)}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}
