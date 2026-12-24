import type { ExecutionMode } from '../types.ts'

export const en = {
  nav: 'Workflows', title: 'Workflow workspace', preview: 'Simulated preview. No CLI is launched and no project files are changed.',
  template: 'Template', history: 'Run history', newRun: 'New run', task: 'Task', workspace: 'Workspace', start: 'Start preview',
  workspaceHint: 'Register a workspace in SuperDSH to start a run.', importFlow: 'Import', exportFlow: 'Export YAML',
  document: 'Paste a YAML or JSON workflow', close: 'Close', probe: 'Check local CLIs', available: 'Executable found', missing: 'Not on PATH',
  probeHint: 'PATH presence does not verify login or model availability.', graph: 'Workflow graph', inspector: 'Step inspector',
  fit: 'Fit', zoomIn: 'Zoom in', zoomOut: 'Zoom out', pick_at_start: 'Pick at step start', pinned: 'Pinned', follow_task: 'Follow task', human: 'Your turn',
  orchestrator_planner: 'Orchestration model', orchestrator_executor: 'Execution model',
  crossReview: 'Different runner or model', reviewGate: 'Review first', finish: 'Complete', pending: 'Pending', visited: 'Visited',
  running: 'Running', waiting_pick: 'Select CLI and model', waiting_review: 'Waiting for approval', waiting_input: 'Waiting for input',
  completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted',
  runner: 'CLI for simulation', model: 'Model (optional)', override: 'Allow the same CLI and model for this step',
  submitPick: 'Confirm selection', feedback: 'Feedback (optional)', sendDecision: 'Submit decision', outcome: 'Outcome',
  retry: 'Retry step', cancel: 'Cancel run', turns: 'Step history', log: 'Output tail', empty: 'Select a template or open a previous run.',
  loading: 'Loading workflows…', defaultModel: 'Default model',
  workspaceError: 'The workspace is unavailable or not authorized.', differentError: 'Choose a different CLI or model, or explicitly allow the same selection.',
  staleError: 'The run changed before your action was applied. Review the current state and try again.',
  invalidReport: 'The step did not produce a valid report.', turnLimit: 'The run reached its total turn limit.', returnLimit: 'The return edge reached its retry limit.',
  noResult: 'No result yet', failedRequest: 'Workflow request failed',
  mode: 'Execution mode',
  simulated: 'Simulated preview',
  provider: 'Real execution (SuperDSH Spawn)',
  providerWarning: 'Real execution calls configured models and can read or change files within the permissions granted by SuperDSH. Run only trusted templates. Cancelling does not undo changes.',
  startProvider: 'Start real execution',
  nativeAvailable: 'Native execution available',
  nativeRegistered: 'Registered but unavailable',
  nativeMissing: 'Native Spawn not registered',
  previewOnly: 'Preview only',
  nativeModel: 'Model route',
  childSession: 'Child session',
  openChildSession: 'Open child session',
  childSessionUnavailable: 'Session navigation is unavailable in the current view.',
  providerName: 'Execution backend',
  nativePick: 'Choose a model route',
  elapsed: 'Elapsed',
  duration: 'Duration',
  activeModel: 'Active model',
  roleUnconfigured: 'Role not configured (falls back to pick)',
  returnEdge: 'Return',
  forwardEdge: 'Forward',
  selectedStep: 'Selected',
  editStep: 'Edit step',
  stepPrompt: 'Step prompt',
  agentPolicyLabel: 'Agent selection policy',
  reviewGateLabel: 'Review gate',
  reviewGateNone: 'Continue automatically',
  reviewGateHuman: 'Human review before advancing',
  pinnedRunner: 'Pinned runner',
  pinnedModel: 'Pinned model (optional)',
  returnLimits: 'Return retry limits',
  noReturnEdges: 'This step has no return edges.',
  maxRetriesLabel: 'Max retries',
  saveChanges: 'Save changes',
  saveAsCustom: 'Save as custom template',
  saveAsTitle: 'New custom template',
  templateIdLabel: 'Template ID',
  templateNameLabel: 'Template name',
  templateIdHint: 'Use letters, digits, hyphens, or underscores (1–64 chars).',
  discardChanges: 'Discard changes',
  deleteTemplate: 'Delete template',
  confirmDelete: 'Confirm delete',
  cancelDelete: 'Cancel',
  builtinProtectedHint: 'Built-in templates are read-only on disk. Save your edits as a custom template.',
  templateSaved: 'Template saved.',
  templateDeleted: 'Custom template deleted.',
  unsavedNotice: 'Unsaved template edits will not affect new runs until saved.',
  runningEditHint: 'Viewing a run snapshot. Switch to the template editor to modify and save steps.',
  switchToEditor: 'Switch to template editor',
  orchestratorRoleConfigured: 'Configured route',
  orchestratorRoleMissing: 'Not configured in Orchestrator settings — step will pause for manual selection.',
  builtinTemplateError: 'Built-in templates cannot be overwritten or deleted.',
  templateLimitError: 'Reached the maximum limit of 50 custom templates.',
  templateNotFoundError: 'The requested template could not be found.',
  invalidRequestError: 'The template or request fields failed validation.',
  comparisonUnavailableError: 'The comparison step has not completed a selectable turn yet.',
  activeRunLimitError: 'Too many active workflow runs are already in progress.',
  notWaitingPickError: 'This run is not waiting for runner selection.',
  notWaitingDecisionError: 'This run is not waiting for a review or human decision.',
  notRetryableError: 'This run cannot be retried in its current state.',
  notActiveError: 'This run is no longer active.',
  providerUnavailable: 'Native execution is unavailable. No real run was started.',
  providerRunnerUnavailable: 'This runner is not available for real execution.',
  modelUnavailable: 'The selected model is not in the current model catalog.',
  ambiguousModel: 'More than one provider lists this model. Select an exact route.',
  workspaceBusy: 'A real step is executing or cleaning up in this workspace.',
  presetUnavailable: 'The native conversation preset could not be admitted.',
  stepAborted: 'The native step stopped before it completed.',
  stepMaxTokens: 'The native step reached its token limit.',
  stepRefusal: 'The model declined the task.',
  providerStepFailed: 'The native step failed.',
  teardownFailed: 'Cleanup failed. Real execution in this workspace is blocked for this runtime.',
  outputTooLarge: 'The step output exceeded the size limit.',
  invalidExecutionMode: 'Invalid execution mode.',
  invalidModelSelection: 'Choose a provider and model together.',
  delegationDisabled: 'The host does not allow subagent delegation.',
  permissionBoundaryUnavailable: 'The native sandbox or approval service is unavailable.',
  runnerDisabled: 'The selected runner is disabled.',
  stepTimeout: 'The step timed out and was stopped.',
} as const

