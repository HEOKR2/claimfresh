#!/usr/bin/env node
// Claimfresh MCP server over stdio (newline-delimited JSON-RPC).
// Usage: claimfresh-mcp [--file claims.json]
import { createInterface } from 'node:readline';
import { handleMcpMessage } from '../src/mcp.js';

const args = process.argv.slice(2);
const fileIndex = args.indexOf('--file');
const file = fileIndex >= 0 ? args[fileIndex + 1] : (process.env.CLAIMFRESH_FILE ?? 'claims.json');

const rl = createInterface({ input: process.stdin });
for await (const line of rl) {
  if (!line.trim()) continue;
  let message;
  try { message = JSON.parse(line); } catch { continue; }
  const response = await handleMcpMessage(message, { file });
  if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
}
