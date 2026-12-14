import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { handleMcpMessage, TOOLS } from '../src/mcp.js';

async function tempRegistry() {
  const dir = await mkdtemp(join(tmpdir(), 'claimfresh-'));
  const file = join(dir, 'claims.json');
  await writeFile(file, JSON.stringify({ version: 1, claims: [] }));
  return file;
}

test('MCP initialize and tools/list', async () => {
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.serverInfo.name, 'claimfresh');
  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(list.result.tools.length, TOOLS.length);
  assert.ok(list.result.tools.some((t) => t.name === 'claimfresh_add_claim'));
});

test('MCP add claim, bind usage, list and report', async () => {
  const file = await tempRegistry();
  const call = (name, args) => handleMcpMessage(
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name, arguments: args } },
    { file },
  );
  const added = await call('claimfresh_add_claim', {
    statement: 'Widget costs NT$709', kind: 'price',
    sourceUrl: 'https://example.com/widget', expect: ['NT$709'], validUntil: '2026-12-25',
  });
  assert.match(added.result.content[0].text, /widget-costs-nt-709/);
  const usage = await call('claimfresh_add_usage', {
    claimId: 'widget-costs-nt-709', type: 'post', title: 'Gift list', url: 'https://example.com/post/1',
  });
  assert.match(usage.result.content[0].text, /"usages": 1/);
  const listed = await call('claimfresh_list_claims', {});
  assert.match(listed.result.content[0].text, /verified/);
  const report = await call('claimfresh_report', {});
  assert.match(report.result.content[0].text, /Gift list/);
});

test('MCP tool errors return isError instead of crashing', async () => {
  const file = await tempRegistry();
  const res = await handleMcpMessage(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'claimfresh_add_usage', arguments: { claimId: 'nope', title: 'x' } } },
    { file },
  );
  assert.equal(res.result.isError, true);
});
