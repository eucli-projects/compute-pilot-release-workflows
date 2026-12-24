#!/usr/bin/env node
/**
 * Thin CLI entrypoint for `@eucli-projects/compute-pilot-release-workflows`.
 * Works identically inside GitHub Actions reusable workflows and optional local runs.
 */
import { runCpPluginRelease } from '../lib/cp-plugin.mjs';
import { runCpServerRelease } from '../lib/cp-server.mjs';
import { loadReleaseCore } from '../lib/load-core.mjs';

class CliValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.code = 'VALIDATION_ERROR';
  }
}

function printUsage() {
  console.log(`Usage:
  node bin/cp-release.mjs <command> [options]

Commands:
  plugin         Build, probe, package, and publish a Compute Pilot plugin
  server         Build, probe, and publish Compute Pilot microkernel server (compute-pilotd)

Options:
  --core <dir>           Path to eucli-projects/release-workflows core checkout (or RELEASE_CORE_DIR)
  --repo <dir>           Source repository directory (default: .)
  --release-repo <slug>  Override GitHub release repository (owner/repo)
  --id <plugin-id>       Plugin identifier under plugins/<id> (required for plugin)
  --index-repo <slug>    Override target index repository (owner/repo)
  --index-branch <name>  Override index branch (default: main)
  --index-file <path>    Override index JSON file path (default: catalog.json)
  --skip-probe           Skip Windows binary --version / --manifest probe
  --no-index             Skip index preflight and update
  --dry-run              Build, verify, and preview index without mutating GitHub
  --force                Overwrite existing release assets & same-version index snapshot
  --json                 Print machine-readable JSON result
  -h, --help             Show this help message`);
}

function takeValue(argv, index, flag) {
  const val = argv[index];
  if (val === undefined || val.startsWith('--')) {
    throw new CliValidationError(`参数 ${flag} 缺少值`);
  }
  return val;
}

function parseFlags(argv) {
  const opts = {
    coreDir: '',
    repoDir: '.',
    releaseRepo: '',
    id: '',
    indexRepo: '',
    indexBranch: '',
    indexFile: '',
    skipProbe: false,
    noIndex: false,
    dryRun: false,
    force: false,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--core':
        opts.coreDir = takeValue(argv, ++i, '--core');
        break;
      case '--repo':
        opts.repoDir = takeValue(argv, ++i, '--repo');
        break;
      case '--release-repo':
        opts.releaseRepo = takeValue(argv, ++i, '--release-repo');
        break;
      case '--id':
        opts.id = takeValue(argv, ++i, '--id');
        break;
      case '--index-repo':
        opts.indexRepo = takeValue(argv, ++i, '--index-repo');
        break;
      case '--index-branch':
        opts.indexBranch = takeValue(argv, ++i, '--index-branch');
        break;
      case '--index-file':
        opts.indexFile = takeValue(argv, ++i, '--index-file');
        break;
      case '--skip-probe':
        opts.skipProbe = true;
        break;
      case '--no-index':
        opts.noIndex = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      case '--force':
        opts.force = true;
        break;
      case '--json':
        opts.json = true;
        break;
      default:
        throw new CliValidationError(`未知参数：${arg}`);
    }
  }
  return opts;
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '-h' || command === '--help') {
    printUsage();
    return;
  }

  const opts = parseFlags(rest);
  if (opts.help) {
    printUsage();
    return;
  }

  if (command !== 'plugin' && command !== 'server') {
    throw new CliValidationError(`未知命令：${command}`);
  }
  if (command === 'plugin' && !opts.id) {
    throw new CliValidationError('plugin 命令必须提供 --id <plugin-id>');
  }

  const core = await loadReleaseCore(opts.coreDir);
  const apiClient = new core.GitHubApiClient();

  const result =
    command === 'plugin'
      ? await runCpPluginRelease({ ...opts, core }, apiClient)
      : await runCpServerRelease({ ...opts, core }, apiClient);

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const mode = result.dryRun ? 'DRY-RUN' : 'LIVE';
    console.log(
      `[${mode}] ${result.channel} ${result.id} v${result.version} (${result.tag}) -> ${result.releaseRepo}` +
        (result.indexRepo
          ? ` | index: ${result.indexRepo}/${result.indexPath} (${result.versionPolicy?.status})`
          : ''),
    );
  }
}

main().catch((err) => {
  const code = err?.code ? `[${err.code}] ` : '';
  console.error(`ERROR: ${code}${err?.message || String(err)}`);
  process.exit(1);
});
