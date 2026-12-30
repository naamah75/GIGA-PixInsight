// Optional live check. Uses ChatGPT quota, never starts prep or export.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkCodex } from '../agents/llm/codex-cli.mjs';
import { CodexAgent } from '../agents/llm/engine-codex.mjs';
import { buildCritiqueRubric, runJudge } from '../agents/llm/aesthetic-critic.mjs';

checkCodex();
const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'giga-codex-'));
console.log('Test artifacts:', baseDir);
const name = 'giga_orchestrator';
const opts = {
  systemPrompt: 'Use only list_open_images. Report result with budget. No other tools.',
  maxTurns: 50, effort: 'low', model: 'inherit', timeoutMs: 90000,
  store: { baseDir }, brief: { provider: 'codex' }, onlyTools: ['list_open_images'],
};
const run = () => new CodexAgent(name, opts).run('Call list_open_images exactly once now and report.');
const first = await run();
assert.ok(first.sessionId);
opts.extraArgs = ['--resume', first.sessionId];
const second = await run();
assert.equal(second.sessionId, first.sessionId);
const trace = fs.readFileSync(path.join(baseDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
assert.deepEqual(trace.map(e => [e.seq, e.tool, e.state, e.error]), [
  [0, 'list_open_images', 'assess', null], [1, 'list_open_images', 'assess', null],
]);
const saved = JSON.parse(fs.readFileSync(path.join(baseDir, 'agents', name + '.json')));
assert.equal(saved.limit - saved.used, 48);
console.log('GIGA: two calls, same session and state, 48/50 calls remaining.');
if (process.argv.includes('--vision')) {
  const example = fileURLToPath(new URL('../docs/images/ngc891_example.jpg', import.meta.url));
  const result = await runJudge(example, buildCritiqueRubric({}), { provider: 'codex', model: 'inherit', effort: 'low', log: console.log });
  assert.ok(Number.isFinite(result?.aesthetic_score) && Array.isArray(result.flaws));
  console.log('Vision: parsed NGC 891 verdict.');
}
