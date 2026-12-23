const ROOT = '.sdshWfRoot'
const CSS = `
${ROOT} {
  height: 100%;
  overflow: auto;
  padding: 24px;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
${ROOT} * { box-sizing: border-box; }
${ROOT} .sdshWfShell { max-width: 1440px; margin: auto; display: grid; gap: 16px; }
${ROOT} h1, ${ROOT} h2, ${ROOT} h3, ${ROOT} p { margin: 0; }
${ROOT} h1 { font-size: 22px; line-height: 30px; font-weight: 500; }
${ROOT} h2, ${ROOT} .sdshWfBarTitle { font-size: 15px; line-height: 22px; font-weight: 500; }
${ROOT} h3 { font-size: 13px; line-height: 20px; font-weight: 500; }
${ROOT} label, ${ROOT} .sdshWfForm { display: grid; gap: 6px; min-width: 0; }
${ROOT} button, ${ROOT} select, ${ROOT} input:not([type=checkbox]), ${ROOT} textarea {
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  color: inherit;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  padding: 7px 10px;
  min-width: 0;
}
${ROOT} button, ${ROOT} select { cursor: pointer; }
${ROOT} button[data-variant='primary'] {
  border-color: var(--dsw-alias-button-primary-fill);
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-inverted);
  font-weight: 500;
}
${ROOT} button[data-variant='danger'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
${ROOT} button:disabled { opacity: 0.48; cursor: default; }
${ROOT} button:focus-visible,
${ROOT} select:focus-visible,
${ROOT} input:focus-visible,
${ROOT} textarea:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
${ROOT} textarea { width: 100%; resize: vertical; }
${ROOT} small, ${ROOT} .sdshWfMuted { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
${ROOT} .sdshWfBar { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 8px; }
${ROOT} .sdshWfZoomLabel { font-variant-numeric: tabular-nums; padding-bottom: 6px; }
${ROOT} .sdshWfCard, ${ROOT} .sdshWfBanner {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  padding: 14px;
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
}
${ROOT} .sdshWfBanner {
  border-inline-start: 3px solid var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 8%, var(--dsw-alias-settings-card-fill));
}
${ROOT} .sdshWfBanner[data-mode='provider'] {
  border-inline-start-color: var(--dsw-alias-state-warn-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-settings-card-fill));
}
${ROOT} .sdshWfGrid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(290px, 390px);
  gap: 12px;
  align-items: start;
}
${ROOT} .sdshWfViewport {
  overflow: auto;
  max-height: 76vh;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
  border: 0.5px solid var(--dsw-alias-border-l2);
  padding: 8px;
}
${ROOT} .sdshWfCanvas { position: relative; margin-inline: auto; }
${ROOT} .sdshWfSvg { position: absolute; inset: 0; pointer-events: none; overflow: visible; }
${ROOT} .sdshWfMarkerForward { fill: var(--dsw-alias-label-tertiary); }
${ROOT} .sdshWfMarkerReturn { fill: var(--dsw-alias-state-business-primary); }
${ROOT} .sdshWfMarkerWarn { fill: var(--dsw-alias-state-warn-primary); }
${ROOT} .sdshWfEdge path {
  stroke: var(--dsw-alias-label-tertiary);
  stroke-width: 1.5;
  opacity: 0.62;
}
${ROOT} .sdshWfEdge[data-kind='return'] path {
  stroke: var(--dsw-alias-state-business-primary);
  opacity: 0.72;
}
${ROOT} .sdshWfEdge[data-kind='warn'] path {
  stroke: var(--dsw-alias-state-warn-primary);
  opacity: 0.9;
}
${ROOT} .sdshWfEdge[data-kind='limit'] path {
  stroke: var(--dsw-alias-state-error-primary);
  opacity: 0.95;
}
${ROOT} .sdshWfEdge[data-active='true'] path {
  stroke-width: 2.2;
  opacity: 1;
}
${ROOT} .sdshWfEdgePill rect {
  fill: var(--dsw-alias-bg-module-platform);
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 1;
}
${ROOT} .sdshWfEdgePill text {
  fill: var(--dsw-alias-label-secondary);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
${ROOT} .sdshWfEdgePill[data-kind='return'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-business-primary) 55%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='return'] text { fill: var(--dsw-alias-state-business-primary); }
${ROOT} .sdshWfEdgePill[data-kind='warn'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 60%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='warn'] text { fill: var(--dsw-alias-state-warn-label); }
${ROOT} .sdshWfEdgePill[data-kind='limit'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-error-primary) 65%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='limit'] text { fill: var(--dsw-alias-state-error-primary); }
${ROOT} .sdshWfEdgePill[data-active='true'] rect { stroke-width: 1.5; }
${ROOT} .sdshWfFinish rect {
  fill: var(--dsw-alias-bg-layer-1);
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 1;
}
${ROOT} .sdshWfFinish text {
  fill: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
}
${ROOT} .sdshWfNode {
  position: absolute;
  display: grid;
  gap: 4px;
  align-content: center;
  text-align: start;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-inline-start: 3px solid var(--dsw-alias-state-idle-primary);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft);
}
${ROOT} .sdshWfNode[data-status='running'] { border-inline-start-color: var(--dsw-alias-state-business-primary); }
${ROOT} .sdshWfNode[data-status='waiting_pick'],
${ROOT} .sdshWfNode[data-status='waiting_review'],
${ROOT} .sdshWfNode[data-status='waiting_input'] { border-inline-start-color: var(--dsw-alias-state-warn-primary); }
${ROOT} .sdshWfNode[data-status='completed'],
${ROOT} .sdshWfNode[data-status='visited'] { border-inline-start-color: var(--dsw-alias-state-success-primary); }
${ROOT} .sdshWfNode[data-status='failed'],
${ROOT} .sdshWfNode[data-status='interrupted'] { border-inline-start-color: var(--dsw-alias-state-error-primary); }
${ROOT} .sdshWfNode[aria-pressed='true'] {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary);
}
${ROOT} .sdshWfNode[aria-current='step'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 7%, var(--dsw-alias-bg-layer-1));
}
${ROOT} .sdshWfNodeTop,
${ROOT} .sdshWfNodeChips,
${ROOT} .sdshWfNodeFooter {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
${ROOT} .sdshWfNodeTitle {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
${ROOT} .sdshWfPulseDot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-state-business-primary);
  animation: sdshWfPulse 1.4s ease-in-out infinite;
}
@keyframes sdshWfPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.8); }
}
${ROOT} .sdshWfChip {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}
${ROOT} .sdshWfChip[data-policy='orchestrator_planner'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
}
${ROOT} .sdshWfChip[data-policy='orchestrator_executor'] {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent);
  color: var(--dsw-alias-state-success-primary);
}
${ROOT} .sdshWfChip[data-policy='human'],
${ROOT} .sdshWfChip[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
  color: var(--dsw-alias-state-warn-label);
}
${ROOT} .sdshWfChip[data-tone='running'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-variant-numeric: tabular-nums;
}
${ROOT} .sdshWfChipMeta,
${ROOT} .sdshWfNodeModel {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}
${ROOT} .sdshWfNodeStatus {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfProbeGrid { display: grid; gap: 4px; }
${ROOT} .sdshWfRunStatus,
${ROOT} .sdshWfStepMeta,
${ROOT} .sdshWfHistory,
${ROOT} .sdshWfTurnBody,
${ROOT} .sdshWfEditor,
${ROOT} .sdshWfEditorSection,
${ROOT} .sdshWfEditorFooter,
${ROOT} .sdshWfSaveAsForm {
  display: grid;
  gap: 8px;
  min-width: 0;
}
${ROOT} .sdshWfStepMeta,
${ROOT} .sdshWfHistory,
${ROOT} .sdshWfEditor {
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
${ROOT} .sdshWfEditorHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
${ROOT} .sdshWfEditorRow {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
${ROOT} .sdshWfSubLabel { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); font-weight: 500; }
${ROOT} .sdshWfRetryRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
${ROOT} .sdshWfRetryLabel {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfRetryRow input { width: 68px; text-align: center; font-variant-numeric: tabular-nums; }
${ROOT} .sdshWfRoleHint[data-ok='true'] { color: var(--dsw-alias-state-success-primary); }
${ROOT} .sdshWfRoleHint[data-ok='false'] { color: var(--dsw-alias-state-warn-label); }
${ROOT} .sdshWfSaveMsg { color: var(--dsw-alias-state-success-primary); font-weight: 500; }
${ROOT} .sdshWfNotice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfLiveStrip,
${ROOT} .sdshWfChildRow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
${ROOT} .sdshWfLinkBtn {
  padding: 0 2px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-link);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  text-decoration: none;
}
${ROOT} .sdshWfCheck { display: flex; align-items: center; gap: 6px; }
${ROOT} .sdshWfPre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 220px;
  overflow: auto;
  margin: 4px 0 0;
  padding: 8px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-markdown-code-block);
  font-family: var(--ds-font-family-code);
  font-size: 12px;
  line-height: 17px;
}
${ROOT} .sdshWfAlert {
  color: var(--dsw-alias-state-error-primary);
  border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
  padding-inline-start: 10px;
}
${ROOT} dialog {
  width: min(580px, 92vw);
  padding: 16px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
  border: 0;
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--dsw-elevation-prominent);
}
${ROOT} dialog::backdrop { background: var(--dsw-alias-bg-mask-3); }
@media (hover: hover) {
  ${ROOT} button:hover:not(:disabled):not([data-variant='primary']):not(.sdshWfLinkBtn) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  ${ROOT} button[data-variant='primary']:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  ${ROOT} .sdshWfLinkBtn:hover {
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
}
@media (max-width: 960px) {
  ${ROOT} .sdshWfGrid { grid-template-columns: minmax(0, 1fr); }
  ${ROOT} { padding: 14px; }
}
@media (max-width: 480px) {
  ${ROOT} .sdshWfEditorRow { grid-template-columns: minmax(0, 1fr); }
}
`

export function installWorkflowStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  const existing = document.getElementById('superdsh-workflow-styles')
  if (existing !== null) existing.remove()
  const style = document.createElement('style')
  style.id = 'superdsh-workflow-styles'
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}
