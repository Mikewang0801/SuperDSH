const ROOT = '.sdshWfRoot'
const CSS = `
/* ── Shared accessibility & keyframes ── */
.sdshWfSrOnly {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@keyframes sdshWfPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.42; transform: scale(0.82); }
}

/* ── Sidebar slots (nav badge, row leading/trailing/hover) ── */
.sdshWfSbNavDot {
  display: inline-block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-state-business-primary);
}
.sdshWfSbNavDot[data-tone='warn'] {
  background: var(--dsw-alias-state-warn-primary);
}
.sdshWfSbNavCount {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 15%, transparent);
  color: var(--dsw-alias-state-business-primary);
}
.sdshWfSbNavCount[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 18%, transparent);
  color: var(--dsw-alias-state-warn-label);
}

.sdshWfSbLeading {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 20px;
  color: var(--dsw-alias-label-tertiary);
}
.sdshWfSbLeading[data-tone='running'] { color: var(--dsw-alias-state-business-primary); }
.sdshWfSbLeading[data-tone='warn'] { color: var(--dsw-alias-state-warn-primary); }
.sdshWfSbLeading[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.sdshWfSbLeading[data-tone='done'] { color: var(--dsw-alias-label-tertiary); }

.sdshWfSbPill {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 16px;
  padding: 0 5px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 10.5px;
  line-height: 15px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 12%, transparent);
  color: var(--dsw-alias-label-secondary);
}
.sdshWfSbPill[data-tone='running'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
}
.sdshWfSbPill[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 16%, transparent);
  color: var(--dsw-alias-state-warn-label);
}
.sdshWfSbPill[data-tone='done'] {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 13%, transparent);
  color: var(--dsw-alias-state-success-primary);
}
.sdshWfSbPill[data-tone='error'] {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent);
  color: var(--dsw-alias-state-error-primary);
}

/* HoverCard always uses a dark surface; strictly use hovercard label tokens */
.sdshWfSbHover {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  font-size: 12px;
  line-height: 16px;
}
.sdshWfSbHoverRow {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.sdshWfSbHoverIcon {
  flex: none;
  display: inline-flex;
  align-items: center;
  color: var(--dsw-alias-hovercard-label-secondary);
}
.sdshWfSbHoverTitle {
  color: var(--dsw-alias-hovercard-label-primary);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sdshWfSbHoverStep {
  color: var(--dsw-alias-hovercard-label-secondary);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sdshWfSbHoverStatus {
  color: var(--dsw-alias-hovercard-label-tertiary);
  font-variant-numeric: tabular-nums;
}

/* ── In-conversation horizontal cards & composer dock ── */
.sdshWfChatStack {
  display: grid;
  gap: 8px;
  margin-block: 6px 12px;
  min-width: 0;
}
.sdshWfChatCard {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 88%, transparent);
  backdrop-filter: blur(8px);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 18px;
  min-width: 0;
}
.sdshWfChatCard[data-state='waiting_pick'],
.sdshWfChatCard[data-state='waiting_review'],
.sdshWfChatCard[data-state='waiting_input'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l2));
}
.sdshWfChatCard * { box-sizing: border-box; }
.sdshWfChatCard button,
.sdshWfChatCard select,
.sdshWfChatCard input:not([type=checkbox]),
.sdshWfChatCard textarea,
.sdshWfDockWrap button,
.sdshWfDockRunSelect {
  font: inherit;
  font-size: 12px;
  line-height: 16px;
  color: inherit;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  padding: 5px 10px;
  cursor: pointer;
}
.sdshWfChatCard textarea,
.sdshWfChatCard input:not([type=checkbox]) {
  cursor: text;
  width: 100%;
}
.sdshWfChatCard button[data-variant='primary'],
.sdshWfDockWrap button[data-variant='primary'] {
  border-color: var(--dsw-alias-button-primary-fill);
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-inverted);
  font-weight: 500;
}
.sdshWfChatCard button[data-variant='danger'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.sdshWfChatCard button:disabled,
.sdshWfDockWrap button:disabled {
  opacity: 0.45;
  cursor: default;
}
.sdshWfChatHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.sdshWfChatTitleGroup {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  min-width: 0;
  flex: 1 1 auto;
}
.sdshWfChatIcon {
  flex: none;
  display: inline-flex;
  align-items: center;
  color: var(--dsw-alias-label-secondary);
}
.sdshWfChatTitle {
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 340px;
}
.sdshWfChatPill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 11px;
  line-height: 16px;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 11%, transparent);
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}
.sdshWfChatPill[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent);
  color: var(--dsw-alias-state-warn-label);
}
.sdshWfChatMeta {
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.sdshWfChatHeadActions,
.sdshWfChatFootActions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.sdshWfChatGhostBtn {
  background: transparent !important;
  border-color: var(--dsw-alias-border-l2) !important;
  color: var(--dsw-alias-label-secondary) !important;
}
.sdshWfChatModeSelect {
  max-width: 210px;
}
.sdshWfChatRoles {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.sdshWfChatRoleChip {
  font-size: 11px;
  line-height: 16px;
  padding: 1px 7px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
}
.sdshWfChatDot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-label-tertiary);
}
.sdshWfChatDot[data-state='running'] {
  background: var(--dsw-alias-state-business-primary);
  animation: sdshWfPulse 1.4s ease-in-out infinite;
}
.sdshWfChatDot[data-state='waiting_pick'],
.sdshWfChatDot[data-state='waiting_review'],
.sdshWfChatDot[data-state='waiting_input'] {
  background: var(--dsw-alias-state-warn-primary);
}
.sdshWfChatDot[data-state='completed'] {
  background: var(--dsw-alias-state-success-primary);
}
.sdshWfChatDot[data-state='failed'],
.sdshWfChatDot[data-state='interrupted'] {
  background: var(--dsw-alias-state-error-primary);
}

/* Horizontal mini stepper */
.sdshWfStepper {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow-x: auto;
  padding: 2px 0 4px;
  scrollbar-width: thin;
  scrollbar-color: var(--dsw-alias-border-l3) transparent;
}
.sdshWfStepper::-webkit-scrollbar {
  height: 4px;
}
.sdshWfStepper::-webkit-scrollbar-track {
  background: transparent;
}
.sdshWfStepper::-webkit-scrollbar-thumb {
  background: var(--dsw-alias-border-l3);
  border-radius: 999px;
}
.sdshWfStepperItem {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.sdshWfStepperArrow {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  opacity: 0.65;
}
.sdshWfStepChip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px !important;
  border-radius: 999px !important;
  corner-shape: round;
  border: 0.5px solid var(--dsw-alias-border-l2) !important;
  background: var(--dsw-alias-bg-module-platform) !important;
  color: var(--dsw-alias-label-secondary) !important;
  font-size: 11.5px;
  line-height: 16px;
  white-space: nowrap;
}
.sdshWfStepChip[data-state='running'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 50%, transparent) !important;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, var(--dsw-alias-bg-layer-1)) !important;
  color: var(--dsw-alias-label-primary) !important;
}
.sdshWfStepChip[data-state='waiting_pick'],
.sdshWfStepChip[data-state='waiting_review'],
.sdshWfStepChip[data-state='waiting_input'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 50%, transparent) !important;
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, var(--dsw-alias-bg-layer-1)) !important;
  color: var(--dsw-alias-label-primary) !important;
}
.sdshWfStepChip[data-state='completed'],
.sdshWfStepChip[data-state='visited'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 38%, transparent) !important;
  color: var(--dsw-alias-label-primary) !important;
}
.sdshWfStepChip[data-clickable='true'] {
  cursor: pointer;
}
.sdshWfStepChipDot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-label-tertiary);
  opacity: 0.5;
}
.sdshWfStepChipDot[data-state='running'] {
  background: var(--dsw-alias-state-business-primary);
  opacity: 1;
  animation: sdshWfPulse 1.4s ease-in-out infinite;
}
.sdshWfStepChipDot[data-state='waiting_pick'],
.sdshWfStepChipDot[data-state='waiting_review'],
.sdshWfStepChipDot[data-state='waiting_input'] {
  background: var(--dsw-alias-state-warn-primary);
  opacity: 1;
}
.sdshWfStepChipDot[data-state='completed'],
.sdshWfStepChipDot[data-state='visited'] {
  background: var(--dsw-alias-state-success-primary);
  opacity: 1;
}
.sdshWfStepChipDot[data-state='failed'],
.sdshWfStepChipDot[data-state='interrupted'] {
  background: var(--dsw-alias-state-error-primary);
  opacity: 1;
}
.sdshWfStepChipIdx {
  font-family: var(--ds-font-family-code);
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
}
.sdshWfStepChipName {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sdshWfChatSummary {
  margin: 0;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
}
.sdshWfChatAlert {
  margin: 0;
  font-size: 12px;
  color: var(--dsw-alias-state-error-primary);
  border-inline-start: 2px solid var(--dsw-alias-state-error-primary);
  padding-inline-start: 8px;
}
.sdshWfChatDecisionBox {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, var(--dsw-alias-border-l2));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 5%, var(--dsw-alias-bg-layer-1));
}
.sdshWfChatDecisionHead {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 500;
}
.sdshWfDecisionCompact {
  display: grid;
  gap: 8px;
}
.sdshWfCompactFields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 8px;
}
.sdshWfCompactFields label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.sdshWfDecisionSummary {
  margin: 0;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
}
.sdshWfActionRow {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-wrap: wrap;
}
.sdshWfChatFoot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 4px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
.sdshWfChatMutedRow {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.sdshWfChatMutedTitle {
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}
.sdshWfCmdRow {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.sdshWfCmdRow[data-error='true'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
.sdshWfCmdName {
  font-family: var(--ds-font-family-code);
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}
.sdshWfCmdText {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* Composer dock bar */
.sdshWfDockWrap {
  display: grid;
  gap: 8px;
  margin-bottom: 8px;
  min-width: 0;
}
.sdshWfDockRunSelect {
  justify-self: start;
  min-width: 0;
  max-width: 100%;
  color: var(--dsw-alias-label-primary);
  text-overflow: ellipsis;
}
.sdshWfDockBar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 90%, transparent);
  backdrop-filter: blur(8px);
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
  min-width: 0;
}
.sdshWfDockTitle {
  font-weight: 500;
  white-space: nowrap;
}
.sdshWfDockStep {
  color: var(--dsw-alias-label-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1 1 auto;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.sdshWfDockStatus {
  color: var(--dsw-alias-label-tertiary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.sdshWfDockActions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

/* ── Main Workflow Workbench (Minimalist 48px Topbar + Split Run/Template Views) ── */
${ROOT} {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-sizing: border-box;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
${ROOT} * { box-sizing: border-box; }
${ROOT} h1, ${ROOT} h2, ${ROOT} h3, ${ROOT} p { margin: 0; }
${ROOT} h2 { font-size: 14px; line-height: 20px; font-weight: 500; }
${ROOT} h3 { font-size: 12.5px; line-height: 18px; font-weight: 500; }
${ROOT} label, ${ROOT} .sdshWfForm { display: grid; gap: 6px; min-width: 0; }
${ROOT} label > span { font-size: 12px; color: var(--dsw-alias-label-secondary); }
${ROOT} button,
${ROOT} select,
${ROOT} input:not([type=checkbox]),
${ROOT} textarea {
  font: inherit;
  font-size: 12.5px;
  line-height: 18px;
  color: inherit;
  background: var(--dsw-alias-bg-layer-1);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  padding: 5px 10px;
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
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent);
  color: var(--dsw-alias-state-error-primary);
}
${ROOT} button:disabled { opacity: 0.45; cursor: default; }
${ROOT} button:focus-visible,
${ROOT} select:focus-visible,
${ROOT} input:focus-visible,
${ROOT} textarea:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}
${ROOT} textarea { width: 100%; resize: vertical; }
${ROOT} small, ${ROOT} .sdshWfMuted {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 17px;
}

/* 48px Single-line Topbar */
${ROOT} .sdshWfTopbar {
  position: relative;
  z-index: 30;
  flex: none;
  height: 48px;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 76%, transparent);
  backdrop-filter: blur(10px);
}
${ROOT} .sdshWfTopbarLeft,
${ROOT} .sdshWfTopbarRight {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
${ROOT} .sdshWfSegmented {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border-radius: var(--dsw-radius-md);
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 10%, transparent);
  border: 0.5px solid var(--dsw-alias-border-l2);
}
${ROOT} .sdshWfSegBtn {
  border: none;
  background: transparent;
  padding: 4px 12px;
  border-radius: calc(var(--dsw-radius-md) - 2px);
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  font-weight: 500;
}
${ROOT} .sdshWfSegBtn[aria-selected='true'] {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft);
}
${ROOT} .sdshWfHistorySelect {
  max-width: 240px;
  height: 30px;
  padding: 3px 8px;
}
${ROOT} .sdshWfNewRunBtn {
  height: 30px;
  padding: 4px 11px;
  white-space: nowrap;
}
${ROOT} .sdshWfStatusAnchor {
  position: relative;
}
${ROOT} .sdshWfStatusBtn {
  width: 30px;
  height: 30px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  border-color: var(--dsw-alias-border-l2);
}
${ROOT} .sdshWfEnvDot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  corner-shape: round;
  flex: none;
  background: var(--dsw-alias-state-warn-primary);
}
${ROOT} .sdshWfEnvDot[data-ready='true'] {
  background: var(--dsw-alias-state-success-primary);
}
${ROOT} .sdshWfPopover {
  position: absolute;
  top: calc(100% + 8px);
  inset-inline-end: 0;
  width: 310px;
  padding: 12px 14px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-layer-2);
  box-shadow: var(--dsw-elevation-prominent);
  display: grid;
  gap: 10px;
  z-index: 40;
}
${ROOT} .sdshWfPopoverHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
${ROOT} .sdshWfPopoverSection {
  display: grid;
  gap: 4px;
  padding-top: 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
${ROOT} .sdshWfPopoverRow {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
}
${ROOT} .sdshWfProbeList {
  display: grid;
  gap: 4px;
  margin-top: 2px;
}
${ROOT} .sdshWfProbeRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}

/* Main scrolling body */
${ROOT} .sdshWfBody {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  overflow: auto;
  padding: 16px 20px 24px;
  display: grid;
  align-content: start;
  gap: 12px;
}
${ROOT} .sdshWfEmptyState {
  margin: 40px auto;
  color: var(--dsw-alias-label-secondary);
}

/* New run focused card */
${ROOT} .sdshWfNewRunWrap {
  width: 100%;
  max-width: 620px;
  margin: 18px auto;
}
${ROOT} .sdshWfNewRunCard {
  display: grid;
  gap: 14px;
  padding: 18px 20px;
  border-radius: var(--dsw-radius-lg);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 88%, transparent);
  backdrop-filter: blur(10px);
}
${ROOT} .sdshWfNewRunHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
${ROOT} .sdshWfFormRow2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
${ROOT} .sdshWfModeHint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
}
${ROOT} .sdshWfNewRunFoot {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}

/* Run View */
${ROOT} .sdshWfRunLayout {
  display: grid;
  gap: 12px;
  min-width: 0;
}
${ROOT} .sdshWfRunHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 82%, transparent);
  backdrop-filter: blur(8px);
}
${ROOT} .sdshWfRunHeaderMain {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
  flex: 1 1 auto;
}
${ROOT} .sdshWfRunTitle {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 420px;
}
${ROOT} .sdshWfRunClock {
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
${ROOT} .sdshWfRunHeaderActions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
${ROOT} .sdshWfRunGrid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 410px);
  gap: 12px;
  align-items: start;
}

/* Template View */
${ROOT} .sdshWfTemplateGrid {
  display: grid;
  grid-template-columns: 224px minmax(0, 1fr) minmax(310px, 410px);
  gap: 12px;
  align-items: start;
}
${ROOT} .sdshWfTemplateRail {
  display: grid;
  gap: 12px;
  padding: 12px;
  border-radius: var(--dsw-radius-md);
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 82%, transparent);
  backdrop-filter: blur(8px);
}
${ROOT} .sdshWfTemplateRailActions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
${ROOT} .sdshWfTemplateGroup {
  display: grid;
  gap: 4px;
}
${ROOT} .sdshWfTemplateItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  text-align: start;
  padding: 7px 9px;
  border: 0.5px solid transparent;
  background: transparent;
  border-radius: var(--dsw-radius-sm);
}
${ROOT} .sdshWfTemplateItem[aria-current='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsw-alias-border-l2);
  font-weight: 500;
}
${ROOT} .sdshWfTemplateName {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
${ROOT} .sdshWfTemplateItem small {
  white-space: nowrap;
  flex: none;
}

/* Vertical Denoised DAG Canvas */
${ROOT} .sdshWfCanvasCard,
${ROOT} .sdshWfInspectorCard {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-md);
  background: color-mix(in srgb, var(--dsw-alias-settings-card-fill) 82%, transparent);
  backdrop-filter: blur(8px);
  padding: 12px 14px;
  display: grid;
  gap: 12px;
  align-content: start;
  min-width: 0;
}
${ROOT} .sdshWfCanvasBar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
${ROOT} .sdshWfCanvasTitle {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfCanvasTools,
${ROOT} .sdshWfZoomGroup {
  display: flex;
  align-items: center;
  gap: 6px;
}
${ROOT} .sdshWfToggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
${ROOT} .sdshWfIconBtn {
  width: 26px;
  height: 26px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
${ROOT} .sdshWfGhostBtn {
  background: transparent;
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfZoomLabel {
  min-width: 34px;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary);
}
${ROOT} .sdshWfViewport {
  overflow: auto;
  max-height: calc(100vh - 205px);
  min-height: 360px;
  border-radius: var(--dsw-radius-sm);
  background: color-mix(in srgb, var(--dsw-alias-bg-module-platform) 78%, transparent);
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
  stroke-width: 1.35;
  opacity: 0.55;
  transition: opacity 160ms ease, stroke-width 160ms ease;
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
  stroke-width: 1.85;
  opacity: 1;
}
${ROOT} .sdshWfEdgePill rect {
  fill: var(--dsw-alias-bg-layer-1);
  stroke: var(--dsw-alias-border-l3);
  stroke-width: 0.85;
}
${ROOT} .sdshWfEdgePill text {
  fill: var(--dsw-alias-label-secondary);
  font-size: 10.5px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
${ROOT} .sdshWfEdgePill[data-kind='return'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-business-primary) 50%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='return'] text { fill: var(--dsw-alias-state-business-primary); }
${ROOT} .sdshWfEdgePill[data-kind='warn'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 58%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='warn'] text { fill: var(--dsw-alias-state-warn-label); }
${ROOT} .sdshWfEdgePill[data-kind='limit'] rect {
  stroke: color-mix(in srgb, var(--dsw-alias-state-error-primary) 62%, transparent);
}
${ROOT} .sdshWfEdgePill[data-kind='limit'] text { fill: var(--dsw-alias-state-error-primary); }
${ROOT} .sdshWfFinish rect {
  fill: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 86%, transparent);
  stroke: var(--dsw-alias-border-l2);
  stroke-width: 1;
}
${ROOT} .sdshWfFinish text {
  fill: var(--dsw-alias-label-tertiary);
  font-size: 11.5px;
  font-weight: 500;
}

/* Minimalist 2-line Node Cards */
${ROOT} .sdshWfNode {
  position: absolute;
  display: grid;
  gap: 5px;
  align-content: center;
  text-align: start;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 90%, transparent);
  backdrop-filter: blur(8px);
  color: var(--dsw-alias-label-primary);
  box-shadow: var(--dsw-elevation-soft);
  transition: border-color 140ms ease, box-shadow 140ms ease, background-color 140ms ease;
}
${ROOT} .sdshWfNode[aria-pressed='true'] {
  border-color: var(--dsw-alias-state-business-primary);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--dsw-alias-state-business-primary) 55%, transparent);
}
${ROOT} .sdshWfNode[aria-current='step'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 7%, var(--dsw-alias-bg-layer-1));
}
${ROOT} .sdshWfNodeTop {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
${ROOT} .sdshWfNodeSub {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
${ROOT} .sdshWfNodeIndex {
  flex: none;
  font-family: var(--ds-font-family-code);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
${ROOT} .sdshWfNodeTitle {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}
${ROOT} .sdshWfNodeSubtitle {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfNodeStateTag {
  flex: none;
  max-width: 44%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
}
${ROOT} .sdshWfNodeStateTag[data-status='running'] { color: var(--dsw-alias-state-business-primary); }
${ROOT} .sdshWfNodeStateTag[data-status='waiting_pick'],
${ROOT} .sdshWfNodeStateTag[data-status='waiting_review'],
${ROOT} .sdshWfNodeStateTag[data-status='waiting_input'] { color: var(--dsw-alias-state-warn-label); }
${ROOT} .sdshWfNodeStateTag[data-status='failed'],
${ROOT} .sdshWfNodeStateTag[data-status='interrupted'] { color: var(--dsw-alias-state-error-primary); }

${ROOT} .sdshWfStatusDot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  corner-shape: round;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 45%, transparent);
}
${ROOT} .sdshWfStatusDot[data-status='running'] {
  background: var(--dsw-alias-state-business-primary);
  animation: sdshWfPulse 1.4s ease-in-out infinite;
}
${ROOT} .sdshWfStatusDot[data-status='waiting_pick'],
${ROOT} .sdshWfStatusDot[data-status='waiting_review'],
${ROOT} .sdshWfStatusDot[data-status='waiting_input'] {
  background: var(--dsw-alias-state-warn-primary);
}
${ROOT} .sdshWfStatusDot[data-status='completed'],
${ROOT} .sdshWfStatusDot[data-status='visited'] {
  background: var(--dsw-alias-state-success-primary);
}
${ROOT} .sdshWfStatusDot[data-status='failed'],
${ROOT} .sdshWfStatusDot[data-status='interrupted'] {
  background: var(--dsw-alias-state-error-primary);
}

/* Focused Step Inspector */
${ROOT} .sdshWfPill,
${ROOT} .sdshWfChip {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 999px;
  corner-shape: round;
  background: color-mix(in srgb, var(--dsw-alias-label-tertiary) 10%, transparent);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}
${ROOT} .sdshWfPill[data-tone='warn'],
${ROOT} .sdshWfChip[data-tone='warn'] {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 15%, transparent);
  color: var(--dsw-alias-state-warn-label);
}
${ROOT} .sdshWfDecisionPanel {
  display: grid;
  gap: 10px;
  padding: 12px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l2));
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 6%, var(--dsw-alias-bg-layer-1));
}
${ROOT} .sdshWfDecisionPanelHead {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
${ROOT} .sdshWfInspectorStarting,
${ROOT} .sdshWfInspectorBody,
${ROOT} .sdshWfTurnSection,
${ROOT} .sdshWfDeliverables,
${ROOT} .sdshWfTransitionsList,
${ROOT} .sdshWfEditor,
${ROOT} .sdshWfEditorSection,
${ROOT} .sdshWfEditorFooter,
${ROOT} .sdshWfSaveAsForm {
  display: grid;
  gap: 10px;
  min-width: 0;
}
${ROOT} .sdshWfInspectorStartingHead,
${ROOT} .sdshWfInspectorHead,
${ROOT} .sdshWfInspectorTitleRow,
${ROOT} .sdshWfTurnHeader,
${ROOT} .sdshWfTurnMeta,
${ROOT} .sdshWfInspectorTags {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
${ROOT} .sdshWfInspectorHead,
${ROOT} .sdshWfTurnHeader {
  justify-content: space-between;
}
${ROOT} .sdshWfInspectorKv,
${ROOT} .sdshWfTransitionItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}
${ROOT} .sdshWfInspectorDesc,
${ROOT} .sdshWfTurnSummary {
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
${ROOT} .sdshWfTurnSection,
${ROOT} .sdshWfTransitionsList {
  padding-top: 10px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}
${ROOT} .sdshWfTurnTabs {
  display: inline-flex;
  gap: 4px;
}
${ROOT} .sdshWfTurnTab {
  padding: 2px 7px;
  font-size: 11px;
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
}
${ROOT} .sdshWfTurnTab[aria-selected='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-color: var(--dsw-alias-border-l3);
  font-weight: 500;
}
${ROOT} .sdshWfDeliverables ul {
  margin: 0;
  padding-inline-start: 18px;
  display: grid;
  gap: 3px;
  font-size: 12.5px;
}
${ROOT} .sdshWfLogFold summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}

/* Template StepEditor helpers */
${ROOT} .sdshWfBar { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 8px; }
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
${ROOT} .sdshWfSubLabel {
  font-size: 11.5px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 500;
}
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
  color: var(--dsw-alias-label-secondary);
}
${ROOT} .sdshWfRetryRow input { width: 64px; text-align: center; font-variant-numeric: tabular-nums; }
${ROOT} .sdshWfRoleHint[data-ok='true'] { color: var(--dsw-alias-state-success-primary); }
${ROOT} .sdshWfRoleHint[data-ok='false'] { color: var(--dsw-alias-state-warn-label); }
${ROOT} .sdshWfSaveMsg { color: var(--dsw-alias-state-success-primary); font-weight: 500; }
${ROOT} .sdshWfLinkBtn {
  padding: 0 2px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-link);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
}
${ROOT} .sdshWfCheck {
  display: flex;
  align-items: center;
  gap: 6px;
}
${ROOT} .sdshWfPre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 220px;
  overflow: auto;
  margin: 6px 0 0;
  padding: 8px 10px;
  border-radius: var(--dsw-radius-sm);
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-markdown-code-block);
  font-family: var(--ds-font-family-code);
  font-size: 11.5px;
  line-height: 16px;
}
${ROOT} .sdshWfAlert {
  color: var(--dsw-alias-state-error-primary);
  border-inline-start: 2.5px solid var(--dsw-alias-state-error-primary);
  padding-inline-start: 10px;
  font-size: 12.5px;
}
${ROOT} dialog {
  width: min(560px, 92vw);
  padding: 16px;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-2);
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-lg);
  box-shadow: var(--dsw-elevation-prominent);
}
${ROOT} dialog::backdrop { background: var(--dsw-alias-bg-mask-3); }

@media (hover: hover) {
  ${ROOT} button:hover:not(:disabled):not([data-variant='primary']):not(.sdshWfLinkBtn):not(.sdshWfSegBtn),
  .sdshWfChatCard button:hover:not(:disabled):not([data-variant='primary']),
  .sdshWfDockWrap button:hover:not(:disabled):not([data-variant='primary']) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  ${ROOT} button[data-variant='primary']:hover:not(:disabled),
  .sdshWfChatCard button[data-variant='primary']:hover:not(:disabled),
  .sdshWfDockWrap button[data-variant='primary']:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  ${ROOT} .sdshWfLinkBtn:hover {
    text-decoration: underline dotted;
    text-underline-offset: 3px;
  }
}

@media (max-width: 1120px) {
  ${ROOT} .sdshWfTemplateGrid { grid-template-columns: 196px minmax(0, 1fr); }
}
@media (max-width: 960px) {
  ${ROOT} .sdshWfRunGrid,
  ${ROOT} .sdshWfTemplateGrid { grid-template-columns: minmax(0, 1fr); }
  ${ROOT} .sdshWfBody { padding: 12px 14px 20px; }
  ${ROOT} .sdshWfTopbar { padding: 0 14px; }
}
@media (max-width: 560px) {
  ${ROOT} .sdshWfFormRow2,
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
