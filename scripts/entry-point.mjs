import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Whether a module is the script node was asked to run, rather than one that
// was imported. Pass import.meta.url and process.argv[1].
//
// Both sides are real paths: node resolves symbolic links in the first and not
// in the second, so through a link they never matched and the check exited 0
// having checked nothing (SHR-469). As paths, not URLs, a space or a Windows
// separator can't tell them apart either.
//
// check-private.mjs has a copy of its own: CI runs that file alone, from a
// temporary folder.
export function isEntryPoint(metaUrl, argv1) {
  return Boolean(argv1) && existsSync(argv1) && realpathSync(argv1) === realpathSync(fileURLToPath(metaUrl));
}
