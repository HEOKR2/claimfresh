---
name: claimfresh
description: Register every published price, deadline, eligibility, and terms claim with its source evidence and everywhere it was used, then re-check sources before claims go stale. Use when publishing affiliate posts, deal lists, product pages, decks, or any content whose facts expire, and when asked whether previously published information is still true.
---

# Claimfresh — keep published claims fresh

Facts you publish rot: prices change, offers expire, eligibility rules move. Claimfresh keeps a registry (`claims.json`) binding each claim to its source evidence and every place it was used, so a change surfaces together with the posts and pages that need correcting.

## When you publish a checkable claim

1. Verify it at the primary source first. Never register a claim you have not checked.
2. Register it:
   ```sh
   claimfresh add --statement "Widget costs NT$709" --kind price \
     --source https://example.com/widget --expect "NT$709" \
     --valid-until 2026-12-25 --evidence "price shown on product page"
   ```
   - `--expect` strings must literally appear on the source page; they are what re-checks look for.
   - `--valid-until` is the hard expiry (offer end, deadline). Omit only for claims with no known end.
   - `--kind`: price, deadline, eligibility, terms, or fact.
3. Record where it was used:
   ```sh
   claimfresh usage --claim <id> --type post --title "..." --url https://...
   ```

## Before reusing or repeating an old claim

Run `claimfresh check`. It re-fetches every source:

- `verified` — evidence still on the source page; safe to repeat.
- `changed` — evidence gone; do not repeat until re-verified at the source.
- `expired` — past its valid-until date; correct or remove everywhere it was used.
- `unreachable` — source could not be fetched. This is not proof the claim is false; say it is unverified, never present it as current fact.
- `review-due` — evidence is old; re-check before publishing again.

## Reporting

`claimfresh report` produces a markdown report grouped by status, listing affected usages and a correction draft for expired/changed claims. When a claim you published turns out stale, proactively draft the correction for each recorded usage; do not silently let the old claim stand.

## Rules

- Never invent usage numbers, stars, downloads, or eligibility to make a claim look stronger.
- A search snippet is a lead, not evidence; register claims against primary sources.
- If the source and the claim disagree, the source wins and the claim gets corrected, not defended.
