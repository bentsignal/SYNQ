/** `LibraryFiles` over node's file system, for `organizeLibraryFiles` tests. */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";

import type { LibraryFiles } from "../library/organize.ts";

/**
 * `combineCover` copies the pair's full cover (else its small one), where the
 * app's native code writes the full cover with the small one inside it: what
 * matters here is which file ends up where.
 */
export function nodeLibraryFiles(root: string) {
  function at(path: string) {
    return join(root, path);
  }
  return {
    combineCover: (folder, to) => {
      const source = ["cover_full.jpg", "cover_small.jpg"]
        .map((name) => at(`${folder}/${name}`))
        .find((path) => existsSync(path));
      if (source === undefined) return Promise.resolve(false);
      const target = at(to);
      if (existsSync(target)) throw new Error(`Would overwrite ${to}`);
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, `${target}.part`);
      renameSync(`${target}.part`, target);
      return Promise.resolve(true);
    },
    exists: (path) => existsSync(at(path)),
    list: (folder) => {
      try {
        return readdirSync(at(folder));
      } catch {
        return null;
      }
    },
    move: (from, to) => {
      const target = at(to);
      if (existsSync(target)) throw new Error(`Would overwrite ${to}`);
      mkdirSync(dirname(target), { recursive: true });
      renameSync(at(from), target);
    },
    remove: (path) => rmSync(at(path), { force: true }),
    removeEmptyFolder: (path) => {
      const folder = at(path);
      if (
        existsSync(folder) &&
        statSync(folder).isDirectory() &&
        readdirSync(folder).length === 0
      ) {
        rmdirSync(folder);
      }
    },
  } satisfies LibraryFiles;
}

/** Every file under `root`, relative to it, sorted. */
export function listTree(root: string) {
  const paths = new Array<string>();
  function walk(folder: string) {
    for (const entry of readdirSync(join(root, folder), {
      withFileTypes: true,
    })) {
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else paths.push(path);
    }
  }
  walk("");
  return paths.map((path) => path.normalize("NFC")).sort();
}
