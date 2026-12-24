# Compute Pilot Release Workflows

Compute Pilot 领域专属发布工作流仓库（Layer-2 Domain Release Layer），负责 **Compute Pilot 微内核服务端（`cp-server`）** 与 **Compute Pilot 场景插件（`cp-plugin`）** 的标准化编译、探测、打包、校验与发布编排。

Domain-isolated Layer-2 release workflows for **Compute Pilot** (`cp-server` & `cp-plugin`), stitched at runtime with the Layer-1 universal release core [`eucli-projects/release-workflows`](https://github.com/eucli-projects/release-workflows).

---

## 三层架构拼装 / 3-Layer Architecture

| 层级 / Layer | 仓库 / Repository | 职责 / Responsibility |
| --- | --- | --- |
| **Layer 1 (Core)** | `eucli-projects/release-workflows` | 零依赖物理发布内核（SemVer 校验、ZIP/SHA256、GitHub Release API、静态 JSON 索引引擎） |
| **Layer 2 (Domain)** | `eucli-projects/compute-pilot-release-workflows` | Compute Pilot 领域发布规则：`cp-plugin` 与 `cp-server` 的 Go 构建、二进制探测、资产编排与 `catalog.json` 映射 |
| **Layer 3 (Caller)** | 业务源码仓库（如 `compute-pilot` 或插件仓库） | 通过 `workflow_call` 触发正式发布或 Dry-Run 演练 |

在云端工作流执行时，单个 Publish Job 同时检出三层仓库并动态拼装：
1. 调用方仓库 → `caller/`
2. 本领域仓库 (`eucli-projects/compute-pilot-release-workflows`) → `domain/`
3. 通用发布内核 (`eucli-projects/release-workflows`) → `core/`

---

## 云端调用示例 / Cloud `workflow_call` Usage

### 1. 发布 Compute Pilot 插件 (`release-cp-plugin.yml`)

```yaml
jobs:
  release-plugin:
    uses: eucli-projects/compute-pilot-release-workflows/.github/workflows/release-cp-plugin.yml@main
    with:
      plugin_id: my-plugin
      index_repo: eucli-projects/compute-pilot-plugins
      index_branch: main
      index_file: catalog.json
      dry_run: false
      force: false
      domain_ref: main
      core_ref: main
    secrets:
      INDEX_REPO_TOKEN: ${{ secrets.INDEX_REPO_TOKEN }}
```

### 2. 发布 Compute Pilot 服务端 (`release-cp-server.yml`)

```yaml
jobs:
  release-server:
    uses: eucli-projects/compute-pilot-release-workflows/.github/workflows/release-cp-server.yml@main
    with:
      index_repo: '' # 默认回写调用方仓库自身的 catalog.json
      index_branch: main
      index_file: catalog.json
      dry_run: false
      force: false
      domain_ref: main
      core_ref: main
    secrets:
      INDEX_REPO_TOKEN: ${{ secrets.INDEX_REPO_TOKEN }}
```

---

## 本地可选 CLI 用法 / Optional Local CLI Usage

本地运行需准备同级或指定路径的 `eucli-projects/release-workflows` 内核目录（通过 `--core <dir>` 或环境变量 `RELEASE_CORE_DIR` 指定，默认回退至 `../release-workflows`）：

```bash
# 插件发布演练 (Dry-Run)
node bin/cp-release.mjs plugin \
  --core ../release-workflows \
  --repo /path/to/plugin-repo \
  --release-repo eucli-projects/my-plugin \
  --id my-plugin \
  --dry-run --json

# 服务端发布演练 (Dry-Run)
node bin/cp-release.mjs server \
  --core ../release-workflows \
  --repo /path/to/compute-pilot \
  --release-repo eucli-projects/compute-pilot \
  --dry-run --json
```

---

## 本地测试 / Local Tests

```bash
RELEASE_CORE_DIR=../release-workflows npm test
```
