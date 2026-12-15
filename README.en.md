<div align="center">

<img src="apps/web/public/favicon-dark.svg" width="104" alt="SuperDSH Logo">

# SuperDSH

**Explore Uncharted Territory Freely | Modular, Observable, Multi-Modal AI Agent Workbench**

**[简体中文](README.md) | [English](README.en.md)**

[![Repository](https://img.shields.io/badge/SuperDSH-Mikewang0801-4F7CFF?style=flat-square&logo=github)](https://github.com/Mikewang0801/SuperDSH)
[![Releases](https://img.shields.io/badge/Releases-Windows%20%7C%20macOS%20%7C%20Linux-2563EB?style=flat-square)](https://github.com/Mikewang0801/SuperDSH/releases)
[![Arch](https://img.shields.io/badge/Arch-x64%20%7C%20arm64-334155?style=flat-square)](https://github.com/Mikewang0801/SuperDSH/actions/workflows/superdsh-release.yml)
[![Base](https://img.shields.io/badge/Base-DSHU%202026.12.12.0%20%2F%20DSH%200.3.1-15803D?style=flat-square)](product.json)
[![License](https://img.shields.io/badge/License-GPL--3.0--or--later-A16207?style=flat-square)](LICENSE)

[Why SuperDSH](#why-superdsh) | [8 Exclusive Upgrades](#eight-superdsh-enhancements) | [7 Agent Modes](#1-seven-specialized-agent-modes) | [Usage Analytics](#2-kettu-inspired-token-usage-dashboard) | [Downloads & Packaging](#multi-platform-downloads-and-release-builds) | [Architecture](#modular-architecture-overview) | [Beta Feedback](#beta-community-and-feedback) | [Star History](#star-history) | [Credits](#credits-and-license)

</div>

---

**SuperDSH** is a personal flagship distribution built atop [Water-Run/deepseek-harness-uncensored](https://github.com/Water-Run/deepseek-harness-uncensored) (DSHU) and the DeepSeek Harness core. Its mission is to deliver an **observable, multi-provider, voice-enabled, mobile-accessible** AI agent workbench while keeping upstream merges clean and conflict-free.

Instead of hard-patching core runtime files, SuperDSH follows a **plugin-first (Route A)** architecture: branding, expanded presets, Kettu-style analytics, zero-key browser voice tools, community plugin marketplace, and mobile remote control all live as self-contained Cordis plugins inside `plugins/` and are automatically packed into desktop installers and Web builds.

> [!TIP]
> If you want all of DSHU's out-of-the-box capabilities (**dsh-purge prompts, Security / Reverse toolchains with REA 7.0.0 + Kuna, `/side` and `/btw` side conversations, and cross-session memory**) paired with **7 specialized agent modes, cross-session Token analytics, 1-click API provider templates, full-text sidebar search, and native speech controls**, SuperDSH gives you everything in one package.

## 🎬 Product Walkthrough Video

https://github.com/user-attachments/assets/fb1b46cb-0cb3-4caf-999c-f75a5cc48c9c

---

## Why SuperDSH

| Dimension | Stock DeepSeek Harness | Upstream DSHU | **SuperDSH (This Repository)** |
| --- | --- | --- | --- |
| Core & Modes | Basic workspace chat | Built-in Default, Security, Reverse, Writing modes | All 4 upstream modes + **Research**, **Review**, and **Chat** (7 modes total) |
| Token Observability | Per-session mini counter | Footer cost estimate & window spend limits | **Kettu-inspired global analytics dashboard** (2x2 KPIs, hourly stacks, breakdown donut, 12-month heatmap, JSON/CSV export) |
| Custom Model Setup | Manual form entry | Provider configuration drawer | **8 quick-fill API templates** (Ollama, LM Studio, SiliconFlow, Volcengine, Bailian, OpenAI/Anthropic/Gemini relays) + directory filtering |
| Session History Search | Manual scrolling | Hidden experimental flag | **Ready-to-use full-text sidebar search** via lazy in-memory SQLite (`openAt: first-search`) |
| Voice Dictation & TTS | Cloud key/account add-ons | Optional cloud-billed bundles | **Zero-key browser-native speech suite** (`Alt+V` dictation + Markdown-cleaned chunked read-aloud + dedicated Voice settings) |
| Ecosystem & Mobility | Official toggle list | Remote link support | **Community Plugin Market** + **Agents Anywhere mobile bridge** + **SuperDSH geometric brand identity** |
| Maintainability | Closed core releases | Deep core customizations | **Route A plugin isolation** + turnkey multi-OS GitHub Actions release pipeline |

---

## Eight SuperDSH Enhancements

### 1. Seven Specialized Agent Modes

Building on DSHU's original **Default**, **Security**, **Reverse**, and **Writing** modes, [superdsh-presets](plugins/superdsh-presets/src/presets.ts) contributes three tailored modes for read-only investigation, rigorous code review, and distraction-free conversation:

<div align="center">
  <img src="docs/assets/superdsh/seven-modes.png" width="840" alt="SuperDSH Seven Agent Modes Screenshot">
  <p><sub>Live capture: All 7 agent modes integrated seamlessly in the mode picker</sub></p>
</div>

| Mode | Origin | Tooling & Guardrails | Best For |
| --- | --- | --- | --- |
| **Default** | DSHU | Full file R/W, shell commands, web/search, subagents | Daily software development, bug fixes, end-to-end delivery |
| **Security** | DSHU | 7 field playbooks, `.security/` case logs, dedicated proxy routing | Web auditing, vulnerability reproduction, remediation verification |
| **Reverse** | DSHU | 8 RE playbooks + bundled REA 7.0.0 & Kuna decompiler | ELF / PE / Mach-O inspection, protocol analysis, firmware decoding |
| **Writing** | DSHU | 7 writing guides + `story/` bible & style cards (no shell tools) | Long-form fiction, scripts, character & continuity checks |
| **Research** | **SuperDSH** | Read-only workspace inspection, edits blocked, structured citation guidance | Deep technical investigation, literature synthesis, architecture briefs |
| **Review** | **SuperDSH** | Strict read-only auditing, zero destructive edits, severity checklist | Code reviews, architecture audits, hidden-bug hunting |
| **Chat** | **SuperDSH** | Minimal prompt context, heavy toolchains omitted | Fast Q&A, translation, copywriting, brainstorming at low token cost |

---

### 2. Kettu-Inspired Token Usage Dashboard

Inspired by Kettu AI's dense dark-mode telemetry design, [superdsh-usage](plugins/superdsh-usage/src/index.ts) aggregates real settled records directly from `ctx.sessionQuery` logs (respecting retries and inherited fork events, with zero mocked numbers):

<div align="center">
  <img src="docs/assets/superdsh/usage-dashboard.png" width="840" alt="SuperDSH Kettu-Inspired Token Usage Dashboard">
  <p><sub>Live capture: Cross-session KPIs, hourly stacked usage bars, breakdown table, and real log metrics</sub></p>
</div>

- **2x2 KPI Cards**: Displays total tokens, request count, estimated CNY cost from published DeepSeek rates, cache hit rate, estimated savings, inline sparklines, and a token-composition bar.
- **Hourly Stacked Usage Chart**: Visualizes hourly consumption colored by model with peak-hour highlights and an active-hour timeline marker.
- **4-Dimension Breakdown Donut & Table**: Switch between **Model**, **Project**, **Mode**, and **Request Type**; unpriced custom models honestly show `无价格 / No price` rather than fabricated estimates.
- **12-Month Activity Heatmap & 30-Day Distribution**: Tracks active days, current/longest streaks, busiest weekday, and supports instant **JSON / CSV** exports.

---

### 3. Multi-Provider API Templates & Catalog Filtering

[ui-settings-models](packages/client/ui-settings-models/src/client/provider-presets.ts) streamlines managing local inference engines and third-party OpenAI/Anthropic/Gemini compatible endpoints:

<div align="center">
  <img src="docs/assets/superdsh/models-templates.png" width="840" alt="Custom Model Templates UI Screenshot">
  <p><sub>Live capture: One-click provider templates auto-fill endpoints and API protocols</sub></p>
</div>

- **8 Ready-to-Use Templates**: One click fills standard base URLs and wire protocols for **Ollama**, **LM Studio**, **SiliconFlow**, **Volcengine Ark**, **Alibaba Bailian**, **OpenAI Relay**, **Anthropic Relay**, and **Gemini Relay**.
- **Provider Directory Filter**: Quickly filter between built-in providers and custom endpoints, probe live models, and inspect connection status.

---

### 4. Full-Text Sidebar Session Search

Configured cleanly via [packages/bundle/web-app/cordis.patch.yml](packages/bundle/web-app/cordis.patch.yml) (`openAt: first-search`), `session-query-sqlite` enables instant cross-session keyword search right inside the sidebar:

<div align="center">
  <img src="docs/assets/superdsh/sidebar-search.png" width="760" alt="Sidebar Full-Text Search Screenshot">
  <p><sub>Live capture: Lazy SQLite indexing searches across all workspace conversations with zero startup lag</sub></p>
</div>

- Zero startup overhead until your first search query.
- Matches user prompts and assistant replies across projects and jumps directly to the matching session.

---

### 5. Zero-Key Browser-Native Voice Dictation & Read-Aloud

[superdsh-voice](plugins/superdsh-voice/src/index.ts) adds microphone dictation and assistant message read-aloud without requiring any cloud speech API key or billing account:

<div align="center">
  <img src="docs/assets/superdsh/voice-controls.png" width="840" alt="SuperDSH Voice Dictation & Read-Aloud Controls">
  <p><sub>Live capture: Composer microphone toggle (`Alt+V`) and assistant action-row read-aloud control</sub></p>
</div>

- **Instant Dictation (`Alt+V`)**: Click the microphone button in the composer bar (or press `Alt+V`) for continuous speech-to-text with live interim preview and non-destructive draft insertion.
- **Markdown-Cleaned Chunked Read-Aloud**: `/api/superdsh-voice/message` fetches settled replies and strips links, tables, formatting tokens, and fenced code blocks via [speech-text.ts](plugins/superdsh-voice/src/speech-text.ts), splitting prose into bounded sentence chunks played sequentially over a non-blocking `SpeechSynthesis` queue with a docked control bar (**progress, Pause/Resume, 0.85x-1.75x speed cycling, Stop**).
- **Dedicated Voice Settings & Preview**: Configure dictation language (`auto`, `zh-CN`, `en-US`, `ja-JP`), OS TTS voice, speaking rate, pitch, code-block skipping, and live audio preview under **Settings -> Voice**.
- **Environment Note**: Native `SpeechSynthesis` runs offline using OS system voices (works directly on Windows Electron/webview/Edge/Chrome). Native `webkitSpeechRecognition` works best in **Windows Edge** or Chrome with speech endpoint connectivity; completely offline local transcription via SenseVoice remains toggleable anytime in **Settings -> Plugins**.

---

### 6. Community Market, Mobile Remote Control & Brand Identity

| Module | Location | Highlights |
| --- | --- | --- |
| **Community Plugin Market** | `plugins/dsh-community-market` | Adds a dedicated Plugin Market panel in the sidebar for browsing and managing extensions |
| **Mobile Remote Control** | `plugins/agents-anywhere-bridge` | Pairs desktop/Web runtime with the Agents Anywhere mobile companion for on-the-go control |
| **SuperDSH Visual Brand** | `plugins/superdsh-brand` | Supplies the geometric blue-violet mark, `SuperDSH UNCENSORED` wordmark, and Web manifest assets |

---

## Inherited DSHU & Kernel Capabilities

<details>
<summary>Expand full list of inherited uncensored prompts, security, reverse engineering, writing, and workflow features</summary>

1. **Out-of-the-Box Uncensored Prompts**: Includes `dsh-purge Community v1.7.26` pre-wired cleanly.
2. **Parallel Side Workflows**:
   - **Side Chat (`/side`)**: Discuss alternatives or attach images alongside an active main task without interrupting execution.
   - **Quick Check (`/btw`)**: Read-only status probe over an active turn rendered cleanly above the composer.
   - **Input Prediction**: Press `Tab` to accept inline draft completions.
3. **Security & Reverse Engineering Toolchains**:
   - Dedicated `.security/` and `.reverse/` case folders, isolated HTTP proxy logs, optional target-protection rules, plus bundled **REA 7.0.0** with Frida bindings and the **Kuna** decompiler.
4. **Spend Tracking & Cross-Session Memory**:
   - Real-time balance sampling curves, 6 configurable spend-limit windows (15m to 30d), and workspace/mode-scoped long-term memory extraction.
5. **Ergonomics & Safety Guards**:
   - Sunrise/sunset adaptive dark/light themes, clean cascading session deletion, PowerShell deletion guards, and `export-headless` runtime export.

</details>

---

## Multi-Platform Downloads and Release Builds

### 1. Pre-Built Installers & Archives

Download builds for every major OS from **[GitHub Releases](https://github.com/Mikewang0801/SuperDSH/releases)** (latest recommended release: **[v2026.12.13.1](https://github.com/Mikewang0801/SuperDSH/releases/tag/v2026.12.13.1)**):

| OS | Architecture | Formats | Notes |
| --- | --- | --- | --- |
| **Windows** | `x64` | `SuperDSH-<tag>-win-x64-setup.exe` / `portable.zip` | NSIS graphical installer and zero-install portable archive |
| **macOS** | `arm64` (Apple Silicon) | `SuperDSH-<tag>-mac-arm64.dmg` / `.zip` | Native Apple Silicon bundle (M1 / M2 / M3 / M4) |
| **macOS** | `x64` (Intel) | `SuperDSH-<tag>-mac-x64.dmg` / `.zip` | Native Intel Mac desktop bundle |
| **Linux** | `x64` | `SuperDSH-<tag>-linux-x64.deb` / `.rpm` / `.tar.gz` | Native `.deb`, `.rpm`, and portable tarball for x64 Linux |
| **Linux** | `arm64` | `SuperDSH-<tag>-linux-arm64.deb` / `.tar.gz` | Native `.deb` and portable tarball for ARM64 Linux |
| **Web / CLI Bundle** | Cross-platform | `SuperDSH-<tag>-plugins-bundle.tar.gz` | All 6 verified plugin `.tgz` archives with SHA-256 checksums & launcher script |

> [!NOTE]
> Community/personal CI builds ship unsigned (`DSH_DESKTOP_UNSIGNED=1`). Follow the per-OS first-launch steps below to bypass Windows SmartScreen or macOS Gatekeeper cleanly.

---

### 2. Platform-by-Platform Installation Guide

#### Windows (64-bit `x64`)

- **Option A: Standard Installer (Recommended)**
  1. Download `SuperDSH-v2026.12.13.1-win-x64-setup.exe`.
  2. Double-click to launch the installer. If Windows SmartScreen appears, click **"More info" -> "Run anyway"**.
  3. Complete the setup wizard and launch **`DeepSeek Harness Uncensored`** from the Start Menu or Desktop shortcut.
- **Option B: Portable Archive (Zero Install)**
  1. Download `SuperDSH-v2026.12.13.1-win-x64-portable.zip`.
  2. **Extract the entire archive** to a clean folder (such as `D:\SuperDSH\`; do not run directly inside the ZIP viewer).
  3. Run **`DeepSeek Harness Uncensored.exe`** inside the extracted folder.

#### macOS (Apple Silicon `arm64` / Intel `x64`)

- **Choose Your Build**: Download **`mac-arm64`** for M1 / M2 / M3 / M4 Macs, or **`mac-x64`** for Intel-based Macs (`Apple Menu -> About This Mac`).
- **Installation**:
  1. Open the `.dmg` (or extract the `.zip`) and drag **`DeepSeek Harness Uncensored.app`** into **`/Applications`**.
  2. Because community builds are unsigned, if macOS reports an unverified developer or damaged app warning on first launch, run this command once in Terminal:
     ```bash
     xattr -cr "/Applications/DeepSeek Harness Uncensored.app"
     ```
     Or go to **System Settings -> Privacy & Security** and click **"Open Anyway"**.

#### Linux (`x64` / `arm64`)

- **Ubuntu / Debian / Linux Mint (`.deb`, supports `x64` and `arm64`)**:
  ```bash
  # x64
  sudo apt update
  sudo apt install -y ./SuperDSH-v2026.12.13.1-linux-x64.deb

  # arm64
  sudo apt install -y ./SuperDSH-v2026.12.13.1-linux-arm64.deb
  ```
- **Fedora / RHEL / Rocky / openSUSE (`.rpm`, `x64`)**:
  ```bash
  sudo dnf install -y ./SuperDSH-v2026.12.13.1-linux-x64.rpm
  ```
- **Arch / Other Distros / Portable Tarball**:
  ```bash
  tar -xzf SuperDSH-v2026.12.13.1-linux-x64.tar.gz -C ~/Applications
  cd ~/Applications/deepseek-harness-uncensored*
  ./deepseek-harness-uncensored
  ```
  > If a minimal Linux desktop environment restricts Electron's SUID sandbox, pass `--no-sandbox` when launching.

#### Web / CLI Portable Plugin Bundle (`plugins-bundle.tar.gz`)

For headless servers or source checkouts running the Web workbench with all 6 SuperDSH plugins pre-packed:
```bash
tar -xzf SuperDSH-v2026.12.13.1-plugins-bundle.tar.gz
cd SuperDSH-plugins-bundle
sha256sum -c SHA256SUMS.txt
```
Inside `tarballs/` are all 6 standalone `.tgz` packages alongside `start-superdsh-web.sh` for source checkouts.

#### Checksum Verification (Optional)

Download both the installer and `SHA256SUMS.txt` into the same directory:
- **Windows PowerShell**:
  ```powershell
  Get-FileHash .\SuperDSH-v2026.12.13.1-win-x64-setup.exe -Algorithm SHA256
  ```
- **macOS**:
  ```bash
  shasum -a 256 SuperDSH-v2026.12.13.1-mac-arm64.dmg
  ```
- **Linux**:
  ```bash
  sha256sum -c --ignore-missing SHA256SUMS.txt
  ```

#### First-Launch Quick Start (3 Steps)

1. **Select a Workspace**: Click **Select Workspace** on the home screen to pick a project folder or empty scratch workspace.
2. **Configure a Model**: Open **Settings -> Models** to sign in or click any of the **8 quick-fill API templates** (Ollama, LM Studio, SiliconFlow, Volcengine, Bailian, OpenAI/Anthropic/Gemini relays).
3. **Explore SuperDSH Features**: Switch across the **7 agent modes** above the composer, open **Plugin Market / Usage / Search** in the sidebar, or click the microphone (`Alt+V`) for browser-native dictation and read-aloud.

### 3. One-Click Cloud Packaging via GitHub Actions

This repository ships a self-contained multi-OS GitHub Actions release workflow at **[.github/workflows/superdsh-release.yml](.github/workflows/superdsh-release.yml)** (runs cleanly on GitHub-hosted runners with zero external secrets required):

- **Option A — Tag Push (Recommended)**:
  ```bash
  git tag v2026.12.13.1
  git push origin v2026.12.13.1
  ```
- **Option B — Manual Dispatch & Per-Platform Supplement**:
  Open `Actions -> SuperDSH Multi-Platform Release -> Run workflow`, choose your version, draft/prerelease options, and target `platform` (`all`, `windows-and-linux-x64`, `windows`, `linux-x64`, `linux`, or `macos`); when supplementing an existing tag, new artifacts and `SHA256SUMS.txt` entries are merged automatically into that GitHub Release.

### 4. Local Development & Packaging Commands

```bash
# Install workspace dependencies
pnpm install --frozen-lockfile

# Build all 6 custom SuperDSH plugins (Host ESM + Client CJS)
pnpm run build:plugins

# Pack and verify all 6 SuperDSH plugin tarballs and bundle entries
pnpm run verify:superdsh-pack

# Verify TypeScript workspace path aliases
pnpm run verify-tsconfig-paths

# Start local Web preview workbench
pnpm run dsh web --no-open --host 127.0.0.1 --port 58612

# Local unsigned desktop builds (run on the corresponding target OS)
pnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:x64:unsigned
pnpm --filter @deepseek-ai/dsh-desktop run package:mac:arm64:unsigned
```

---

## Modular Architecture Overview

```mermaid
flowchart LR
  subgraph Core["Upstream Kernel & Base Workbench"]
    DSH["DeepSeek Harness 0.2.3-alpha.4\nCordis / Typert / SessionQuery / WebServer"]
    DSHU["DSHU 2026.12.11.0\ndsh-purge v1.7.26 / Security / REA 7.0.0 / Writing"]
  end

  subgraph Plugins["SuperDSH Modular Plugins (plugins/)"]
    Brand["superdsh-brand\nGeometric brand mark & wordmark"]
    Presets["superdsh-presets\nResearch / Review / Chat modes"]
    Usage["superdsh-usage\nKettu-style analytics dashboard"]
    Voice["superdsh-voice\nZero-key Web Speech STT & TTS"]
    Market["dsh-community-market\nCommunity plugin market UI"]
    Bridge["agents-anywhere-bridge\nMobile companion remote control"]
  end

  subgraph Patches["Minimal Targeted Enhancements"]
    Search["session-query-sqlite\nLazy first-search sidebar search"]
    Models["ui-settings-models\n8 quick-fill custom API templates"]
  end

  subgraph Release["Multi-Platform Release Pipeline"]
    Pack["package-target.ts + superdsh-package.mjs\nPacks all plugins into Desktop closure"]
    CI["GitHub Actions superdsh-release.yml\nWindows / macOS / Linux Release matrix"]
  end

  Core --> Plugins
  Core --> Patches
  Plugins --> Pack
  Patches --> Pack
  Pack --> CI
```

Syncing future upstream improvements stays simple:

```bash
git fetch upstream && git checkout superdsh && git rebase upstream/main
pnpm install --prefer-offline && pnpm run build:plugins
```

---

## Beta Community and Feedback

Welcome to join the **SuperDSH Beta Group** on WeChat to report installation, runtime, or plugin issues and share suggestions for future releases. You can also submit feedback anytime via **[GitHub Issues](https://github.com/Mikewang0801/SuperDSH/issues)**.

<div align="center">
  <img src="docs/assets/superdsh/beta-wechat-group.jpg" width="280" alt="SuperDSH Beta WeChat Group QR Code">
  <p><sub>Scan with WeChat to join the SuperDSH Beta Group (WeChat group QR codes are valid for 7 days; if expired, please leave a note in GitHub Issues for an updated invite)</sub></p>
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

## Credits and License

SuperDSH builds upon the work of outstanding open-source maintainers and communities:

- **[DeepSeek](https://github.com/deepseek-ai/deepseek-harness)**: Original DeepSeek Harness architecture and Cordis plugin runtime ([MIT License](LICENSES/deepseek-harness-MIT.txt)).
- **[Water-Run / DeepSeek Harness Uncensored (DSHU)](https://github.com/Water-Run/deepseek-harness-uncensored)**: Desktop agent workbench, four core modes, `/side` & `/btw`, and desktop packaging pipeline.
- **[dsh-purge Community](https://github.com/kingcharleslzy-ai/dsh-purge)** (continuing YuJunZhiXue's original work): Uncensored system prompts ([v1.7.26](https://github.com/kingcharleslzy-ai/dsh-purge/releases/tag/v1.7.26)).
- **[REA](https://github.com/morluto/rea) & [Kuna](https://github.com/Noelo-Lab/kuna)**: Embedded binary reverse-engineering toolkit and zero-dependency decompiler.
- **[KettuAI/Kettu](https://github.com/KettuAI/Kettu)**: Visual design inspiration for the SuperDSH token analytics dashboard (`superdsh-usage`).
- **Agents Anywhere contributors**: Remote mobile bridge and community plugin discovery components.

Licensed under **[GPL-3.0-or-later](LICENSE)**; upstream and third-party components retain their original licenses and attributions.
