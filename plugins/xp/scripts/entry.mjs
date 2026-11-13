// entry.mjs: "is this module the one Node was asked to run?", answered correctly through links.
//
// Each script runs its command-line half only when it is the entry point, so another module can import
// it without that half firing. Comparing `process.argv[1]` with `import.meta.url` directly fails through a
// symlink or a Windows junction: Node resolves links when it loads a module, so `import.meta.url` is the
// real path while `argv[1]` is the path as typed. Then the command-line half never runs, and the script
// exits 0 having printed nothing, which a skill would read as an empty answer. Ported from the author's
// earlier plugin, where that happened.
//
// Both sides go through the same `realpathSync.native`, which resolves links and, on Windows, letter case,
// so the two paths are spelled the same way whichever way either was reached.

import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A path with its links resolved. Three rungs, in order: `.native` also settles letter case and 8.3
 * names; where it throws (on some RAM disks and encrypted volumes), the JavaScript `realpathSync` is the
 * one Node's own loader used, so the two sides still agree; `resolve` is for a path that doesn't exist.
 */
export const real = (p) => {
  try {
    return realpathSync.native(p);
  } catch {
    try {
      return realpathSync(p);
    } catch {
      return resolve(p);
    }
  }
};

/** True when the module at `metaUrl` is the script Node was started with. */
export function isEntryPoint(metaUrl) {
  return Boolean(process.argv[1]) && real(process.argv[1]) === real(fileURLToPath(metaUrl));
}
