# SuperDSH 定制指南与发行打包参考

**SuperDSH** 是基于上游 [Water-Run/deepseek-harness-uncensored](https://github.com/Water-Run/deepseek-harness-uncensored) 构建的个人增强分支版本。整体采用**独立插件化架构（路线 A）**：新增定制功能均以 `plugins/` 下的双端 Cordis 插件或最小必要补丁实现，不改写上游核心引擎与原生 `README.md`，便于后续无冲突同步上游更新，也可随时作为迁移至全新独立 `superdsh` 发行仓库并制作多平台下载安装包的参考基线。

## 一、八个定制插件

| 模块 | 位置 | 核心能力说明 |
| --- | --- | --- |
| 1. 社区插件市场 | `plugins/dsh-community-market` | 新增侧边栏“插件市场”入口，支持社区扩展发现与挂载 |
| 2. 移动端远程控制 | `plugins/agents-anywhere-bridge` | 通过 Agents Anywhere 桥接插件实现手机端配对与远程会话控制 |
| 3. SuperDSH 品牌视觉 | `plugins/superdsh-brand` | 定制 `SuperDSH UNCENSORED` 几何标志与侧边栏字体标识 |
| 4. 扩展对话模式 | `plugins/superdsh-presets` | 在上游 缺省 / 网安 / 逆向 / 写作 基础外，扩展 **研究**、**审查**、**闲聊** 模式与专属提示词预设 |
| 5. Kettu 风格用量看板 | `plugins/superdsh-usage` | 基于真实本地会话日志与 `sessionQuery` 聚合的跨会话 Token / 请求 / 费用 / 缓存命中可视化仪表盘，支持导出 JSON 与 CSV |
| 6. 浏览器原生语音输入与朗读 | `plugins/superdsh-voice` | 输入框 `Alt+V` 原生语音识别与助手回复文本清洗 / 分句 / 倍速 / 暂停朗读，零云端密钥即可运行 |
| 7. 工作流工作台 v3 | `plugins/superdsh-workflow` | 左侧工作区自动挂接汇总会话与 4 项原生侧边栏状态插槽，对话内 `/workflow` 与横向建议/实时任务原地审批卡片，极简「运行 / 模板」分离竖向去噪画布，原生 Spawn 子会话跳转与完成回执 |
| 8. 双模型编排器 | `plugins/superdsh-orchestrator` | 在根会话中将规划、审阅和执行路由给各自的模型，支持执行前人工确认、按会话覆盖模型及子代理默认路由联动 |

Web 组合通过 `session-query-sqlite` 提供侧边栏跨会话正文检索。模型设置页提供 OpenAI、Anthropic、Gemini、Ollama 等自定义 API 模板和服务商筛选。

## 二、日常开发、构建与测试命令

所有定制插件需在启动或打包前先完成双端产物编译（Host ESM 与 Client CJS）：

```bash
# 1. 生成基础产物并构建八个定制插件
pnpm run build:artifacts
pnpm run build:plugins

# 2. 校验 TypeScript 路径别名和八个插件的打包清单
pnpm run verify-tsconfig-paths
pnpm run verify:superdsh-pack

# 3. 使用独立主目录启动本地 Web 预览
preview_home="$(mktemp -d)"
DSH_UNCENSORED_HOME="$preview_home" pnpm run dsh web --no-open --host 127.0.0.1 --port 58612
```

推荐在串行、有限内存配置下分别执行核心定制测试：

```bash
# Token 用量看板单元测试
pnpm --filter superdsh-usage exec vitest run --maxWorkers=1

# 语音输入与朗读文本清洗单元测试
pnpm --filter superdsh-voice exec vitest run --maxWorkers=1

# 工作流工作台 v3 宿主、客户端与停靠渲染单元测试
pnpm --filter superdsh-workflow run test

# 多模型自定义模板前端测试
pnpm --filter @deepseek-ai/dsh-client-ui-settings-models exec vitest run tests/provider-presets.client.spec.tsx --maxWorkers=1

# Web 组合清单与可选包兼容性回归
pnpm exec vitest run scripts/optional-bundles.spec.ts --maxWorkers=1
```

## 三、上游更新同步方法

本地 `upstream` 指向原仓库，`origin` 指向 SuperDSH 仓库。获取上游版本后逐条审核候选提交，在当前维护分支用 `git cherry-pick` 引入选定改动。需要适配插件接口时使用 `git cherry-pick -n`，核对修改后提交，保留原作者署名并记录上游版本和源提交。禁止整树合并或对上游分支执行 rebase，也禁止向发行仓库推送上游标签。按内核跟进策略记录取舍并运行相应验收。 [内核跟进策略](.agents/requirements/2026-12-01-kernel-tracking-policy.md)

## 四、后续独立仓库多平台安装包制作参考

当后续新开独立的 `superdsh` 仓库并准备面向 **Windows / macOS / Linux** 制作正式安装器、便携压缩包或自动更新分发制品时，请按以下关键路径与顺序执行：

### 1. 打包前置准备（关键）

桌面端打包脚本读取工作区编译产物与 `packages/bundle/web-app` 组合清单，正式打包前务必先执行：

```bash
pnpm install --frozen-lockfile
pnpm run build:artifacts
pnpm run build:plugins
pnpm run verify-tsconfig-paths
pnpm run verify:superdsh-pack
```

> 若仅先验证目录打包结构，可在 `apps/desktop/scripts/package-target.ts` 阶段检查最终产物目录，确保 `plugins/*/lib/{index.js,client.js}` 已完整落盘并包含在工作区打包清单内。

### 2. 核心打包与分发脚本位置

- 多平台主打包器：`apps/desktop/scripts/package-target.ts`
- 运行时装配与校验：`apps/desktop/scripts/prepare-dsh.ts`、`apps/desktop/scripts/prepare-package-set.ts`
- 发布归档与清单整理：`apps/desktop/scripts/collect-release.ts`
- GitHub Release 暂存上传：`apps/desktop/scripts/stage-github-release.ts`
- Electron Builder 配置：`apps/desktop/electron-builder.config.mjs`

### 3. 各平台无签名 / 目录打包参考命令

建议在对应目标操作系统（或 GitHub Actions `windows-latest` / `macos-latest` / `ubuntu-latest` 工作流矩阵）上运行各自原生构建命令：

```bash
# Windows x64（安装器与便携目录）
pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:dir

# Linux x64 / arm64（deb / rpm / tar.gz）
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:arm64:unsigned

# macOS Apple Silicon / Intel（dmg / zip / app）
pnpm --filter @deepseek-ai/dsh-desktop run package:mac:arm64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:mac:x64:unsigned

# 统一整理各平台产物至发布目录
pnpm --filter @deepseek-ai/dsh-desktop run deliver
```

### 4. 新建正式发行仓库时的品牌与更新源检查清单

- 修改 `product.json` 与 `apps/desktop/scripts/uncensored-update.mjs` 中的仓库 owner、更新 Feed URL 与发布标识，与上游更新频道彻底隔离。
- 检查 `.github/workflows/` 下的桌面端发布工作流，补充对应平台 GitHub Secrets（代码签名证书仅在启用签名发布时需要；`--unsigned` / `:unsigned` 脚本可直接生成可用测试安装包）。
- 清理或单独维护发行说明 `README.md` 与 Release Notes 模板，切勿将任何 `.env`、个人凭据或 `.superdsh-env/` 本地数据提交至版本库。
