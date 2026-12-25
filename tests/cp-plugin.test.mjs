import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildCpPluginEntryTemplate,
  loadCpPluginManifest,
  packAndVerifyCpPlugin,
  runCpPluginRelease,
} from '../lib/cp-plugin.mjs';
import { REPO_ROOT, loadReleaseCore } from '../lib/load-core.mjs';

function createPluginFixture(dir, overrides = {}) {
  const repo = path.join(dir, 'repo');
  const pluginId = overrides.id ?? 'comfyui-colab';
  const pluginDir = path.join(repo, 'plugins', pluginId);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.mkdirSync(path.join(repo, 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'workflows', 'default.json'), '{"nodes":[]}');
  fs.writeFileSync(
    path.join(pluginDir, 'plugin.json'),
    JSON.stringify({
      id: pluginId,
      name: 'ComfyUI × Colab',
      description: 'Scenario plugin',
      version: '0.9.3',
      protocol_version: 1,
      executable: `${pluginId}-plugin.exe`,
      workflows_subdir: 'workflows',
      tags: ['Colab'],
      ...overrides,
    }),
  );

  const fakeBin = path.join(dir, `${pluginId}-plugin.exe`);
  fs.writeFileSync(fakeBin, 'MZ-fake-cp-plugin');
  return { repo, pluginId, fakeBin };
}

test('loadReleaseCore dynamically loads Layer-1 core and rejects missing directory', async () => {
  const core = await loadReleaseCore();
  assert.equal(typeof core.publishRelease, 'function');
  assert.equal(typeof core.GitHubApiClient, 'function');
  assert.equal(typeof core.packZipDir, 'function');

  await assert.rejects(
    () => loadReleaseCore(path.join(os.tmpdir(), 'non-existent-release-core-dir-xyz')),
    /未找到通用发布内核入口文件/,
  );
});

