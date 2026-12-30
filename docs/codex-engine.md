# GIGA with Codex

Run from the root of this Git checkout. Keep the working directory stable for resume.
The original general-purpose MCP server in build/index.js is independent of GIGA.
Codex uses a private STDIO instance of agents/llm/mcp-agent-tools.mjs for each agent.
No change to the user's global MCP configuration is required.

## Setup and checks

Use a native Codex CLI with ChatGPT sign-in. Tested on Windows with Codex 0.180.0-alpha.5.1,
Node 24.21.0 and PixInsight 1.9.6. Windows discovery checks codex.exe and the installed
OpenAI.Codex desktop package. Set PIX_CODEX_BIN to the absolute native executable path
if needed. Shell wrappers (.cmd, .bat) are unsupported. Run these commands from the repository.

    codex login status
    npm ci --ignore-scripts
    npm run build
    node scripts/setup-watcher.mjs
    node --test test/*.test.mjs
    node agents/llm/giga-run.mjs --provider codex --config M27_HaLRGB_agentic.json --dry-run

Dry runs render the plan without launching a model or processing data. The example
configuration contains upstream file paths. Supply your own config for processing.
Start the V8 watcher in PixInsight. With an empty workspace, run the optional live check.

    node scripts/ping-watcher.mjs
    node scripts/check-giga-codex.mjs --vision

This consumes ChatGPT quota. The only allowed GIGA tool is list_open_images. The test
checks the trace twice across a resume, and checks the remaining budget. The optional
vision check sends the public docs/images/ngc891_example.jpg to the independent critic.
The live check prints the temporary run directory and leaves the trace for inspection.

## Processing

Save and close existing image windows first. Keep PixInsight dedicated to GIGA during
the run. Upstream prep and the core post-pass can close windows and purge undo.
Use backed-up masters, a separate output directory and a trusted local configuration.
Review the upstream retention policy (--keep-runs defaults to 3) before a real run.
An unattended run can consume significant ChatGPT usage. Prompts, diagnostic previews,
tool results, file names and memory included in prompts go to the selected provider.

    node agents/llm/giga-run.mjs --provider codex --config my-config.json
    node agents/llm/giga-run.mjs --provider claude --config my-config.json

New runs use --provider, then config.provider, then claude for upstream compatibility.
Use codexModels separately from Claude's models. An example configuration fragment follows.

    {
      "provider": "codex",
      "codexModels": {
        "giga_orchestrator": { "model": "inherit", "effort": "high", "maxTurns": 250 },
        "gradient_agent": { "effort": "medium", "maxTurns": 50 },
        "core_specialist": { "effort": "high", "maxTurns": 50 },
        "aesthetic_critic": { "effort": "medium", "maxTurns": 3 }
      }
    }

For new runs --model-giga, --effort-gradient and the corresponding core and critic
flags override this table. Inherit uses the CLI default under --ignore-user-config.
No Claude fallback is used by Codex. The CLI may omit the actual model from JSON events.
The original 1.2 multiplier applies to the main agent. A Codex budget unit is a GIGA
MCP invocation, including blocked requests. A text-only completion costs one unit.
This is independent of tokens and internal model reasoning. The critic runs one
ephemeral request per judgment with no GIGA tools and a five-minute deadline.

## Containment and recovery

Codex exec receives the instructions on stdin, images as attachments and preview
JPEGs as MCP image results. It runs read-only with no approval escalation, web search,
shell tool, apps or plugins. Per-tool approvals apply only to the scoped GIGA tool
set for this agent and brief. GIGA itself can write artifacts and control PixInsight
through its watcher. The CLI sandbox does not make those operations read-only.
Codex exports go into a new giga-* directory under the selected output folder.
Claude uses its tool allowlist with dontAsk. Never add blanket permission flags.

The existing state machine, repair checks, quality gates, provenance, memory, ledger
and final-selection logic remain in GIGA. Inspect gates_passed and recovered before
accepting an export. Upstream recovery can export a best-effort variant after a cutoff.
Session metadata and prompt hashes are in agents/ under the run, with snapshots and
trace.jsonl in the run root. Codex stores the actual conversation in its own local history.

After a PixInsight crash restart the application and watcher, then use the same
checkout, working directory, account and configuration.

    node agents/llm/giga-run.mjs --provider codex --config my-config.json --resume-agent RUN_ID

Resume reuses the saved provider, prompt, session and model table. It cannot grant
a new allowance. A missing session or incompatible snapshot requires investigation.
The automatic continuation path keeps the current views. Manual recovery assumes
the images were lost. A real crash, full processing and Claude sign-in require
separate integration tests.

References: [Codex CLI](https://developers.openai.com/codex/cli/reference/) and
[configuration](https://developers.openai.com/codex/config-reference/).
