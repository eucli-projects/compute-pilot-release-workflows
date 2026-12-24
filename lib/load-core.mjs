import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Resolve the Layer-1 universal release core directory (`eucli-projects/release-workflows`).
 * Priority: explicit `coreDir` > `process.env.RELEASE_CORE_DIR` > sibling `../release-workflows`.
 */
export function resolveReleaseCoreDir(coreDir) {
  const raw = coreDir || process.env.RELEASE_CORE_DIR || path.resolve(REPO_ROOT, '..', 'release-workflows');
  return path.resolve(raw);
}

/**
 * Dynamically load the Layer-1 universal release core entrypoint (`lib/index.mjs`).
 * Always uses `pathToFileURL` for cross-platform (Windows + POSIX) ESM compatibility.
 */
export async function loadReleaseCore(coreDir) {
  const resolvedDir = resolveReleaseCoreDir(coreDir);
  const entryPath = path.join(resolvedDir, 'lib', 'index.mjs');
  if (!fs.existsSync(entryPath) || !fs.statSync(entryPath).isFile()) {
    throw new Error(
      `未找到通用发布内核入口文件：${entryPath}。请通过 --core <dir> 或环境变量 RELEASE_CORE_DIR 指定 eucli-projects/release-workflows 路径。`,
    );
  }
  return import(pathToFileURL(entryPath).href);
}
