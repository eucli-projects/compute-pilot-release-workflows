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

## 本地测试与统一验证 / Testing & Verification

```bash
# Node.js 领域单测（默认回退同级 ../release-workflows）
RELEASE_CORE_DIR=../release-workflows npm test

# 快速本地自检（静态门禁 + 元自检 + Node 领域单测 + .dev-tools Go 单测）
go -C .dev-tools run ./cmd/run-actions --root .. verify-fast

# 离线全量验收（或运行 verify-all 经 ci-route 路由至云端 CI）
go -C .dev-tools run ./cmd/run-actions --root .. verify-all-local
```

完整动作清单见 [eucli-run.json](eucli-run.json)。

---

## 完整总目录 / Complete Directory

### 一、开发与治理支撑底座（[开发工具总索引](.dev-tools/README.md)）

| 模块 / 工具 | 干嘛的 | 什么时候翻阅 |
| --- | --- | --- |
| [共享支撑底座 (`common/`)](.dev-tools/common/README.md) | 零依赖公共支撑：自隔离会话、进程树回收、哨兵目录、零污染守卫、造数引擎与 CI 路由 | 维护或扩展仓库级验证原子时 |
| [跨平台动作执行器 (`run-actions`)](.dev-tools/cmd/run-actions/README.md) | 按 `eucli-run.json` 顺序或有界并行编排薄封装动作并带循环调用栈保护 | 维护分层验证入口时 |
| [云端 CI 路由器 (`ci-route`)](.dev-tools/cmd/ci-route/README.md) | 将 `verify-all` / `verify-instances` 默认路由云端 CI（跑完自动归档日志）并保留 `*-local` 兜底 | 排查云端验证路由或离线兜底时 |
| [云端日志滚动档案 (`ci-logs`)](.dev-tools/cmd/ci-logs/README.md) | 增量拉取最近 100 次云端测试与发版完整日志、作业耗时与汇总索引，自适应单仓/多分支空间落点并自带局部忽略 | 定期复盘云端耗时瓶颈、偶发抖动与历史失败根因时 |
| [测试数据生成器 (`eucli-testdata`)](.dev-tools/cmd/eucli-testdata/README.md) | 确定性外部目录测试数据生成器（`list` / `generate` / `clean`，推荐日常开发与排障使用） | 准备隔离测试数据时 |

### 二、独立验证原子（均可独立直调且自带负向反证）

| 验证原子 | 干嘛的 | 覆盖边界 |
| --- | --- | --- |
| [静态文档体检 (`verify-doc-check`)](.dev-tools/cmd/verify-doc-check/README.md) | `edm` 严格一跳文档门禁与双项负向反证 | 死链、野文档、一跳深度与依赖锚点 |
| [静态密钥扫描 (`verify-secret-scan`)](.dev-tools/cmd/verify-secret-scan/README.md) | `gitleaks` 三模式脱敏扫描与陷阱负向反证 | 工作区、暂存区、全历史与官方规则继承 |
| [静态代码检查 (`verify-static-lint`)](.dev-tools/cmd/verify-static-lint/README.md) | `gofmt`、`go build`、`go vet` 与 `golangci-lint` | `.dev-tools` Go 模块编译、类型与广义 Lint 门禁 |
| [单一事实源基线 (`verify-ssot`)](.dev-tools/cmd/verify-ssot/README.md) | 通用基线 + 模板提示：核对现存根清单版本一致性并输出单一事实源核查方向 | 多清单版本漂移拦截与 `template_baseline` 定制引导 |
| [多栈 Lint 配置基线 (`verify-lint-baseline`)](.dev-tools/cmd/verify-lint-baseline/README.md) | 通用基线 + 模板提示：递归核对现存 Rust/TS/Python 严格 Lint 基线（`LINT-09/10/11`） | 多栈配置检查与扩展清单引导 |
| [硬编码超时反模式基线 (`verify-timeout-baseline`)](.dev-tools/cmd/verify-timeout-baseline/README.md) | 通用基线 + 模板提示：全仓扫描非测试 Go 与 JS/TS 裸写硬编码超时（`AP-01`） | Go/JS/TS 硬编码超时拦截与定制引导 |
| [测试体系元自检 (`verify-test-system`)](.dev-tools/cmd/verify-test-system/README.md) | 校验测试治理体系自身全部技术栈无关硬规范 | 隔离、原子、配置基线、`CI-01`/`CI-02`、`SIZE-01`、`TPL-01`、一跳文档与洁净度 |
| [隔离与进程树自检 (`verify-isolation`)](.dev-tools/cmd/verify-isolation/README.md) | 真实探针黑盒验证五项隔离与进程树不变量 | 并发、锁/端口冲突、优先级、孙进程清零与零污染 |
| [测试数据基线与端到端验收 (`verify-testdata`)](.dev-tools/cmd/verify-testdata/README.md) | 通用基线 + 模板提示：校验 `eucli-testdata` 目录与全生命周期确定性契约，并提醒日常推荐用法及按仓接入业务主题 | `--static` 快检接入 `verify-static`，全套确定性/防重追加/路径守卫/安全回收与零污染黑盒验收接入 `verify-instances-local` |
| [可复现构建验收 (`verify-repro-build`)](.dev-tools/cmd/verify-repro-build/README.md) | 双目录独立缓存验证构建产物 SHA-256 逐字节一致 | `.dev-tools` 构建可复现性与通用归档差异定位 |
| [性能基准验收 (`verify-benchmark`)](.dev-tools/cmd/verify-benchmark/README.md) | 预热加多轮采样的中位数/P95 性能门禁原子 | 内置自基准与外部命令基准、绝对阈值与基线回归 |

### 三、按仓定制占位入口（运行即提示补全或删除）

| 占位入口 | 对应场景 | 处理方式 |
| --- | --- | --- |
| [功能正确性 (`verify-functional`)](.dev-tools/cmd/verify-functional/README.md) | `plugin.json` / `ServerVersion` 清单校验、打包、索引与 CLI 契约回归及属性/模糊测试 | 运行查看指引；就地补全后摘牌 |
| [子进程安全与进程树 (`verify-subprocess-safety`)](.dev-tools/cmd/verify-subprocess-safety/README.md) | `go build` 及插件/服务端二进制版本探测（`spawnSync`）的输出限流、超时与进程树清理 | 运行查看指引；就地补全后摘牌 |
| [安全策略判定 (`verify-security-policy`)](.dev-tools/cmd/verify-security-policy/README.md) | `pluginId` 校验、`workflows_subdir` 路径穿越守卫与保留目录拦截负向样本 | 运行查看指引；就地补全后摘牌 |
| [路径与文件名函数化归口 (`verify-path-centralization`)](.dev-tools/cmd/verify-path-centralization/README.md) | 协议路径、清单文件名与标准资产路径收口派生（去硬拼接） | 运行查看指引；就地补全后摘牌 |