export type WorkflowLocaleKey = keyof typeof en

export const zh: Record<WorkflowLocaleKey, string> = {
  nav: '工作流', title: '工作流工作台', preview: '模拟预览：不会启动真实 CLI，也不会修改项目文件。',
  template: '模板', history: '运行历史', newRun: '新建运行', task: '任务描述', workspace: '工作区', start: '开始预览',
  workspaceHint: '请先在 SuperDSH 注册工作区，再开始运行。', importFlow: '导入', exportFlow: '导出 YAML',
  document: '粘贴 YAML 或 JSON 工作流', close: '关闭', probe: '探测本地 CLI', available: '找到可执行文件', missing: 'PATH 未找到',
  probeHint: '找到可执行文件不代表已登录或模型可用。', graph: '流程图', inspector: '步骤检查器',
  orchestrator_planner: '编排模型', orchestrator_executor: '执行模型',
  fit: '适应', zoomIn: '放大', zoomOut: '缩小', pick_at_start: '开始时再选', pinned: '固定选型', follow_task: '沿用任务选型', human: '你来做',
  crossReview: '换一个 CLI 或模型', reviewGate: '先给你看', finish: '结束', pending: '待执行', visited: '已到达',
  running: '运行中', waiting_pick: '等待选择 CLI 和模型', waiting_review: '等待审批', waiting_input: '等待人工输入',
  completed: '已完成', failed: '失败', cancelled: '已取消', interrupted: '已中断',
  runner: '模拟使用的 CLI', model: '模型（可选）', override: '明确允许此步骤使用相同 CLI 和模型',
  submitPick: '确认选型', feedback: '反馈（可选）', sendDecision: '提交决定', outcome: '处理结果',
  retry: '重试步骤', cancel: '取消运行', turns: '步骤历史', log: '输出尾部', empty: '选择模板或打开一条历史记录。',
  loading: '正在加载工作流…', defaultModel: '默认模型',
  workspaceError: '工作区不可用或未授权。', differentError: '请选择不同 CLI 或模型，或明确允许相同选型。',
  staleError: '操作前运行状态已变更，请查看最新状态后重试。',
  invalidReport: '步骤未返回有效回报。', turnLimit: '已达到此运行的总轮次上限。', returnLimit: '此退回边已达到次数上限。',
  noResult: '暂无结果', failedRequest: '工作流请求失败',
  mode: '执行模式',
  simulated: '模拟预览',
  provider: '真实执行（SuperDSH Spawn）',
  providerWarning: '真实执行会调用已配置的模型，并可能在 SuperDSH 授权范围内读写文件。请只运行可信模板。取消不会撤销已产生的改动。',
  startProvider: '开始真实执行',
  nativeAvailable: '原生执行可用',
  nativeRegistered: '原生已注册但不可用',
  nativeMissing: '原生 Spawn 未注册',
  previewOnly: '仅模拟',
  nativeModel: '模型路由',
  childSession: '子会话',
  openChildSession: '打开子会话',
  childSessionUnavailable: '当前视图不支持跳转到子会话',
  providerName: '执行后端',
  nativePick: '选择模型路由',
  elapsed: '已耗时',
  duration: '耗时',
  activeModel: '当前模型',
  roleUnconfigured: '未配置角色（回退人工选型）',
  returnEdge: '退回',
  forwardEdge: '跳转',
  selectedStep: '已选中',
  editStep: '编辑步骤',
  stepPrompt: '步骤提示词',
  agentPolicyLabel: '选型策略',
  reviewGateLabel: '审核门禁',
  reviewGateNone: '自动进入下一步',
  reviewGateHuman: '推进前人工审核',
  pinnedRunner: '固定执行器',
  pinnedModel: '固定模型（可选）',
  returnLimits: '退回重试上限',
  noReturnEdges: '此步骤暂无退回边',
  maxRetriesLabel: '上限次数',
  saveChanges: '保存修改',
  saveAsCustom: '另存为自定义模板',
  saveAsTitle: '另存为新模板',
  templateIdLabel: '模板 ID',
  templateNameLabel: '模板名称',
  templateIdHint: '仅限字母、数字、连字符和下划线（1–64 字符）',
  discardChanges: '撤销修改',
  deleteTemplate: '删除模板',
  confirmDelete: '确认删除',
  cancelDelete: '取消',
  builtinProtectedHint: '内置模板不可直接覆盖，请另存为自定义模板',
  templateSaved: '模板已保存',
  templateDeleted: '自定义模板已删除',
  unsavedNotice: '存在未保存的模板修改，保存后才会应用于新运行',
  runningEditHint: '当前查看的是运行快照，切换至模板编辑器后可修改并保存步骤',
  switchToEditor: '切换至模板编辑',
  orchestratorRoleConfigured: '当前已配置路由',
  orchestratorRoleMissing: '尚未在编排器设置中配置，运行时将回退为人工选型',
  builtinTemplateError: '内置模板不允许覆盖或删除',
  templateLimitError: '已达到 50 个自定义模板上限',
  templateNotFoundError: '未找到指定模板',
  invalidRequestError: '模板或请求字段未通过校验',
  comparisonUnavailableError: '对比步骤尚未产生可用选型记录',
  activeRunLimitError: '当前活跃工作流运行数已达上限',
  notWaitingPickError: '当前运行未处于等待选型状态',
  notWaitingDecisionError: '当前运行未处于等待审批或人工输入状态',
  notRetryableError: '当前运行状态不允许重试',
  notActiveError: '当前运行已结束，无法取消',
  providerUnavailable: '原生执行不可用，未启动真实运行。',
  providerRunnerUnavailable: '此执行器不支持真实执行。',
  modelUnavailable: '所选模型不在当前模型目录中。',
  ambiguousModel: '多个提供方列出了此模型，请选择明确的模型路由。',
  workspaceBusy: '此工作区已有真实步骤运行或正在清理。',
  presetUnavailable: '原生会话预设未通过准入检查。',
  stepAborted: '原生步骤已中止，未完成。',
  stepMaxTokens: '原生步骤达到 Token 上限。',
  stepRefusal: '模型拒绝执行此任务。',
  providerStepFailed: '原生步骤执行失败。',
  teardownFailed: '原生执行清理失败，此工作区在当前运行期间已禁止真实执行。',
  outputTooLarge: '步骤输出超过大小限制。',
  invalidExecutionMode: '执行模式不合法。',
  invalidModelSelection: '请同时选择提供方和模型。',
  delegationDisabled: '宿主未允许子代理委派。',
  permissionBoundaryUnavailable: '原生沙箱或审批服务不可用。',
  runnerDisabled: '选定的执行器已禁用。',
  stepTimeout: '步骤已超时并停止。',
}

