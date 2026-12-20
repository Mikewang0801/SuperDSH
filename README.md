<div align="center">

<img src="apps/web/public/favicon-dark.svg" width="104" alt="SuperDSH 标志">

# SuperDSH

**更自由的探索未至之境 | 模块化、可观测、全场景的个人 AI 智能体工作台**

**[简体中文](README.md) | [English](README.en.md)**

[![仓库](https://img.shields.io/badge/SuperDSH-Mikewang0801-4F7CFF?style=flat-square&logo=github)](https://github.com/Mikewang0801/SuperDSH)
[![发行版](https://img.shields.io/badge/多平台发行-Windows%20%7C%20macOS%20%7C%20Linux-2563EB?style=flat-square)](https://github.com/Mikewang0801/SuperDSH/releases)
[![架构](https://img.shields.io/badge/架构-x64%20%7C%20arm64-334155?style=flat-square)](https://github.com/Mikewang0801/SuperDSH/actions/workflows/superdsh-release.yml)
[![基线](https://img.shields.io/badge/基线-DSHU%202026.12.19.0%20%2F%20DSH%200.3.0--rc.4-15803D?style=flat-square)](product.json)
[![许可](https://img.shields.io/badge/许可-GPL--3.0--or--later-A16207?style=flat-square)](LICENSE)

[为什么选择 SuperDSH](#为什么选择-superdsh) | [独家八大增强](#superdsh-独家八大增强) | [七大专业模式](#一七大智能体模式矩阵) | [用量可视化](#二kettu-风格-token-用量统计看板) | [下载与打包](#多平台安装包下载与发布) | [架构设计](#插件化架构总览) | [内测反馈群](#内测交流与问题反馈) | [Star History](#star-history) | [致谢](#致谢与开源许可)

</div>

---

**SuperDSH** 基于开源桌面智能体工作台 [Water-Run/deepseek-harness-uncensored](https://github.com/Water-Run/deepseek-harness-uncensored)（DSHU）与 DeepSeek Harness 内核构建，定位于打造一套 **真正可观测、多模型自由切换、支持声控交互与移动端随行协作、同时保持上游低冲突可升级** 的下一代个人智能体旗舰发行版。

不同于直接硬改核心源码的传统魔改分支，SuperDSH 坚持 **插件优先（Route A）** 工程哲学：品牌视觉、扩展模式、Kettu 风格统计看板、零密钥语音交互、社区插件市场与远程移动端桥接均以独立插件模块运行在 `plugins/` 目录，由核心打包脚本自动装配进 Web 与跨平台桌面安装器。

> [!TIP]
> 如果你正在寻找既完整保留 **dsh-purge 1.8.16 破甲体验、电脑操作（Computer Use）、网安/逆向专项工具链（REA 7.2.0 + Seep 345 篇参考库 + Kuna）、旁问/随问协作与跨对话记忆**，又补齐了 **多模型工作流编排（模拟预览 + 原生 Spawn 真实执行）、七大模式、全局 Token 热力图、多服务商模板、全文搜索与语音交互** 的独立个人工作台，SuperDSH 就是开箱即用的终点站。

## 🎬 产品演示视频

https://github.com/user-attachments/assets/fb1b46cb-0cb3-4caf-999c-f75a5cc48c9c

---

## 为什么选择 SuperDSH

| 能力维度 | 原版 DeepSeek Harness | 上游 DSHU | **SuperDSH（本仓库）** |
| --- | --- | --- | --- |
| 对话与代码基座 | 基础工作区 | 内置 dsh-purge / 网安 / 逆向 / 写作 4 模式与 0.3.0-rc.4 电脑操作 | 完整融合 0.3.0-rc.4 电脑操作与 4 模式 + 新增 **深度研究 / 代码审查 / 纯对话**（共 7 模式） |
| 多模型工作流编排 | 无 | 无 | **独立「工作流」可视化工作台**（DAG 流程图 / 强制换模型交叉复核 / 人工审批与限次退回 / 默认模拟预览 + 显式开启原生 Spawn 真实执行） |
| 全局 Token 观测 | 单会话简要统计 | 底栏金额估算与窗口限额 | **Kettu 风格跨会话可视化看板**（2x2 KPI / 小时堆叠 / 圆环图 / 12 个月热力图 / JSON 与 CSV 导出） |
| 第三方模型接入 | 手动逐项填写 | 基础模型配置面板 | **8 大常用 API 模板一键快填** + 目录服务商多维筛选 + 自动协议探测 |
| 历史记录检索 | 滚动翻找 | 需手动开启实验检索 | **侧边栏开箱即用全文检索**（惰性 SQLite `first-search`，零启动阻塞） |
| 语音输入与朗读 | 云端按量计费插件 | 需账号与云端开关 | **浏览器原生零密钥语音套件**（`Alt+V` 听写 + 回复清洗分段倍速朗读 + 独立设置页） |
| 扩展与移动协作 | 官方内置开关 | 基础远端访问 | **社区插件市场** + **Agents Anywhere 手机远程控制** + **几何品牌视觉** |
| 代码可维护性 | 闭源上游内核 | 深度定制仓库 | **Route A 插件隔离架构** + 一键全平台 GitHub Actions Release 打包流水线 |

---

## SuperDSH 独家八大增强

### 一、七大智能体模式矩阵

在 DSHU 原生 **缺省 / 网安 / 逆向 / 写作** 四模式基础上，[superdsh-presets](plugins/superdsh-presets/src/presets.ts) 扩展了三大高频日常与研发专用模式，覆盖从底层安全审计到零工具纯对话的全部场景：

<div align="center">
  <img src="docs/assets/superdsh/seven-modes.png" width="840" alt="SuperDSH 七大模式选择器实机截图">
  <p><sub>实机截图：新会话与模式选择器中完整集成的 7 大专业模式</sub></p>
</div>

| 模式 | 来源 | 工具边界与权限特点 | 最佳适用场景 |
| --- | --- | --- | --- |
| **缺省（Default）** | DSHU 原生 | 完整读写文件、命令行、检索与子任务拆解 | 日常全栈开发、缺陷修复与自动化工程交付 |
| **网安（Security）** | DSHU 原生 | 7 类实战手册 + `.security/` 案件记录 + 独立出口代理 | Web 渗透审计、漏洞复现、合规检查与加固验证 |
| **逆向（Reverse）** | DSHU 原生 | 8 类逆向手册 + 内置 REA 7.2.0、Seep 345 篇参考库与 Kuna 反编译器 | ELF / PE / Mach-O 二进制分析、协议逆向与固件解码 |
| **写作（Writing）** | DSHU 原生 | 7 类写作手册 + `story/` 设定集与文风卡，禁用终端工具 | 长篇小说、剧本续写、设定连续性校对 |
| **深度研究（Research）** | **SuperDSH 新增** | 默认只读本地工作区 + 禁止改写代码 + 结构化综述引导 | 文献/技术调研、竞品对比与架构可行性报告 |
| **代码审查（Review）** | **SuperDSH 新增** | 严格只读审查 + 禁止执行破坏性修改 + 隐患分级清单 | Pull Request 代码评审、安全隐患排查与重构评估 |
| **纯对话（Chat）** | **SuperDSH 新增** | 极简上下文，不挂载重型工具链，降低 Token 与延迟开销 | 即时问答、文字润色、头脑风暴与灵感碰撞 |

---

### 二、Kettu 风格 Token 用量统计看板

灵感来自 Kettu AI 的高信息密度暗色视觉规范，[superdsh-usage](plugins/superdsh-usage/src/index.ts) 直接通过 `ctx.sessionQuery` 扫描真实本地会话日志并去重回放重试事件，拒绝任何虚假占位数据：

<div align="center">
  <img src="docs/assets/superdsh/usage-dashboard.png" width="840" alt="SuperDSH Kettu 风格 Token 用量统计看板">
  <p><sub>实机截图：真实本地日志驱动的跨会话 Token、请求数、费用估算与小时堆叠图</sub></p>
</div>

- **实时 2x2 KPI 矩阵**：展示当前时间窗内总 Token、请求次数、公开费率估算费用、缓存命中率与预计节省金额，并内嵌趋势迷你柱状图（Sparkline）与 Token 构成比。
- **每小时用量堆叠图**：按模型色块堆叠展示 24 小时逐时消耗，并自动标出当前时刻标记线与历史最忙时段均值对比。
- **四维明细圆环与数据表**：支持在 **模型 / 项目 / 模式 / 请求类型** 之间一键下钻，精准定位哪一个工程或模式消耗最多配额；未公开费率的第三方自定义模型严谨显示 `无价格`，绝不虚构账单。
- **12 个月活跃热力图与 30 天时段分布**：自动统计总活跃天数、连续使用天数（Current / Longest Streak）与最活跃星期分布，右上角支持一键导出 **JSON / CSV** 原始明细。

---

### 三、多模型自定义 API 模板与目录筛选

针对日常高频切换本地大模型与第三方中转站的需求，[ui-settings-models](packages/client/ui-settings-models/src/client/provider-presets.ts) 进行了深度效率升级：

<div align="center">
  <img src="docs/assets/superdsh/models-templates.png" width="840" alt="多模型设置页一键模板与协议筛选">
  <p><sub>实机截图：一键填充常用服务商预设地址与 API 协议</sub></p>
</div>

- **8 大主流模板一键填入与连通探测**：内置 **Ollama**、**LM Studio**、**硅基流动（SiliconFlow）**、**火山方舟（Volcengine）**、**阿里百炼（Bailian）**、**OpenAI 中转**、**Anthropic 中转**、**Gemini 中转** 快捷胶囊；支持选中态高亮、切至带密钥模板时自动清除旧占位密钥并聚焦输入框，以及行内「测试连通」一键探测端点可用模型。
- **7 模式视觉与记忆全面一致**：扩展缺省 / 网安 / 逆向 / 写作 / 深度研究 / 代码审查 / 纯对话全 7 模式的独立视觉强调色，新会话模式记忆完整覆盖全部 7 种模式，且 Token 用量看板与导出严格跟随账户余额隐私开关。
- **代理穿透与内网隔离**：社区插件市场全面支持环境变量 HTTPS 代理与 SSRF 防护；桌面端继承登录环境代理并自动豁免本机及局域网（`10.*` / `172.16.*` / `192.168.*`），确保手机远程配对稳定直连。
- **目录服务商分类筛选**：支持在内置模型与自定义提供商之间按分类快速检索，支持连通性测试与可用模型列表动态拉取。

---

### 四、侧边栏跨会话全文检索

通过 [Web 组合补丁](packages/bundle/web-app/cordis.patch.yml) 将 `session-query-sqlite` 以 `openAt: first-search` 惰性策略融入默认桌面/Web 运行时：

<div align="center">
  <img src="docs/assets/superdsh/sidebar-search.png" width="760" alt="侧边栏跨会话全文搜索实机截图">
  <p><sub>实机截图：首次点击搜索时惰性激活内存索引，秒级定位历史对话片段</sub></p>
</div>

- 启动阶段零额外耗时，避免未搜索时提前占用内存或磁盘句柄。
- 输入关键词即可跨全部历史工作区检索正文与助手回复摘要，点击条目直达原对话上下文。

---

### 五、浏览器原生语音输入与回复朗读套件

[superdsh-voice](plugins/superdsh-voice/src/index.ts) 提供了一套 **零云端密钥、零额外计费、兼容任意接入模型** 的全双工语音辅助能力：

<div align="center">
  <img src="docs/assets/superdsh/voice-controls.png" width="840" alt="SuperDSH 语音输入与回复朗读控件截图">
  <p><sub>实机截图：输入框右侧语音听写按钮与助手回复操作栏朗读按钮</sub></p>
</div>

- **快捷语音听写（`Alt+V`）**：在输入框工具栏集成麦克风开关，支持实时流式中间结果预览，说完自动插入当前草稿位置。
- **回复智能清洗分段朗读**：后端接口 `/api/superdsh-voice/message` 读取完整 Markdown 回复后，[speech-text.ts](plugins/superdsh-voice/src/speech-text.ts) 自动过滤冗余链接、表格分隔线与围栏代码块（可配简化为“代码片段”），按中英文句读切分为有界片段，配合修复后的非阻塞 `SpeechSynthesis` 播放队列，在输入框上方停靠条中提供 **分段进度、暂停/继续、倍速切换（0.85x 至 1.75x）与立即停止** 控制。
- **独立语音设置页与试听**：在 **设置 -> 语音** 中可自由选择识别语言（自动 / 中文 / English / 日本語）、系统发音人、语速、音调、代码块播报开关并即时试听。
- **环境兼容性说明**：浏览器原生 `SpeechSynthesis` 离线调用系统发音人（Windows 系统可直接在内嵌窗口及 Edge / Chrome 使用）；浏览器原生麦克风识别 `webkitSpeechRecognition` 推荐在 **Windows Edge** 或具备语音服务连通性的 Chrome 中使用，若需完全离线语音识别亦可随时在 **设置 -> 插件** 中启用内置 SenseVoice 本地模型。

---

### 六、社区扩展、远程控制与品牌标识

| 扩展模块 | 目录 | 功能亮点 |
| --- | --- | --- |
| **社区插件市场** | `plugins/dsh-community-market` | 在左侧导航栏提供“插件市场”专属面板，支持分类浏览、安装与热加载管理 |
| **移动端远程控制** | `plugins/agents-anywhere-bridge` | 通过 Agents Anywhere 桥接协议在手机端与桌面/Web 会话实时同步、远程下发指令 |
| **SuperDSH 品牌体系** | `plugins/superdsh-brand` | 重构几何蓝紫标志与 `SuperDSH UNCENSORED` 侧栏字标、Web Manifest 与图标资源 |

---

## 完整继承 DSHU 与内核强力特性

<details>
<summary>展开查看完整继承的破甲、安全、逆向、创作与协同功能列表</summary>

1. **开箱即用破甲提示词**：内置 `dsh-purge Community v1.7.26`，无需手动寻找或维护外部提示词。
2. **高阶协同指令**：
   - **旁问 `/side`**：在不打断主线长任务的前提下，在右侧同步主线已完成上下文继续多轮讨论，支持附图与独立上下文清理。
   - **随问 `/btw`**：只读透视主线当前进行中步骤，以轻量卡片汇报进度与报错含义。
   - **输入预测**：停顿输入自动补全灰色后半句，按 `Tab` 一键采用。
3. **网安与逆向基础设施**：
   - 独立 `.security/` 与 `.reverse/` 案件目录、HTTP 代理隔离日志、可选目标保护规则，以及自带 Frida 绑定与 Kuna 反编译器的 REA 7.0.0 沙盒分析进程。
4. **费用与跨对话记忆**：
   - 余额采样曲线（15s 周期 / 24h / 7d / 30d）、多窗口额度限制（15 分钟至 30 天六档可控拦截）与按工作区及模式隔离的跨对话记忆提炼。
5. **工程与安全护栏**：
   - 日出日落自动深浅色切换、会后彻底清理、PowerShell 防误删守卫与无界面运行时导出（`export-headless`）。

</details>

---

## 多平台安装包下载与发布

### 1. 预编译安装包下载

前往 **[Releases 页面](https://github.com/Mikewang0801/SuperDSH/releases)**（最新稳定版推荐 **[v2026.12.13.1](https://github.com/Mikewang0801/SuperDSH/releases/tag/v2026.12.13.1)**）获取对应操作系统的分发包：

| 平台 | 架构 | 制品格式 | 适用说明 |
| --- | --- | --- | --- |
| **Windows** | `x64` | `SuperDSH-<tag>-win-x64-setup.exe` / `portable.zip` | 图形安装程序（NSIS）与免安装绿色便携包 |
| **macOS** | `arm64`（Apple Silicon） | `SuperDSH-<tag>-mac-arm64.dmg` / `.zip` | M1 / M2 / M3 / M4 系列 Mac 原生桌面包 |
| **macOS** | `x64`（Intel） | `SuperDSH-<tag>-mac-x64.dmg` / `.zip` | Intel 芯片 Mac 原生桌面包 |
| **Linux** | `x64` | `SuperDSH-<tag>-linux-x64.deb` / `.rpm` / `.tar.gz` | Ubuntu / Debian、Fedora / RHEL 与免安装压缩包 |
| **Linux** | `arm64` | `SuperDSH-<tag>-linux-arm64.deb` / `.tar.gz` | ARM64 Linux 发行版桌面包（如 Ubuntu ARM64 / 树莓派等） |
| **Web / CLI 插件包** | 跨平台 | `SuperDSH-<tag>-plugins-bundle.tar.gz` | 全部 6 个定制插件 `.tgz` 校验归档与本地 Web 启动脚本 |

> [!NOTE]
> CI 默认构建无硬件代码签名证书版本（`unsigned`），首次打开安装器若遇到 Windows SmartScreen 或 macOS“无法验证开发者”提示，按下方对应系统步骤一键放行即可。

---

### 2. 各系统详细安装指南

#### Windows（64 位 `x64`）

- **方式一：标准安装版（推荐）**
  1. 下载 `SuperDSH-v2026.12.13.1-win-x64-setup.exe`。
  2. 双击运行安装向导（如弹出 **Windows 已保护你的电脑 / SmartScreen** 蓝色提示框，点击左下角 **“更多信息” -> “仍要运行”**）。
  3. 按向导选择安装路径并完成安装，从桌面快捷方式或开始菜单启动 **`DeepSeek Harness Uncensored`**。
- **方式二：绿色免安装便携版**
  1. 下载 `SuperDSH-v2026.12.13.1-win-x64-portable.zip`。
  2. **完整解压**到一个不含过深层级或特殊限制的目录（例如 `D:\SuperDSH\`，请勿在压缩包内直接双击）。
  3. 进入解压目录，双击运行 **`DeepSeek Harness Uncensored.exe`** 即可使用。

#### macOS（Apple Silicon `arm64` / Intel `x64`）

- **版本选择**：M1 / M2 / M3 / M4 芯片 Mac 请下载 **`mac-arm64`**；老款 Intel 芯片 Mac 请下载 **`mac-x64`**（可在桌面左上角 `苹果菜单 -> 关于本机` 中确认芯片类型）。
- **安装步骤**：
  1. 推荐下载 `.dmg`（或 `.zip` 解压），双击打开后将 **`DeepSeek Harness Uncensored.app`** 拖入 **`应用程序（Applications）`** 文件夹。
  2. 由于社区版未附带 Apple 付费开发者公证签名，首次打开若提示 **“无法验证开发者” / “已损坏，无法打开”**，请在终端执行一次放行命令移除隔离属性：
     ```bash
     xattr -cr "/Applications/DeepSeek Harness Uncensored.app"
     ```
     或者前往 **系统设置 -> 隐私与安全性**，在最下方点击 **“仍要打开”**。

#### Linux（`x64` / `arm64`）

- **Ubuntu / Debian / Linux Mint 等 `.deb` 系（支持 `x64` 与 `arm64`）**：
  ```bash
  # x64 架构示例
  sudo apt update
  sudo apt install -y ./SuperDSH-v2026.12.13.1-linux-x64.deb

  # arm64 架构示例
  sudo apt install -y ./SuperDSH-v2026.12.13.1-linux-arm64.deb
  ```
- **Fedora / RHEL / Rocky / openSUSE 等 `.rpm` 系（`x64`）**：
  ```bash
  sudo dnf install -y ./SuperDSH-v2026.12.13.1-linux-x64.rpm
  ```
- **其他发行版（Arch / Manjaro / 免安装便携运行）**：
  ```bash
  tar -xzf SuperDSH-v2026.12.13.1-linux-x64.tar.gz -C ~/Applications
  cd ~/Applications/deepseek-harness-uncensored*
  ./deepseek-harness-uncensored
  ```
  > 若部分精简 Linux 桌面环境因 `chrome-sandbox` 权限问题无法拉起界面，可在启动命令后附加 `--no-sandbox` 参数。

#### Web / CLI 便携插件包（`plugins-bundle.tar.gz`）

如果你希望在无桌面环境的服务器或源码工作区里直接启动 Web 工作台并加载全套 6 个 SuperDSH 插件：
```bash
tar -xzf SuperDSH-v2026.12.13.1-plugins-bundle.tar.gz
cd SuperDSH-plugins-bundle
sha256sum -c SHA256SUMS.txt
```
`tarballs/` 内包含全部 6 个可独立安装的 `.tgz` 插件包，配套 `start-superdsh-web.sh` 供源码工作区一键拉起本地 Web 服务。

#### 下载完整性校验（可选，读取 `SHA256SUMS.txt`）

从 Releases 下载安装包与 `SHA256SUMS.txt` 到同一目录后，可使用对应命令核对哈希：
- **Windows PowerShell**：
  ```powershell
  Get-FileHash .\SuperDSH-v2026.12.13.1-win-x64-setup.exe -Algorithm SHA256
  ```
- **macOS**：
  ```bash
  shasum -a 256 SuperDSH-v2026.12.13.1-mac-arm64.dmg
  ```
- **Linux**：
  ```bash
  sha256sum -c --ignore-missing SHA256SUMS.txt
  ```

#### 首次启动 3 步快速上手

1. **选择工作区**：进入首页后点击 **选择工作区**，指定任意本地项目目录或新建空白工作目录。
2. **接入模型服务**：打开 **设置 -> 模型**，既可登录官方账号，也可直接使用 **Ollama / LM Studio / 硅基流动 / 火山方舟 / 阿里百炼 / OpenAI / Anthropic / Gemini 中转** 8 大一键模板填入 Base URL 与 API Key。
3. **体验 SuperDSH 增强能力**：在输入框上方切换 **7 大专业模式**、左侧栏点击 **插件市场 / 用量统计 / 全文搜索**，或点击麦克风图标（`Alt+V`）启用零密钥语音听写与回复朗读。

### 3. 一键在 GitHub Actions 云端自动制作全平台安装包

本仓库已内置免自建 Runner 的全平台云端打包工作流 **[superdsh-release.yml](.github/workflows/superdsh-release.yml)**：

- **方式 A（推荐，推送版本标签自动打包并发布 Release）**：
  ```bash
  git tag v2026.12.13.1
  git push origin v2026.12.13.1
  ```
- **方式 B（GitHub 网页端手动点按钮触发或按单平台补包）**：
  打开仓库 `Actions -> SuperDSH Multi-Platform Release -> Run workflow`，支持填写版本号、选择目标平台矩阵（`all` / `windows-and-linux-x64` / `windows` / `linux-x64` / `linux` / `macos`）、是否构建 macOS Intel 以及是否设为草稿；构建完成后自动合并产出全套安装包与 `SHA256SUMS.txt` 校验表并挂载到 Releases。

### 4. 本地开发与从源码打包命令

```bash
# 安装工作区依赖
pnpm install --frozen-lockfile

# 编译全部 6 个 SuperDSH 定制插件
pnpm run build:plugins

# 校验全量定制插件 npm tarball 完整性（不打包桌面端也可秒级验证）
pnpm run verify:superdsh-pack

# 校验 TypeScript 路径别名
pnpm run verify-tsconfig-paths

# 启动本地 Web 工作台预览
pnpm run dsh web --no-open --host 127.0.0.1 --port 58612

# 本地桌面端无签名打包（需在对应目标操作系统环境执行，详见 apps/desktop/README.md）
pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:mac:arm64:unsigned
```

---

## 插件化架构总览

```mermaid
flowchart LR
  subgraph Core["基础内核与上游能力"]
    DSH["DeepSeek Harness 0.2.3-alpha.4\nCordis / Typert / SessionQuery / WebServer"]
    DSHU["DSHU 2026.12.11.0\ndsh-purge v1.7.26 / 网安 / 逆向 REA 7.0.0 / 写作"]
  end

  subgraph Plugins["SuperDSH 独立插件层 (plugins/)"]
    Brand["superdsh-brand\n品牌标志与视觉识别"]
    Presets["superdsh-presets\n研究 / 审查 / 纯对话三模式"]
    Usage["superdsh-usage\nKettu 用量统计与导出"]
    Voice["superdsh-voice\n原生语音听写与分段朗读"]
    Market["dsh-community-market\n社区插件市场"]
    Bridge["agents-anywhere-bridge\n移动端远程控制桥接"]
  end

  subgraph Patches["最小核心增强"]
    Search["session-query-sqlite\n侧边栏惰性全文检索"]
    Models["ui-settings-models\n8 大自定义 API 模板快填"]
  end

  subgraph Release["多平台打包与分发流水线"]
    Pack["package-target.ts + superdsh-package.mjs\n插件自动汇编为桌面本地 Closure"]
    CI["GitHub Actions superdsh-release.yml\nWindows / macOS / Linux 安装器矩阵发布"]
  end

  Core --> Plugins
  Core --> Patches
  Plugins --> Pack
  Patches --> Pack
  Pack --> CI
```

日常跟随上游更新只需执行：

```bash
git fetch upstream && git checkout superdsh && git rebase upstream/main
pnpm install --prefer-offline && pnpm run build:plugins
```

---

## 内测交流与问题反馈

欢迎加入 **SuperDSH 内测群** 反馈安装、运行、插件兼容性或体验改进建议，帮助我们持续打磨后续版本；也欢迎直接在 **[GitHub Issues](https://github.com/Mikewang0801/SuperDSH/issues)** 提交问题与需求。

<div align="center">
  <img src="docs/assets/superdsh/beta-wechat-group.jpg" width="280" alt="SuperDSH 微信内测群二维码">
  <p><sub>微信扫码加入「SuperDSH 内测群」（微信群二维码 7 天内有效；如已过期，请在 GitHub Issues 留言获取最新二维码）</sub></p>
</div>

---

<a id="star-history"></a>

## 🌟 Star History

<a href="https://www.star-history.com/#Mikewang0801/SuperDSH&type=date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Mikewang0801/SuperDSH&type=date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=Mikewang0801/SuperDSH&type=date" />
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=Mikewang0801/SuperDSH&type=date" />
  </picture>
</a>

---

## 致谢与开源许可

SuperDSH 的诞生站在诸多优秀开源项目与社区创作者的肩膀之上：

- **[DeepSeek](https://github.com/deepseek-ai/deepseek-harness)**：提供原始的 DeepSeek Harness 内核与插件框架（[MIT 许可](LICENSES/deepseek-harness-MIT.txt)）。
- **[Water-Run / DeepSeek Harness Uncensored (DSHU)](https://github.com/Water-Run/deepseek-harness-uncensored)**：提供卓越的桌面智能体基线、四模式设计、旁问/随问协作与桌面构建工程体系。
- **[dsh-purge Community](https://github.com/kingcharleslzy-ai/dsh-purge)**（承继原作者小杨 YuJunZhiXue 与社区维护者）：提供内置破甲提示词体系与 [v1.7.26](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.7.26) 机制。
- **[REA](https://github.com/morluto/rea) 与 [Kuna](https://github.com/Noelo-Lab/kuna)**：提供二进制逆向分析工具集与零外部依赖反编译器能力。
- **[KettuAI/Kettu](https://github.com/KettuAI/Kettu)**：为 SuperDSH 全局 Token 用量看板（`superdsh-usage`）提供了高密度暗色数据可视化与热力图设计灵感。
- **Agents Anywhere 生态贡献者**：提供移动端桥接与社区插件发现组件灵感。

本项目继续遵循 **[GPL-3.0-or-later](LICENSE)** 协议开源，上游与第三方组件各自保留其原始许可与署名声明。
