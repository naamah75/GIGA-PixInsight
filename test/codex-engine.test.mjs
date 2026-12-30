import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { stubCli } from './cli-stub.mjs';
import { executeCodex, codexArgs } from '../agents/llm/codex-cli.mjs';
import { CodexAgent } from '../agents/llm/engine-codex.mjs';
import { resolveAgentModels } from '../agents/llm/agent-models.mjs';
import { runJudge, getCritiqueUsage } from '../agents/llm/aesthetic-critic.mjs';
import { loadResumeInfo } from '../agents/llm/resume-agent.mjs';

process.env.PIX_CODEX_BIN = process.execPath;
const opts = { agent: 'giga_orchestrator', tools: ['list_open_images'], maxTurns: 3, timeoutMs: 5000,
  baseDir: 'run with spaces', briefPath: 'brief.json', model: 'inherit' };
const events = [
  { type: 'thread.started', thread_id: 'session' },
  { type: 'item.started', item: { type: 'mcp_tool_call', server: 'giga', tool: 'list_open_images' } },
  { type: 'item.completed', item: { type: 'agent_message', text: 'ready' } },
  { type: 'turn.completed', usage: { input_tokens: 80, cached_input_tokens: 30, output_tokens: 7 } }
];
const stream = rows => 'process.stdin.resume(); for(const e of ' + JSON.stringify(rows) + ') console.log(JSON.stringify(e))';

test('Codex configuration is isolated from Claude models and honors CLI overrides', () => {
  const cfg = { models: { gradient_agent: { model: 'sonnet' } }, codexModels: { gradient_agent: { effort: 'low', maxTurns: 9 } } };
  const table = resolveAgentModels({gradient_agent:{model:'gpt-test'}}, cfg, 'codex');
  assert.deepEqual(table.gradient_agent, { model:'gpt-test', effort:'low', maxTurns:9, fallbackModel:undefined });
  assert.equal(table.aesthetic_critic.model, 'inherit');
  assert.equal(resolveAgentModels({},cfg).gradient_agent.model, 'sonnet');
  assert.throws(() => resolveAgentModels({gradient_agent:{model:'opus'}},cfg,'codex'));
  cfg.codexModels.gradient_agent.maxTurns = -1;
  assert.throws(() => resolveAgentModels({},cfg,'codex'));
});

test('read-only exec, scoped tools, no shell, separate critic, and resume flags', () => {
  const args = codexArgs(opts);
  assert.equal(args[args.indexOf('--sandbox')+1], 'read-only');
  assert.ok(args.includes('--ignore-user-config') && args.includes('shell_tool'));
  assert.ok(args.includes('mcp_servers.giga.tools.list_open_images.approval_mode="approve"'));
  assert.doesNotMatch(args.join(' '), /danger|bypass|--trust|build.index|--model/);
  assert.throws(() => codexArgs({...opts, tools:['run_script']}));
  const resume = codexArgs({...opts, resume:'session'});
  assert.ok(!resume.includes('--no-subagents') && resume.includes('resume'));
  assert.match(resume.join(' '), /PIX_RESUME="1"/);
  const judge = codexArgs({images:['example.jpg']});
  assert.ok(judge.includes('--ephemeral') && judge.includes('mcp_servers={}') && judge.includes('--image'));
});

test('session, prompt and remaining call allowance survive resume', async t => {
  const baseDir = stubCli(t,stream(events));
  const options = { ...opts, store:{baseDir}, brief:{provider:'codex'}, onlyTools:opts.tools, systemPrompt:'system' };
  const run = () => new CodexAgent(opts.agent,options).run('task');
  const first = await run();
  assert.equal(first.usage.input_tokens,50);
  assert.equal(first.usage.cache_read_input_tokens,30);
  const info = loadResumeInfo(options.store,options.brief,{},()=>assert.fail());
  assert.equal(info.systemPrompt,'system');
  assert.throws(() => loadResumeInfo(options.store,{provider:'claude'},{},()=>''), /provider/);
  options.extraArgs = ['--resume',info.sessionId];
  options.maxTurns = 100;
  await run();
  assert.equal((await run()).maxTurnsHit,true);
  await assert.rejects(run(),/exhausted/);
  options.systemPrompt='changed';
  await assert.rejects(run(),/Incompatible/);
});

test('reject incomplete output, never fabricate a finish', async t => {
  stubCli(t,stream(events.slice(0,2)));
  await assert.rejects(executeCodex(opts,'task'), /incomplete stream/);
});
test('refuse unexpected MCP tools', async t => {
  stubCli(t,stream(events));
  await assert.rejects(executeCodex({...opts,tools:['get_image_stats']},'task'),/Unexpected MCP/);
});
test('timeout and crash sentinel are distinct', async t => {
  const baseDir = stubCli(t,'setTimeout(()=>{},5000)');
  const r = await executeCodex({...opts,timeoutMs:100},'task');
  assert.ok(r.timedOut && !r.crashError);
  setTimeout(() => fs.writeFileSync(path.join(baseDir,'CRASH.json'),'{}'), 100);
  const crash = await executeCodex({...opts,baseDir},'task');
  assert.ok(!crash.timedOut && crash.crashError.isCrash);
});
test('critic parses the existing rubric and records cross-process usage', async t => {
  const baseDir = stubCli(t,stream([events[0],{type:'item.completed',item:{type:'agent_message',
    text:'{"aesthetic_score":78,"flaws":["noise"]}'}},events[3]]));
  const result = await runJudge(['preview.jpg'],'rubric',{baseDir,provider:'codex'});
  assert.deepEqual(result,{aesthetic_score:7.8,flaws:['noise']});
  assert.equal(getCritiqueUsage(baseDir).calls,1);
});
test('provider routing is available in dry runs and rejects unknown providers', () => {
  for (const provider of ['codex','claude','invalid']) {
    const r = spawnSync(process.execPath,['agents/llm/giga-run.mjs','--config','M27_HaLRGB_agentic.json','--dry-run','--provider',provider],{encoding:'utf8'});
    if (provider === 'invalid') assert.notEqual(r.status,0);
    else { assert.equal(r.status,0,r.stderr); assert.ok(r.stdout.includes('provider: '+provider)); }
  }
});
