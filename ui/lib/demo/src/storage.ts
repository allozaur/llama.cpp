/**
 * Storage targets for demo scripts and videos, picked by the scheme of the
 * DEMO_STORAGE URI:
 *
 *   hf://buckets/<owner>/<bucket>[/prefix]   Hugging Face bucket, via the `hf` CLI login
 *   file:///some/dir                         local or mounted directory
 */

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface DemoStorage {
  /** Copies every file under remote `dir` into local `target`; returns false when it has none. */
  downloadDir(dir: string, target: string): boolean;
  /** Every remote key under `dir`, recursively, each relative to the storage root. */
  list(dir: string): string[];
  /** Removes the remote files at `keys`. */
  remove(keys: string[]): void;
  /** Copies local `file` to remote `key`. */
  upload(file: string, key: string): void;
}

function joinKey(base: string, key: string): string {
  return `${base.replace(/\/+$/, "")}/${key}`;
}

// plain fields: the CLI runs under Node's type stripping, which has no parameter properties
class HfStorage implements DemoStorage {
  private readonly base: string;

  constructor(base: string) {
    this.base = base.replace(/\/+$/, "");
  }

  /** `hf` lists full paths from the bucket root; the base's own prefix is not part of a key. */
  private key(fullPath: string): string {
    const root = `${this.base.replace(/^hf:\/\/buckets\//, "")}/`;

    return fullPath.startsWith(root) ? fullPath.slice(root.length) : fullPath;
  }

  downloadDir(dir: string, target: string): boolean {
    mkdirSync(target, { recursive: true });

    try {
      execFileSync("hf", ["buckets", "sync", joinKey(this.base, dir), target], {
        stdio: "inherit",
      });
    } catch {
      return false;
    }

    return true;
  }

  list(dir: string): string[] {
    try {
      return execFileSync(
        "hf",
        ["buckets", "ls", joinKey(this.base, dir), "--recursive", "--quiet"],
        { encoding: "utf8" },
      )
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((path) => this.key(path));
    } catch {
      // a missing prefix lists as an error, and holds nothing to remove
      return [];
    }
  }

  remove(keys: string[]): void {
    for (const key of keys)
      execFileSync(
        "hf",
        ["buckets", "rm", joinKey(this.base, key), "--yes", "--quiet"],
        { stdio: "inherit" },
      );
  }

  upload(file: string, key: string): void {
    execFileSync("hf", ["buckets", "cp", file, joinKey(this.base, key)], {
      stdio: "inherit",
    });
  }
}

class FileStorage implements DemoStorage {
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  downloadDir(dir: string, target: string): boolean {
    const source = join(this.root, dir);

    if (!existsSync(source)) return false;

    cpSync(source, target, { recursive: true });

    return true;
  }

  list(dir: string): string[] {
    const source = join(this.root, dir);

    if (!existsSync(source)) return [];

    const found: string[] = [];
    const walk = (current: string, prefix: string) => {
      for (const entry of readdirSync(current, { withFileTypes: true })) {
        const name = prefix ? `${prefix}/${entry.name}` : entry.name;

        if (entry.isDirectory()) walk(join(current, entry.name), name);
        else found.push(join(dir, name));
      }
    };

    walk(source, "");

    return found;
  }

  remove(keys: string[]): void {
    for (const key of keys)
      rmSync(join(this.root, key), { force: true, recursive: true });
  }

  upload(file: string, key: string): void {
    const target = join(this.root, key);

    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
}

export function getDemoStorage(
  uri = process.env.DEMO_STORAGE,
): DemoStorage | null {
  if (!uri) return null;

  if (uri.startsWith("hf://")) return new HfStorage(uri);

  if (uri.startsWith("file://")) return new FileStorage(fileURLToPath(uri));

  throw new Error(
    `DEMO_STORAGE: unsupported scheme in "${uri}" (use hf:// or file://)`,
  );
}

/** Public URL of a stored key, when DEMO_STORAGE_PUBLIC_URL is set. */
export function getPublicUrl(key: string): string | null {
  const base = process.env.DEMO_STORAGE_PUBLIC_URL;

  return base ? joinKey(base, key) : null;
}
