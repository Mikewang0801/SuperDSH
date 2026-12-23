# SuperDSH workflow

The workspace runs simulated previews or trusted in-process `spawn` steps. Real runs require a registered workspace, an available model route, and the Host sandbox and approval services. Before starting the child, admission confirms that the underlying Cordis services, Spawn provider, and registered parent still belong to the same startup. A run retains its workspace lock until activation and descendant teardown finish.

The built-in dual-model delivery template uses the orchestrator's configured planner for planning and review and its executor for implementation and verification. An unavailable route presents a model picker. The planning gate and final acceptance are user decisions.

The owner-local `POST /api/superdsh-workflow/templates/save` endpoint validates structured template edits. Copy a built-in template to a new ID before saving it. Native steps accept validated `structured_output` reports or a single explicitly marked report. Step history records a bounded output tail and the durable parent and child session IDs when available.

Licensed under GPL-3.0-or-later. See the repository LICENSE and CONTRIBUTORS files.
