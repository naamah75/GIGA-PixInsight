import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Exercise the real child process streams, argv and timeout without a POSIX shell.
export function stubCli(t, script) {
  const spawn = cp.spawn;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giga-test-'));
  const old = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.USERPROFILE = process.env.HOME = dir;
  t.mock.method(cp, 'spawnSync', () => ({ stdout: '', stderr: '', status: 0 }));
  t.mock.method(cp, 'spawn', (_, args, options) => spawn(process.execPath, ['-e', script, '--', ...args], options));
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
    for (const [k,v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}
