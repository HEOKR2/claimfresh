#!/usr/bin/env node
import { access, writeFile } from 'node:fs/promises';
import {
  addClaim, addUsage, checkRegistry, claimStatus, loadRegistry,
  renderReport, saveRegistry, slugify,
} from '../src/index.js';

const HELP = `Claimfresh — keep published claims fresh.

Usage:
  claimfresh init [--file claims.json]
  claimfresh add --statement "..." --source URL --expect "evidence text" [--expect "..."]
                 [--id slug] [--kind price|deadline|eligibility|terms|fact]
                 [--evidence "..."] [--valid-until YYYY-MM-DD] [--review-every-days N]
                 [--file claims.json]
  claimfresh usage --claim ID --title "..." [--type post|deck|page|video] [--url URL] [--file claims.json]
  claimfresh list [--file claims.json]
  claimfresh check [--file claims.json] [--no-save]  Re-fetch sources; exit 1 if anything expired/changed
  claimfresh report [--file claims.json] [--out report.md]
`;

function parseArgs(argv) {
  const flags = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true';
      if (flags[key] === undefined) flags[key] = value;
      else flags[key] = [].concat(flags[key], value);
    } else positional.push(arg);
  }
  return { flags, positional };
}

const fileOf = (flags) => flags.file ?? 'claims.json';

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { flags } = parseArgs(rest);

  if (!command || command === 'help' || flags.help) {
    console.log(HELP);
    return;
  }

  if (command === 'init') {
    const file = fileOf(flags);
    try {
      await access(file);
      console.error(`${file} already exists, not overwriting.`);
      process.exitCode = 1;
      return;
    } catch { /* create below */ }
    await saveRegistry(file, { version: 1, claims: [] });
    console.log(`Created ${file}. Add your first claim with: claimfresh add --statement "..." --source URL --expect "evidence"`);
    return;
  }

  const registry = await loadRegistry(fileOf(flags));

  if (command === 'add') {
    const claim = addClaim(registry, {
      id: flags.id ?? slugify(flags.statement),
      statement: flags.statement,
      kind: flags.kind ?? 'fact',
      source: {
        url: flags.source,
        evidence: flags.evidence,
        checkedAt: new Date().toISOString(),
      },
      expect: flags.expect === undefined ? [] : [].concat(flags.expect),
      validUntil: flags['valid-until'],
      reviewEveryDays: flags['review-every-days'] ? Number(flags['review-every-days']) : 30,
      usages: [],
    });
    await saveRegistry(fileOf(flags), registry);
    console.log(`Added ${claim.id} (${claimStatus(claim)})`);
    return;
  }

  if (command === 'usage') {
    const claim = addUsage(registry, flags.claim, {
      type: flags.type ?? 'post',
      title: flags.title,
      url: flags.url,
    });
    await saveRegistry(fileOf(flags), registry);
    console.log(`${claim.id} now has ${claim.usages.length} recorded usage(s).`);
    return;
  }

  if (command === 'list') {
    for (const claim of registry.claims) {
      console.log(`${claimStatus(claim).padEnd(12)} ${claim.id} — ${claim.statement}`);
    }
    if (!registry.claims.length) console.log('No claims yet.');
    return;
  }

  if (command === 'check') {
    const results = await checkRegistry(registry);
    if (!flags['no-save']) await saveRegistry(fileOf(flags), registry);
    let bad = 0;
    for (const claim of registry.claims) {
      const status = claimStatus(claim);
      if (status === 'expired' || status === 'changed') bad++;
      console.log(`${status.padEnd(12)} ${claim.id} — ${claim.lastCheck?.detail ?? ''}`);
    }
    console.log(`Checked ${results.length} claim(s); ${bad} need correction.`);
    if (bad) process.exitCode = 1;
    return;
  }

  if (command === 'report') {
    const report = renderReport(registry);
    if (flags.out) {
      await writeFile(flags.out, report, 'utf8');
      console.log(`Wrote ${flags.out}`);
    } else console.log(report);
    return;
  }

  console.error(`Unknown command: ${command}\n\n${HELP}`);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`claimfresh: ${err.message}`);
  process.exitCode = 1;
});
