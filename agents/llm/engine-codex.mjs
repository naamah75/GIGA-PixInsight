import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildToolSet } from './tools.mjs';
import { executeCodex } from './codex-cli.mjs';

export class CodexAgent {
  constructor(name, opts) {
    this.name = opts.agentName || name;
    this.opts = opts;
    this.cwd = opts.cwd || process.cwd();
  }

  async run(prompt, images = []) {
    const { name, cwd, opts } = this;
    const { store: { baseDir }, brief, model, effort, timeoutMs = 7200000, systemPrompt = '' } = opts;
    const resume = opts.extraArgs?.[0] === '--resume' ? opts.extraArgs[1] : undefined;
    const dir = path.join(baseDir, 'agents');
    const prompts = path.join(baseDir, 'prompts');
    for (const d of [dir, prompts]) fs.mkdirSync(d, { recursive: true });
    const file = path.join(dir, name + '.json');
    const monitor = (state, tool, usage) => {
      try {
        fs.appendFileSync(path.join(dir,name+'.events.jsonl'),
          JSON.stringify({ts:Date.now(),state,tool,usage,model:model||'inherit'})+'\n');
      } catch {} // Optional display must never interrupt an agent.
    };
    const promptHash = createHash('sha256').update(systemPrompt).digest('hex').slice(0, 16);
    let used = 0, limit = opts.maxTurns;
    if (resume) {
      const prev = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (prev.provider !== 'codex' || prev.sessionId !== resume || prev.promptHash !== promptHash ||
          prev.cwd !== cwd || prev.model !== (model || 'inherit')) throw Error('Incompatible Codex session');
      if (!Number.isSafeInteger(prev.used) || prev.used < 0 || !Number.isSafeInteger(prev.limit))
        throw Error('Invalid saved budget');
      used = prev.used;
      limit = prev.limit;
    }
    const maxTurns = Math.min(opts.maxTurns, limit - used);
    if (!Number.isSafeInteger(maxTurns) || maxTurns < 1) throw Error('Codex budget exhausted or invalid');
    const tools = buildToolSet(name, [], { brief }).definitions.map(d => d.name).filter(t => !opts.onlyTools || opts.onlyTools.includes(t));
    const briefPath = path.join(dir, name + '-brief.json');
    fs.writeFileSync(briefPath, JSON.stringify({ ...brief, provider: 'codex' }));
    if (!resume) fs.writeFileSync(path.join(prompts, 'system-' + name + '-' + Date.now() + '.md'), systemPrompt);
    const progress = (sessionId, calls, details = {}) => {
      const data = { provider: 'codex', sessionId, model: model || 'inherit', effort, cwd, promptHash,
        used: used + Math.min(calls, maxTurns), limit, ...details };
      fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2));
      fs.renameSync(file + '.tmp', file);
    };
    const task = Array.isArray(prompt) ? prompt.filter(b => b.type === 'text').map(b => b.text).join('\n') : prompt;
    const input = [systemPrompt, 'Use only the giga MCP tools. Images are attached in order or returned by save_and_show_preview. Never use shell commands. Stop immediately on FATAL.',
      ...images.map((f,i) => 'Image ' + (i+1) + ': ' + path.basename(f)), task].join('\n\n');
    // Preserve the most recent legacy usage before a resume overwrites its snapshot.
    if (resume && !fs.existsSync(path.join(dir,name+'.events.jsonl'))) {
      const previous = JSON.parse(fs.readFileSync(file,'utf8'));
      if (previous.usage) monitor('previous',null,previous.usage);
    }
    monitor('start');
    const result = await executeCodex({ agent: name, baseDir, briefPath, tools, cwd, maxTurns, model,
      effort, resume, restart: opts.env?.PIX_RESUME === '1', images, timeoutMs, progress, monitor }, input)
      .catch(e=>{ monitor('error'); throw e; });
    monitor(result.crashError || result.timedOut || result.maxTurnsHit ? 'error':'done',null,result.usage);
    if (result.sessionId) progress(result.sessionId, result.turnCount, {
      num_turns: result.num_turns, elapsedMs: result.elapsedMs, usage: result.usage, crashed: !!result.crashError,
      exitCode: result.exitCode, signal: result.signal, timedOut: result.timedOut, maxTurnsHit: result.maxTurnsHit,
    });
    return result;
  }
}
