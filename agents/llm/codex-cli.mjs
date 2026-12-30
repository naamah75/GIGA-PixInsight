import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('./mcp-agent-tools.mjs', import.meta.url));
let binary;
export function codexBinary() {
  if (binary) return binary;
  if (process.env.PIX_CODEX_BIN) return process.env.PIX_CODEX_BIN;
  if (process.platform !== 'win32') return 'codex';
  // The desktop launcher is a .cmd. Run the native executable without cmd.exe.
  const exe = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'if (Get-Command codex.exe -ErrorAction SilentlyContinue) { (Get-Command codex.exe).Source } else { Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation "app/resources/codex.exe" }'],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 }).trim();
  if (!exe || !fs.existsSync(exe)) throw Error('Set PIX_CODEX_BIN to the native codex.exe path');
  return binary = exe;
}

function environment() {
  const env = { ...process.env };
  for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY', 'PIX_RESUME']) delete env[key];
  return env;
}

export function checkCodex() {
  const help = execFileSync(codexBinary(), ['exec', '--help'], { encoding: 'utf8', timeout: 15000, windowsHide: true });
  for (const flag of ['--ignore-user-config', '--sandbox', '--json', '--no-subagents']) {
    if (!help.includes(flag)) throw Error('Update Codex CLI: missing ' + flag);
  }
  const login = spawnSync(codexBinary(), ['login', 'status'], { encoding: 'utf8', env: environment(), timeout: 15000, windowsHide: true });
  if (login.status !== 0 || !/logged in using chatgpt/i.test(login.stdout + login.stderr))
    throw Error('Codex requires a ChatGPT login. Run codex login.');
}

export function codexArgs({ model, effort, resume, restart, images = [], agent, baseDir, briefPath, maxTurns, tools = [] }) {
  if (resume && !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(resume)) throw Error('Invalid session id');
  if (model && !/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(model)) throw Error('Invalid model');
  if (effort && !['minimal','low','medium','high','xhigh'].includes(effort)) throw Error('Invalid effort');
  const args = ['exec', '--ignore-user-config', '--sandbox', 'read-only', ...(resume ? [] : ['--no-subagents']),
    '--web-search', 'disabled', '--disable', 'shell_tool', '--disable', 'apps', '--disable', 'plugins',
    '-c', 'approval_policy="never"', '--json'];
  if (model && model !== 'inherit') args.push('--model', model);
  if (effort) args.push('--effort', effort);
  if (agent) {
    if (!tools.length || tools.some(t => !/^[a-z][a-z0-9_]*$/.test(t) || t === 'run_script'))
      throw Error('Invalid GIGA tool set');
    const config = {
      command: process.execPath, args: [server, agent, baseDir, briefPath, String(maxTurns), model || 'inherit'],
      required: true, enabled_tools: tools, supports_parallel_tool_calls: false, tool_timeout_sec: 900,
    };
    const fields = Object.entries(config).map(([k,v]) => k + '=' + JSON.stringify(v));
    const env = ['PIX_CODEX_BIN=' + JSON.stringify(codexBinary())];
    if (tools.length === 1 && tools[0] === 'list_open_images') env.push('PIX_LIST_ONLY="1"');
    if (resume) env.push('PIX_RESUME="1"', 'PIX_RESTART=' + JSON.stringify(restart ? '1' : '0'));
    fields.push('env={' + env.join(',') + '}');
    args.push('-c', 'mcp_servers.giga={' + fields.join(',') + '}');
    for (const tool of tools) args.push('-c', 'mcp_servers.giga.tools.' + tool + '.approval_mode="approve"');
  } else args.push('--ephemeral', '-c', 'mcp_servers={}');
  if (resume) args.push('resume', resume);
  for (const image of images) args.push('--image', path.resolve(image));
  args.push('-');
  return args;
}

export function executeCodex(opts, prompt) {
  const args = codexArgs(opts);
  return new Promise((resolve, reject) => {
    const start = Date.now();
    if (opts.baseDir && fs.existsSync(path.join(opts.baseDir, 'CRASH.json')))
      return reject(Error('PixInsight crash sentinel present'));
    const child = spawn(codexBinary(), args, { cwd: opts.cwd, env: environment(), windowsHide: true });
    let text = '', stderr = '', error, sessionId = opts.resume, usage, calls = 0, completed = false;
    let timedOut = false, maxTurnsHit = false, crashError;
    const crash = opts.baseDir && path.join(opts.baseDir, 'CRASH.json');
    const checkCrash = () => {
      if (crash && fs.existsSync(crash)) {
        crashError = { isCrash: true, message: 'PixInsight crashed during ' + opts.agent };
        child.kill();
      }
    };
    const poll = setInterval(checkCrash, 1000);
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, opts.timeoutMs);
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-2000); });
    child.stdin.on('error', () => {}); // early CLI exit is reported on close
    child.on('error', e => { error = e.message; });
    createInterface({ input: child.stdout }).on('line', line => {
      try {
        const { type, item, thread_id, usage: tokens, message, error: detail } = JSON.parse(line);
        if (type === 'thread.started') {
          if (opts.resume && thread_id !== opts.resume) throw Error('Wrong Codex session');
          sessionId = thread_id;
          opts.progress?.(sessionId, calls);
        }
        if (type === 'item.started' && ['command_execution','file_change','web_search','collab_tool_call'].includes(item.type))
          throw Error('Unexpected non-GIGA operation: ' + item.type);
        if (type === 'item.started' && item.type === 'mcp_tool_call') {
          if (item.server !== 'giga' || !opts.tools?.includes(item.tool)) throw Error('Unexpected MCP tool');
          if (++calls > opts.maxTurns) { maxTurnsHit = true; child.kill(); return; }
          opts.monitor?.('tool',item.tool);
          opts.progress?.(sessionId, calls);
        }
        if (type === 'item.completed' && item.type === 'agent_message') text = item.text;
        if (type === 'item.completed' && item.type === 'mcp_tool_call' && opts.tools?.includes(item.tool))
          opts.monitor?.(item.status==='failed'?'failed':'returned',item.tool);
        if (type === 'item.completed' && item.type === 'mcp_tool_call' && item.status === 'failed')
          throw Error(item.error?.message || 'MCP transport failed');
        if (type === 'turn.failed') error = detail?.message || message || 'Codex turn failed';
        if (type === 'turn.completed') {
          completed = true;
          if (tokens) usage = { ...tokens, input_tokens: Math.max(0, tokens.input_tokens - (tokens.cached_input_tokens || 0)),
            cache_read_input_tokens: tokens.cached_input_tokens || 0, cache_creation_input_tokens: tokens.cache_write_input_tokens || 0 };
        }
      } catch (e) { error = e.message; child.kill(); }
    });
    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      clearInterval(poll);
      checkCrash();
      if (!crashError && !timedOut && !maxTurnsHit && (error || exitCode !== 0 || !completed || !sessionId))
        return reject(Error('Codex: ' + (error || stderr || 'incomplete stream')));
      const elapsedMs = Date.now() - start;
      const turnCount = Math.max(1, Math.min(calls, opts.maxTurns));
      resolve({ provider: 'codex', sessionId, usage, turnCount, num_turns: turnCount, elapsedMs, duration_ms: elapsedMs,
        exitCode, signal, timedOut, maxTurnsHit: maxTurnsHit || calls >= opts.maxTurns, crashError,
        model: opts.model || 'inherit', effort: opts.effort, actualModels: [], finishResult: null,
        transcript: [{ role: 'assistant', type: 'text', content: text }] });
    });
    child.stdin.end(prompt);
  });
}
