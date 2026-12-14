// Zero-dependency MCP server core (stdio transport lives in bin/claimfresh-mcp.js).
// Lets a coding/content agent register a claim at the moment it publishes,
// bind usages to it, and re-check sources before repeating a stale fact.
import {
  addClaim, addUsage, checkRegistry, claimStatus, loadRegistry,
  renderReport, saveRegistry, slugify,
} from './index.js';

export const TOOLS = [
  {
    name: 'claimfresh_add_claim',
    description: 'Register a published claim (price, deadline, eligibility, terms, fact) with its source URL and evidence strings that must stay on the source page.',
    inputSchema: {
      type: 'object',
      required: ['statement', 'sourceUrl', 'expect'],
      properties: {
        statement: { type: 'string' },
        id: { type: 'string' },
        kind: { type: 'string', enum: ['price', 'deadline', 'eligibility', 'terms', 'fact'] },
        sourceUrl: { type: 'string' },
        evidence: { type: 'string' },
        expect: { type: 'array', items: { type: 'string' }, minItems: 1 },
        validUntil: { type: 'string', description: 'ISO date after which the claim is expired' },
        reviewEveryDays: { type: 'number' },
      },
    },
  },
  {
    name: 'claimfresh_add_usage',
    description: 'Record everywhere a claim was used (post, deck, page, video) so a change lists exactly what to correct.',
    inputSchema: {
      type: 'object',
      required: ['claimId'],
      properties: {
        claimId: { type: 'string' },
        type: { type: 'string', enum: ['post', 'deck', 'page', 'video'] },
        title: { type: 'string' },
        url: { type: 'string' },
      },
    },
  },
  {
    name: 'claimfresh_list_claims',
    description: 'List registered claims with their current status.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'claimfresh_check_claims',
    description: 'Re-fetch every claim source and verify its evidence strings are still present.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'claimfresh_report',
    description: 'Markdown report grouped by status, with affected usages and correction drafts.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });

export async function callTool(name, args = {}, { file = 'claims.json', fetchImpl } = {}) {
  const registry = await loadRegistry(file);
  if (name === 'claimfresh_add_claim') {
    const claim = addClaim(registry, {
      id: args.id ?? slugify(args.statement),
      statement: args.statement,
      kind: args.kind ?? 'fact',
      source: { url: args.sourceUrl, evidence: args.evidence, checkedAt: new Date().toISOString() },
      expect: args.expect ?? [],
      validUntil: args.validUntil,
      reviewEveryDays: args.reviewEveryDays ?? 30,
      usages: [],
    });
    await saveRegistry(file, registry);
    return text({ id: claim.id, status: claimStatus(claim) });
  }
  if (name === 'claimfresh_add_usage') {
    const claim = addUsage(registry, args.claimId, { type: args.type ?? 'post', title: args.title, url: args.url });
    await saveRegistry(file, registry);
    return text({ id: claim.id, usages: claim.usages.length });
  }
  if (name === 'claimfresh_list_claims') {
    return text(registry.claims.map((c) => ({ id: c.id, status: claimStatus(c), statement: c.statement, usages: c.usages?.length ?? 0 })));
  }
  if (name === 'claimfresh_check_claims') {
    const results = await checkRegistry(registry, fetchImpl ? { fetchImpl } : {});
    await saveRegistry(file, registry);
    return text(results.map((r) => ({ id: r.id, result: r.result, detail: r.detail })));
  }
  if (name === 'claimfresh_report') return text(renderReport(registry));
  throw new Error(`unknown tool: ${name}`);
}

// Returns a JSON-RPC response object, or null for notifications.
export async function handleMcpMessage(message, options = {}) {
  const { id, method, params } = message ?? {};
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, msg) => ({ jsonrpc: '2.0', id, error: { code, message: msg } });
  try {
    if (method === 'initialize') {
      return reply({
        protocolVersion: params?.protocolVersion ?? '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'claimfresh', version: '0.1.0' },
      });
    }
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools: TOOLS });
    if (method === 'tools/call') {
      try {
        return reply(await callTool(params?.name, params?.arguments ?? {}, options));
      } catch (err) {
        return reply({ content: [{ type: 'text', text: String(err?.message ?? err) }], isError: true });
      }
    }
    if (id === undefined || id === null) return null; // notification
    return fail(-32601, `method not found: ${method}`);
  } catch (err) {
    return fail(-32603, String(err?.message ?? err));
  }
}