test('loadCpPluginManifest validates strict SemVer, protocol_version, and plugin id', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-plugin-manifest-'));
  try {
    const { repo } = createPluginFixture(dir, { version: '1.2.3-beta.1' });
    await assert.rejects(
      () => loadCpPluginManifest(repo, 'comfyui-colab'),
      /正式发布仅允许三段式 SemVer/,
    );
    await assert.rejects(
      () => loadCpPluginManifest(repo, '../bad-id'),
      /插件 id 不合法/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('packAndVerifyCpPlugin packages zip + SHA256SUMS.txt and builds Compute Pilot catalog entry', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ch-cp-'));
  try {
    const { repo, pluginId, fakeBin } = createPluginFixture(dir);

    const packed = await packAndVerifyCpPlugin({
      repoDir: repo,
      pluginId,
      outDir: path.join(dir, 'out'),
      skipProbe: true,
      prebuiltBinPath: fakeBin,
    });

    assert.equal(packed.zipFacts.fileName, 'comfyui-colab-v0.9.3-windows-x86_64.zip');
    assert.equal(packed.sumsFacts.fileName, 'SHA256SUMS.txt');

    const entry = buildCpPluginEntryTemplate(packed.manifest);
    assert.equal(entry.protocolVersion, 1);
    assert.equal(entry.platforms['windows-x86_64'].executable, 'comfyui-colab-plugin.exe');
    assert.equal(entry.platforms['windows-x86_64'].sizeBytes, '{{assets[0].sizeBytes}}');
    assert.equal(entry.assets, '{{assets}}');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runCpPluginRelease publishes release and updates central compute-pilot-plugins catalog.json', async () => {
  const core = await loadReleaseCore();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rw-ch-cp-live-'));
  let catalogContent = JSON.stringify({
    generatedAt: '2026-12-15T00:00:00.000Z',
    plugins: [
      {
        id: 'comfyui-colab',
        name: 'ComfyUI × Colab',
        version: '0.9.2',
        tag: 'comfyui-colab-v0.9.2',
        protocolVersion: 1,
        platforms: {},
        assets: [],
      },
    ],
  });
  let uploadedCount = 0;
  const uploadedAssets = new Map();

  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyBuf = Buffer.concat(chunks);
      const bodyStr = bodyBuf.toString('utf8');
      const url = req.url || '';
      const parsedUrl = new URL(url, 'http://127.0.0.1');
      res.setHeader('Content-Type', 'application/json');

      if (
        req.method === 'GET' &&
        parsedUrl.pathname === '/repos/eucli-projects/compute-pilot-plugins/releases'
      ) {
        res.end(JSON.stringify([]));
        return;
      }
      if (
        req.method === 'GET' &&
        parsedUrl.pathname === '/repos/eucli-projects/compute-pilot-plugins/tags'
      ) {
        res.end(JSON.stringify([]));
        return;
      }
      if (req.method === 'GET' && url.includes('/contents/catalog.json')) {
        res.end(
          JSON.stringify({
            sha: 'sha-plugin-old-1',
            content: Buffer.from(catalogContent, 'utf8').toString('base64'),
          }),
        );
        return;
      }
      if (req.method === 'GET' && url.includes('/releases/tags/comfyui-colab-v0.9.3')) {
        res.statusCode = 404;
        res.end(JSON.stringify({ message: 'Not Found' }));
        return;
      }
      if (req.method === 'POST' && url.endsWith('/releases')) {
        res.statusCode = 201;
        res.end(
          JSON.stringify({
            id: 88,
            html_url: 'https://github.com/eucli-projects/cp-colab-plugin/releases/tag/comfyui-colab-v0.9.3',
            upload_url: `http://127.0.0.1:${server.address().port}/uploads/88{?name,label}`,
            assets: [],
          }),
        );
        return;
      }
      if (req.method === 'POST' && url.startsWith('/uploads/88')) {
        uploadedCount += 1;
        const assetName = parsedUrl.searchParams.get('name') || '';
        uploadedAssets.set(assetName, bodyBuf.length);
        res.statusCode = 201;
        res.end(JSON.stringify({ id: 800 + uploadedCount }));
        return;
      }
      if (req.method === 'PUT' && url.includes('/contents/catalog.json')) {
        const payload = JSON.parse(bodyStr);
        catalogContent = Buffer.from(payload.content, 'base64').toString('utf8');
        res.end(
          JSON.stringify({
            commit: { html_url: 'https://github.com/eucli-projects/compute-pilot-plugins/commit/def456' },
          }),
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: `Unhandled ${req.method} ${url}` }));
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { repo, pluginId, fakeBin } = createPluginFixture(dir);
    const api = new core.GitHubApiClient({
      releaseToken: 'ghs_release_token',
      indexToken: 'ghp_index_token',
      apiBaseUrl: `http://127.0.0.1:${server.address().port}`,
      probeAssetUrl: async (downloadUrl) => {
        const assetName = decodeURIComponent(new URL(downloadUrl).pathname.split('/').pop() || '');
        const contentLength = uploadedAssets.get(assetName);
        if (contentLength === undefined) {
          return {
            url: downloadUrl,
            finalUrl: downloadUrl,
            status: 404,
            ok: false,
            method: 'HEAD',
            contentLength: null,
          };
        }
        return {
          url: downloadUrl,
          finalUrl: downloadUrl,
          status: 200,
          ok: true,
          method: 'HEAD',
          contentLength,
        };
      },
    });

    const result = await runCpPluginRelease(
      {
        repoDir: repo,
        releaseRepo: 'eucli-projects/cp-colab-plugin',
        id: pluginId,
        prebuiltBinPath: fakeBin,
        skipProbe: true,
        core,
      },
      api,
    );

    assert.equal(result.channel, 'cp-plugin');
    assert.equal(result.dryRun, false);
    assert.equal(result.tag, 'comfyui-colab-v0.9.3');
    assert.equal(uploadedCount, 2);
    if (result.remoteVerification) {
      assert.equal(result.remoteVerification.ok, true);
    }

    const updated = JSON.parse(catalogContent);
    assert.equal(updated.plugins.length, 1);
    assert.equal(updated.plugins[0].version, '0.9.3');
    assert.equal(updated.plugins[0].protocolVersion, 1);
    assert.equal(
      updated.plugins[0].platforms['windows-x86_64'].executable,
      'comfyui-colab-plugin.exe',
    );
    assert.deepEqual(
      updated.plugins[0].versions.map((v) => v.version),
      ['0.9.2', '0.9.3'],
    );
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bin/cp-release.mjs supports --help and rejects missing --id for plugin subcommand', () => {
  const cliPath = path.join(REPO_ROOT, 'bin', 'cp-release.mjs');
  const helpRes = spawnSync(process.execPath, [cliPath, '--help'], { encoding: 'utf8' });
  assert.equal(helpRes.status, 0);
  assert.match(helpRes.stdout, /node bin\/cp-release\.mjs <command>/);

  const missingIdRes = spawnSync(process.execPath, [cliPath, 'plugin'], { encoding: 'utf8' });
  assert.equal(missingIdRes.status, 1);
  assert.match(missingIdRes.stderr, /VALIDATION_ERROR/);
});
