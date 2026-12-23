import { COMPLETE } from './types.ts'
import type { StepTransition, WorkflowStepDef, WorkflowTemplate } from './types.ts'

const next = (targetStepId: string): StepTransition => ({ outcome: 'pass', targetStepId, label: 'Pass / 通过' })
const back = (outcome: string, targetStepId: string, label: string): StepTransition =>
  ({ outcome, targetStepId, label, isReturn: true, maxRetries: 3 })
const fullstackReturns = () => [
  back('revise_backend', '02-backend', 'Revise backend / 后端返工'),
  back('revise_frontend', '03-frontend', 'Revise frontend / 前端返工'),
  back('revise_design', '01-design', 'Revise design / 方案返工'),
]
const step = (id: string, title: string, prompt: string, transitions: StepTransition[],
  options: Partial<Pick<WorkflowStepDef, 'agentPolicy' | 'differentFromStep' | 'reviewGate'>> = {}): WorkflowStepDef =>
  ({ id, title, description: prompt, prompt, transitions, agentPolicy: 'pick_at_start', ...options })

export const BUILTIN_TEMPLATES: readonly WorkflowTemplate[] = [
  {
    schemaVersion: 1, builtin: true, id: 'fullstack-delivery', name: 'Full-stack delivery / 全栈研发交付',
    description: 'Design, implement, verify and sign off / 从方案到人工终验', entryStepId: '01-design', maxTotalTurns: 80,
    steps: [
      step('01-design', 'Design / 方案设计', 'Propose a design and acceptance criteria.', [next('02-backend'), back('revise', '01-design', 'Revise design / 修改方案')], { reviewGate: 'human_review' }),
      step('02-backend', 'Backend / 后端编码', 'Implement the approved backend plan.', [next('03-frontend')]),
      step('03-frontend', 'Frontend / 前端编码', 'Implement the approved frontend plan.', [next('04-verify')]),
      step('04-verify', 'Verification / 实测验收', 'Check the agreed acceptance criteria and record evidence.', [next('05-review'), ...fullstackReturns()], { differentFromStep: '03-frontend' }),
      step('05-review', 'Code review / 代码审查', 'Review the changes independently and report actionable findings.', [next('06-human-accept'), ...fullstackReturns().slice(0, 2)], { differentFromStep: '02-backend' }),
      step('06-human-accept', 'Acceptance / 人工终验', 'Review the evidence and choose an outcome.', [next('07-wrapup'), ...fullstackReturns()], { agentPolicy: 'human' }),
      step('07-wrapup', 'Wrap-up / 收尾', 'Summarize local checks only. Do not push, publish or deploy.', [next(COMPLETE)], { agentPolicy: 'follow_task' }),
    ],
  },
  {
    schemaVersion: 1, builtin: true, id: 'bugfix-cross-review', name: 'Bugfix cross-review / 缺陷修复与交叉复核',
    description: 'Fix, cross-review and sign off / 修复、交叉复核、签收', entryStepId: '01-fix', maxTotalTurns: 16,
    steps: [
      step('01-fix', 'Fix / 修复', 'Fix the defect and record the regression checks.', [next('02-review')]),
      step('02-review', 'Cross-review / 交叉复核', 'Independently review the fix and tests.', [next('03-signoff'), back('revise', '01-fix', 'Revise fix / 修复返工')], { differentFromStep: '01-fix' }),
      step('03-signoff', 'Sign-off / 人工签收', 'Review the result and choose an outcome.', [next(COMPLETE), back('revise', '01-fix', 'Revise fix / 修复返工')], { agentPolicy: 'human' }),
    ],
  },
  {
    schemaVersion: 1, builtin: true, id: 'orchestrator-dual-model',
    name: 'Orchestrator dual-model delivery / 编排器双模型交付',
    description: 'Plan, implement, verify and review with the configured models / 用配置的双模型规划、编码、实测与审查',
    entryStepId: '01-plan', maxTotalTurns: 80,
    steps: [
      step('01-plan', 'Plan / 方案规划', 'Plan the requested change and define how to verify it.',
        [next('02-implement'), back('revise', '01-plan', 'Revise plan / 修改方案')], { agentPolicy: 'orchestrator_planner', reviewGate: 'human_review' }),
      step('02-implement', 'Implement / 编码落实', 'Implement the approved plan and report the changes.',
        [next('03-verify'), back('revise_plan', '01-plan', 'Revise plan / 修改方案')], { agentPolicy: 'orchestrator_executor' }),
      step('03-verify', 'Verify / 实测验证', 'Run the planned checks and report the evidence.',
        [next('04-review'), back('fix_impl', '02-implement', 'Fix implementation / 修正实现')], { agentPolicy: 'orchestrator_executor' }),
      step('04-review', 'Review / 代码审查', 'Review the implementation and verification evidence.',
        [next('05-accept'), back('fix_impl', '02-implement', 'Fix implementation / 修正实现'),
          back('revise_plan', '01-plan', 'Revise plan / 修改方案')], { agentPolicy: 'orchestrator_planner' }),
      step('05-accept', 'Acceptance / 人工终验', 'Review the evidence and choose an outcome.',
        [next(COMPLETE), back('fix_impl', '02-implement', 'Fix implementation / 修正实现'),
          back('revise_plan', '01-plan', 'Revise plan / 修改方案')], { agentPolicy: 'human' }),
    ],
  },
]
