# GIGA OSC dual-band workflow

This opt-in path runs when the configuration contains an `osc` object. Standard GIGA runs keep their existing command line and providers. The narrowband prep adapter recognizes both StarXTerminator output_stars and legacy stars.

## Run

Copy [osc.example.json](osc.example.json) and change paths and the PixInsight instance number. Paths are relative to the shell working directory unless absolute. Use linear integrated, debayered RGB FITS or XISF files. One RGB image per file is required. Mono crop masks are ignored.

```powershell
node agents/llm/giga-run.mjs --config my-osc.json --dry-run
node agents/llm/giga-run.mjs --config my-osc.json
```

Dry run checks the plan without opening images or invoking an agent. Start one watcher in a dedicated empty PixInsight instance for the live run. Keep that instance dedicated until completion. Use the existing stop script when done. A run creates a fresh OSC-* directory, copies masters there, saves the brief in ArtifactStore and leaves the working views open. Close those views before starting another job. Allow space for master copies, channels, cache, swap, portable inputs, PNG and Float32 XISF candidates.

* HOO uses H = R and O = 0.65 G + 0.35 B from haO. These proxies include other transmitted wavelengths and camera responses. They are unsuitable for quantitative line measurements.
* To add SHO set `"sO": "D:/Astro/SII-OIII.xisf", "registered": true` inside osc. Supply a separate SII/OIII exposure with SII in red, already registered to the primary master. Registration is a user assertion. Dimensions and duplicate file content are checked. Neither the filter nor the sky alignment can be inferred from dimensions. O still comes from haO. Classic SHO maps S, H, O to R, G, B and uses the same H/O star layer.
* Narrowband prep requires installed BXT, NXT and SXT. It measures gradients, treats channels separately, extracts linear stars, stretches to a target median of 0.115 and runs residual repair. The HOO tone and colour constants were tuned on NGC 2175. Check every new target visually.
* Use --prep-only for an inspection checkpoint. For a new run set osc.prepared to the previous prep directory with osc.json. Keep the original paths unchanged. The source hashes must match. Edited intermediates affect the result. To adjust a preset add e.g. `"tuning": {"Deep":{"weight":0.65,"sat":2.1}}`. Allowed keys are h, o, sat, gamma in (0,4], mid in (0,1) and weight in [0,1]. Select one or more distinct HOO presets via variants.
* local runs numerical checks without an AI critic. assisted adds the selected provider's visual critique on previews with GIGA's configured critic settings. Specify provider explicitly, e.g. codex with ChatGPT sign-in. The existing provider default is Claude. No automatic edits or approval follow a critique. Compare.html shows the candidates with a draggable divider and links to individual reports. Exit 2 indicates a failed gate or missing requested critique. Review warnings even when checks pass. Agent resume, approval, base run and specialist switches belong to ordinary GIGA sessions. Use the prepared checkpoint for OSC.

## Replay

Open ProcessIcons/GIGA.xpsm in PixInsight 1.9.6 with V8, wait for the icons to load, then choose Script > Execute Script File and run ReplayIcons.js. Use a clean workspace with unique icon and view names. Keep the inputs folder beside the scripts. ReplayOriginal.js uses the generated parameters even when icons are absent or modified. Neither replay needs a watcher, a provider or RC Astro. Both leave unsaved RGB views open. Save to new files. Replay targets pixel values, not the original FITS keywords, history or WCS.

Each HOO chain uses the shared star image and 11 processes. Targets.txt lists targets and output IDs. Edit parameters in place without changing icon names, output IDs, process types or destination mode. Re-exporting the XPSM preserves those edits. recipe.json records generated settings. Both portable scripts embed their original graph. Close replayed views before repeating. The complete prep chain lives in the Node workflow, outside the 34 composition icons.

## Validation

Run `node --test test/osc.test.mjs`. For integration testing, compare all three Float32 planes of each generated XISF with a replay from the same prepared inputs. Check both the native XPSM and original replay. Do not compare entire files since metadata varies. Test SHO only with an independent SII source.
