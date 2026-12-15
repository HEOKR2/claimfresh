# Claimfresh

**Keep published claims fresh.** Every price, deadline, and eligibility rule you publish starts rotting the moment it goes out. Claimfresh binds each claim to its source *and* to everywhere you used it — posts, decks, product pages, videos — then re-checks the source on a schedule. When the price changes, the offer expires, or the terms move, you get one report listing exactly which publications need correcting, with a correction draft ready to paste.

Built for affiliate creators, newsletter writers, docs maintainers, and AI agents that publish facts on someone's behalf.

## Why not a page-change monitor?

Change monitors tell you a page changed. They don't know which of your posts quoted the old price. Claimfresh keeps the graph that matters:

```
claim ──▶ source (evidence strings that must stay true)
  │
  └──▶ usages (every post / deck / page / video that repeats it)
```

A claim is `verified`, `review-due`, `changed`, `expired`, or `unreachable` — and "unreachable" is never reported as "false".

## Install as an agent skill

For Claude Code, Codex, OpenCode, and other agents that read `SKILL.md`:

```sh
npx skills add HEOKR2/claimfresh --skill claimfresh
```

The skill teaches your agent to register every price, deadline, and eligibility claim it publishes, bind it to the posts/pages that repeat it, re-check the source before reuse, and draft a correction when something goes stale.

## Quick start

Requires Node.js 20+. Zero dependencies.

```sh
npx claimfresh init
# or: npm install -g claimfresh
```

From a clone:

```sh
node bin/claimfresh.js init
node bin/claimfresh.js add \
  --statement "Widget costs NT$709" \
  --kind price \
  --source https://example.com/widget \
  --expect "NT$709" \
  --valid-until 2026-12-25
node bin/claimfresh.js usage --claim widget-costs-nt-709 \
  --type post --title "Christmas gift list" --url https://example.com/post/1
node bin/claimfresh.js check     # re-fetch every source; exit 1 if anything needs correction
node bin/claimfresh.js report    # markdown report grouped by status
```

Try the bundled example (two real claims, checked 2026-12-14):

```sh
npm run demo
node bin/claimfresh.js check --file examples/claims.json
```

## Claim format

```json
{
  "id": "google-ai-plus-student-tw",
  "statement": "Taiwan university students can redeem Google AI Plus free for 12 months by 2026-12-31",
  "kind": "deadline",
  "source": {
    "url": "https://one.google.com/offer/specialoffer",
    "evidence": "Student offers require SheerID verification",
    "checkedAt": "2026-12-14T00:00:00Z"
  },
  "expect": ["SheerID", "Google AI Plus"],
  "validUntil": "2026-12-31",
  "reviewEveryDays": 7,
  "usages": [{ "type": "post", "title": "Student freebies list" }]
}
```

- `expect` — evidence strings that must still appear on the source page. If one disappears, the claim is flagged `changed`, not silently trusted.
- `validUntil` — hard expiry. After this date the claim is `expired` even if the source page never changes.
- `reviewEveryDays` — how old evidence may get before it counts as `review-due`.
- `usages` — everywhere the claim was published. This is what turns "a page changed" into "fix these three posts".

## Library use

```js
import { loadRegistry, checkRegistry, renderReport } from 'claimfresh';

const registry = await loadRegistry('claims.json');
await checkRegistry(registry);
console.log(renderReport(registry));
```

## GitHub Action

Run claim checks in CI or on a schedule; the job fails when a claim expires
or its source evidence disappears, and the report lands in the step summary.
See `examples/github-workflow.yml`.

## MCP server

Agents can register claims as they publish, instead of after the fact:

```sh
node bin/claimfresh-mcp.js --file claims.json
```

Tools: `claimfresh_add_claim`, `claimfresh_add_usage`,
`claimfresh_list_claims`, `claimfresh_check_claims`, `claimfresh_report`.

## Roadmap

- [ ] Scheduled checks that open an issue when a claim goes stale
- [ ] Source snapshots with hashes, so "changed" shows a diff, not just a missing string
- [ ] Browser-rendered sources for JS-heavy product pages
- [ ] Correction drafts per platform (Threads / X / blog) with character limits

## 繁體中文

Claimfresh 幫你管理「發出去的主張」：每個價格、期限、資格都綁來源證據和用過它的貼文／簡報／商品頁，定期回來源重查。價格變了、活動過期、條款改了，一份報告告訴你哪幾篇要更正，還附更正文草稿。適合分潤創作者、電子報作者、文件維護者，和幫人發內容的 AI agent。

## License

MIT
