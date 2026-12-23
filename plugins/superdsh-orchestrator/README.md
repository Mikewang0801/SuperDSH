# SuperDSH orchestrator

The orchestrator uses the configured planner for planning and review and the executor for implementation. It is disabled by default. Change the current session with `/orchestrator status|on|off|auto|confirm|reset`, or use the owner-local HTTP API under `/api/superdsh-orchestrator/`. The `events` stream sends change notifications. Fetch `state` or `session?id=…` for current values.

Planning and review run with a read-only tool allowlist. Manual confirmation requires a user-question channel and limits delegation until execution starts. The review card opens the full Markdown plan and its verification instructions in the sidebar before a decision. Mode C links the global default subagent route to the executor while enabled. It restores the prior route on disable if the current value is still owned by the orchestrator. Session overrides that use a different execution route skip this default delegation.

Configuration and up to 200 session overrides live under `dshPath('data', 'superdsh-orchestrator')`. A running turn uses the preferences captured when planning starts. Child sessions keep their own lifecycle. The Host and Client build independently with `pnpm --filter superdsh-orchestrator run build`.

Licensed under GPL-3.0-or-later. See the repository LICENSE and CONTRIBUTORS files.
