# SuperDSH workflow

The workspace runs simulated previews or trusted in-process `spawn` steps. Real runs require a registered workspace, an available model route, and the Host sandbox and approval services. Before starting the child, admission confirms that the underlying Cordis services, Spawn provider, and registered parent still belong to the same startup. A run retains its workspace lock until activation and descendant teardown finish.

The built-in dual-model delivery template uses the orchestrator's configured planner for planning and review and its executor for implementation and verification. An unavailable route presents a model picker. The planning gate and final acceptance are user decisions.

The owner-local `POST /api/superdsh-workflow/templates/save` endpoint validates structured template edits. Copy a built-in template to a new ID before saving it. Native steps accept validated `structured_output` reports or a single explicitly marked report. Step history records a bounded output tail and the durable parent and child session IDs when available.

Chat suggestions require explicit approval and the template version shown on the card. If the template changes or the card predates version tracking, request a fresh suggestion. The persisted run records the approval, so retrying the request or restarting the Host cannot launch the card twice.

The new-run form refreshes the registered workspace list when it opens. Workspace runs bind their summary conversation after the Host restores it and attaches it to the workspace. The plugin rolls back a partially created summary if binding or the run write fails. A terminal run sends at most one completion notice to its conversation. Delivery waits outside workflow execution, retries bounded failures, and resumes on Host restart when the run has no delivery stamp.

The owner-local event stream supports up to 16 concurrent connections and closes them when the plugin unloads.

Licensed under GPL-3.0-or-later. See the repository LICENSE and CONTRIBUTORS files.
