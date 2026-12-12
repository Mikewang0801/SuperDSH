# Upstream

This plugin is vendored from the `dsh-community-market` directory of:

- Repository: https://github.com/anywhere-labs/dsh-desktop
- Commit: `67d3d755d97878c8a58bad85c7a50d435e1b4685`
- License: MIT (see `LICENSE` in this directory)

## Local changes for SuperDSH

- `@deepseek-ai/dsh-*` dependencies switched to `workspace:*`.
- `@deepseek-ai/cordis` and `@deepseek-ai/schemastery` switched to `workspace:~`.
- Removed `json-schema-to-typescript` (the generated files in `src/contracts/generated/` are committed).
- Replaced yarn and `../scripts/run-parallel.mjs` scripts with sequential pnpm-compatible `build`, `typecheck` and `test` scripts. Removed `generate:types`, `verify:contracts`, `check` and `prepack`.
- Updated `tests/contracts.spec.ts` peer version assertions from `'0.2.1-rc.3 || 0.2.3-alpha.4'` to `'workspace:*'` to match workspace linking.

The launcher repeats its class selector to override shared button defaults without `!important`, matching the remote-control entry in both sidebar layouts.