export type Translate = (key: WorkflowLocaleKey) => string

export function formatRunModeSummary(mode: ExecutionMode, t: Translate): string {
  return mode === 'simulated' ? t('preview') : `${t('provider')} — ${t('providerWarning')}`
}

export function errorLabel(code: string, t: Translate): string {
  switch (code) {
    case 'workspace_not_authorized': return t('workspaceError')
    case 'different_runner_required': return t('differentError')
    case 'stale_run_revision': return t('staleError')
    case 'invalid_report': return t('invalidReport')
    case 'turn_limit': return t('turnLimit')
    case 'return_limit': return t('returnLimit')
    case 'builtin_template': return t('builtinTemplateError')
    case 'template_limit': return t('templateLimitError')
    case 'template_not_found': return t('templateNotFoundError')
    case 'invalid_request': return t('invalidRequestError')
    case 'comparison_step_unavailable': return t('comparisonUnavailableError')
    case 'active_run_limit': return t('activeRunLimitError')
    case 'not_waiting_pick': return t('notWaitingPickError')
    case 'not_waiting_decision': return t('notWaitingDecisionError')
    case 'not_retryable': return t('notRetryableError')
    case 'not_active': return t('notActiveError')
    case 'child_session_unavailable': return t('childSessionUnavailable')
    case 'provider_unavailable': return t('providerUnavailable')
    case 'provider_runner_unavailable': return t('providerRunnerUnavailable')
    case 'model_unavailable': return t('modelUnavailable')
    case 'ambiguous_model': return t('ambiguousModel')
    case 'workspace_busy': return t('workspaceBusy')
    case 'preset_unavailable': return t('presetUnavailable')
    case 'step_aborted': return t('stepAborted')
    case 'step_max_tokens': return t('stepMaxTokens')
    case 'step_refusal': return t('stepRefusal')
    case 'provider_step_failed': return t('providerStepFailed')
    case 'teardown_failed': return t('teardownFailed')
    case 'workspace_teardown_failed': return t('teardownFailed')
    case 'output_too_large': return t('outputTooLarge')
    case 'invalid_execution_mode': return t('invalidExecutionMode')
    case 'invalid_model_selection': return t('invalidModelSelection')
    case 'delegation_disabled': return t('delegationDisabled')
    case 'permission_boundary_unavailable': return t('permissionBoundaryUnavailable')
    case 'runner_disabled': return t('runnerDisabled')
    case 'step_timeout': return t('stepTimeout')
    default: return `${t('failedRequest')} (${code})`
  }
}
