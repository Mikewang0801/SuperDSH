# Upstream

- Repository: https://github.com/anywhere-labs/Agents-Anywhere
- Commit: `c331148fa022776c21f89ee3368240889a2a8d87`
- Imported paths: `dsh-bridge-next/` (as this package root) and `connector/` (vendored into `./connector/`)
- License: Apache-2.0 (see `LICENSE` and `NOTICE`, kept unchanged)

## Local adaptations

- Vendored upstream `connector/` into `plugins/agents-anywhere-bridge/connector/` so the plugin is self-contained; `scripts/bundle-connector.ts` paths updated from `../../connector/` to `../connector/`.
- Marked `"private": true` and removed yarn-specific `packageManager` and `resolutions` fields.
- Switched `@deepseek-ai/dsh-*` dependencies to `workspace:*`, and `@deepseek-ai/cordis`, `@deepseek-ai/cordis-plugin-*`, `@deepseek-ai/schemastery` to `workspace:~`.
- Removed three test-fixture-only `devDependencies` absent from this workspace (`@deepseek-ai/dsh-session-data`, `@deepseek-ai/dsh-session-data-persisted`, `@deepseek-ai/dsh-session-store`); runtime `src/` already uses `sessionPersistence` with optional `sessionData` probing.
- Aligned shared `devDependencies` (`tsdown`, `typescript`, `tsx`, `lightningcss`, `jsdom`, `js-yaml`, `immer`, `zustand`, `shiki`) to existing workspace lockfile versions.
- Replaced yarn-based scripts with pnpm-compatible `clean`, `build`, `typecheck`, `check:build`, and `test` scripts.
- Changed Host build `deps.neverBundle: true` to `deps.skipNodeModulesBundle: true` in `tsdown.config.ts` for compatibility with workspace `tsdown@0.22.2`.

- Import the workspace session context augmentation at type level to expose `Context.sessions` to the Host.
- Host state, desktop discovery, bridge rendezvous and bundled Python `connector/connector/core/runtime_owner.py` and `connector/connector/paths.py` honor an optional absolute `AGENTS_ANYWHERE_HOME` (parent of `.agents-anywhere` and `.agentsanywhere`). Unset or relative values retain the OS home default. All cooperating processes must use the same home to share ownership records; use a separate home only for isolated development.
- Test the native uv binary against the declared provider's platform dependency and workspace or package install root, including pnpm's virtual store. Resolve the vendored Connector from the test helper; use `AA_TEST_PYTHON` to select an external virtual environment synced with `uv sync --no-dev` in `connector/`.
- Copied `contracts/dsh-bridge/1.0/fixtures/identity.json` and `desktop-workbench/electron/{machine-state,local-runtime,machine-state-lock}.ts` from the commit above into `tests/fixtures/` under the same license. Tests use local fixture paths and named ESM imports.
