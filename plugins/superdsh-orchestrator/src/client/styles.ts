/** Theme-adaptive stylesheet for the dual-model orchestrator client surfaces. */

const STYLE_ID = 'superdsh-orchestrator-styles'

const CSS = `
.sdshOrchSettings {
  display: grid;
  gap: 16px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}

.sdshOrchSettings *,
.sdshOrchMenuRoot *,
.sdshOrchDockWrap * {
  box-sizing: border-box;
}

.sdshOrchHeader {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.sdshOrchHeaderCopy {
  display: grid;
  gap: 4px;
  min-width: 0;
  flex: 1 1 220px;
}

.sdshOrchTitle {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.sdshOrchSubtitle,
.sdshOrchHint {
  margin: 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.sdshOrchStatusStrip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sdshOrchPill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border-radius: 999px;
  corner-shape: round;
  border: 0.5px solid var(--dsw-alias-border-l3);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
}

.sdshOrchPill[data-tone='ok'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.sdshOrchPill[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);
  color: var(--dsw-alias-state-warn-label);
}

.sdshOrchPill[data-tone='info'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary) 42%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  color: var(--dsw-alias-state-business-primary);
}

.sdshOrchSection {
  display: grid;
  gap: 10px;
}

.sdshOrchSectionHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.sdshOrchSectionTitle {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.sdshOrchCard {
  display: grid;
  gap: 12px;
  padding: 14px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  min-width: 0;
}

.sdshOrchRoleGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.sdshOrchRoleCard {
  display: grid;
  gap: 10px;
  align-content: start;
  padding: 14px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  min-width: 0;
}

.sdshOrchRoleHead {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.sdshOrchRoleTitle {
  margin: 0;
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.sdshOrchRoleActions {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.sdshOrchField {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.sdshOrchFieldLabel {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.sdshOrchSelect,
.sdshOrchInput {
  width: 100%;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}

.sdshOrchSelect:focus-visible,
.sdshOrchInput:focus-visible,
.sdshOrchBtn:focus-visible,
.sdshOrchSegBtn:focus-visible,
.sdshOrchSwitch:focus-visible,
.sdshOrchMenuRow:focus-visible,
.sdshOrchMenuCell:focus-visible,
.sdshOrchMenuOption:focus-visible,
.sdshOrchMenuAction:focus-visible,
.sdshOrchDockBtn:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: 2px;
}

.sdshOrchRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 14px;
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  min-width: 0;
}

.sdshOrchRowCopy {
  display: grid;
  gap: 2px;
  min-width: 0;
  flex: 1 1 180px;
}

.sdshOrchRowTitle {
  font-size: 13px;
  line-height: 20px;
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
}

.sdshOrchRowControls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  flex: none;
}

.sdshOrchSwitch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 36px;
  height: 20px;
  padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-bg-overlay);
  cursor: pointer;
  transition: background-color var(--ds-transition-duration-fast, 100ms) ease;
}

.sdshOrchSwitch[aria-checked='true'] {
  border-color: var(--dsw-alias-state-business-primary);
  background: var(--dsw-alias-state-business-primary);
}

.sdshOrchSwitch:disabled {
  opacity: 0.5;
  cursor: default;
}

.sdshOrchSwitchThumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  corner-shape: round;
  background: var(--dsw-alias-switch-thumb);
  transition: transform var(--ds-transition-duration-fast, 100ms) ease;
}

.sdshOrchSwitch[aria-checked='true'] .sdshOrchSwitchThumb {
  transform: translateX(16px);
}

.sdshOrchSeg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
}

.sdshOrchSegBtn {
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: calc(var(--dsw-radius-sm) - 2px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 400;
  cursor: pointer;
  white-space: nowrap;
}

.sdshOrchSegBtn[aria-pressed='true'] {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  box-shadow: var(--dsw-elevation-soft);
}

.sdshOrchStepper {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.sdshOrchStepper .sdshOrchInput {
  width: 58px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.sdshOrchBtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
}

.sdshOrchBtn[data-size='sm'] {
  height: 26px;
  padding: 0 8px;
}

.sdshOrchBtn[data-variant='primary'] {
  border-color: var(--dsw-alias-button-primary-fill);
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-inverted);
}

.sdshOrchBtn[data-variant='ghost'] {
  border-color: transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
}

.sdshOrchBtn:disabled {
  opacity: 0.48;
  cursor: default;
}

.sdshOrchFooter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.sdshOrchFooterActions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.sdshOrchNotice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--dsw-radius-sm);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}

.sdshOrchNotice[data-tone='ok'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 40%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.sdshOrchNotice[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  color: var(--dsw-alias-state-warn-label);
}

/* Model menu contribution (conversation.input.model.options) */
.sdshOrchMenuRoot {
  display: grid;
  gap: 2px;
  margin-top: 4px;
  padding-top: 4px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.sdshOrchMenuRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  min-height: 34px;
  padding: 0 8px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
}

.sdshOrchMenuRowLabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.sdshOrchMenuTag {
  padding: 0 6px;
  border-radius: 999px;
  corner-shape: round;
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
}

.sdshOrchMenuCell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 30px;
  padding: 4px 8px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}

.sdshOrchMenuCell[aria-expanded='true'] {
  background: var(--dsw-alias-interactive-bg-active);
}

.sdshOrchMenuCell:disabled {
  color: var(--dsw-alias-label-dimmed);
  cursor: default;
}

.sdshOrchMenuCellLabel {
  flex: none;
  color: var(--dsw-alias-label-secondary);
}

.sdshOrchMenuCellValue {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  color: var(--dsw-alias-label-primary);
}

.sdshOrchMenuPicker {
  display: grid;
  gap: 2px;
  max-height: 150px;
  overflow-y: auto;
  margin: 0 4px 4px;
  padding: 4px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-module-platform);
}

.sdshOrchMenuOption {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 28px;
  padding: 3px 8px;
  border: none;
  border-radius: calc(var(--dsw-radius-sm) - 2px);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  text-align: left;
  cursor: pointer;
}

.sdshOrchMenuOption[aria-checked='true'] {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 12%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-weight: 500;
}

.sdshOrchMenuOption:disabled {
  color: var(--dsw-alias-label-dimmed);
  cursor: default;
}

.sdshOrchMenuOptionText {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sdshOrchMenuOptionMeta {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

.sdshOrchEffortWrap {
  display: grid;
  gap: 4px;
  padding: 4px 6px 2px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.sdshOrchEffortChips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.sdshOrchEffortChip {
  padding: 2px 7px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 999px;
  corner-shape: round;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  cursor: pointer;
}

.sdshOrchEffortChip[aria-checked='true'] {
  border-color: var(--dsw-alias-state-business-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
  font-weight: 500;
}

.sdshOrchMenuWarn {
  display: grid;
  gap: 4px;
  margin: 2px 4px;
  padding: 6px 8px;
  border-radius: var(--dsw-radius-sm);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent);
  color: var(--dsw-alias-state-warn-label);
  font-size: 11px;
  line-height: 16px;
}

.sdshOrchMenuFooter {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 6px 2px;
}

.sdshOrchMenuAction {
  padding: 2px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-link);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  cursor: pointer;
}

.sdshOrchMenuAction:disabled {
  opacity: 0.45;
  cursor: default;
}

/* Composer dock phase bar (conversation.input.dock) */
.sdshOrchDockWrap {
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 760px);
  margin: 0 auto 6px;
  padding: 0 12px;
  pointer-events: auto;
}

.sdshOrchDockBar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  padding: 6px 11px;
  border: 0;
  border-radius: var(--dsw-radius-md);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l2);
  box-shadow: var(--dsw-elevation-panel);
  background: var(--dsw-specific-menu);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}

.sdshOrchDockMain {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  min-width: 0;
  flex: 1 1 200px;
}

.sdshOrchPhaseBadge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 1px 8px;
  border-radius: 999px;
  corner-shape: round;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  white-space: nowrap;
}

.sdshOrchPhaseDot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  corner-shape: round;
  flex: none;
  background: var(--dsw-alias-state-idle-primary);
}

.sdshOrchDockBar[data-phase='planning'] .sdshOrchPhaseBadge {
  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 14%, transparent);
  color: var(--dsw-alias-state-business-primary);
}

.sdshOrchDockBar[data-phase='planning'] .sdshOrchPhaseDot {
  background: var(--dsw-alias-state-business-primary);
}

.sdshOrchDockBar[data-phase='awaiting_approval'] .sdshOrchPhaseBadge,
.sdshOrchDockBar[data-phase='unready'] .sdshOrchPhaseBadge {
  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 14%, transparent);
  color: var(--dsw-alias-state-warn-label);
}

.sdshOrchDockBar[data-phase='awaiting_approval'] .sdshOrchPhaseDot,
.sdshOrchDockBar[data-phase='unready'] .sdshOrchPhaseDot {
  background: var(--dsw-alias-state-warn-primary);
}

.sdshOrchDockBar[data-phase='executing'] .sdshOrchPhaseBadge {
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent);
  color: var(--dsw-alias-state-success-primary);
}

.sdshOrchDockBar[data-phase='executing'] .sdshOrchPhaseDot {
  background: var(--dsw-alias-state-success-primary);
}

.sdshOrchDockBar[data-phase='reviewing'] .sdshOrchPhaseBadge {
  background: color-mix(in srgb, var(--dsw-alias-state-done-primary) 14%, transparent);
  color: var(--dsw-alias-state-done-primary);
}

.sdshOrchDockBar[data-phase='reviewing'] .sdshOrchPhaseDot {
  background: var(--dsw-alias-state-done-primary);
}

.sdshOrchDockModel {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
}

.sdshOrchDockRoute {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.sdshOrchDockMeta {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  flex: none;
}

.sdshOrchDockChip {
  padding: 1px 7px;
  border-radius: 999px;
  corner-shape: round;
  border: 0.5px solid var(--dsw-alias-border-l2);
  background: var(--dsw-alias-bg-module-platform);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.sdshOrchDockBtn {
  padding: 1px 8px;
  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, transparent);
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-link);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  cursor: pointer;
}

@media (hover: hover) {
  .sdshOrchBtn:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .sdshOrchBtn[data-variant='primary']:hover:not(:disabled) {
    background: var(--dsw-alias-button-primary-hover);
  }
  .sdshOrchSegBtn:hover:not([aria-pressed='true']) {
    color: var(--dsw-alias-label-primary);
  }
  .sdshOrchMenuCell:hover:not(:disabled),
  .sdshOrchMenuOption:hover:not(:disabled),
  .sdshOrchMenuAction:hover:not(:disabled) {
    background: var(--dsw-alias-interactive-bg-hover);
  }
  .sdshOrchDockBtn:hover {
    background: var(--dsw-alias-interactive-bg-hover);
  }
}

@media (max-width: 640px) {
  .sdshOrchRoleGrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .sdshOrchRow {
    flex-direction: column;
    align-items: stretch;
  }
  .sdshOrchRowControls {
    justify-content: flex-start;
  }
  .sdshOrchDockWrap {
    padding: 0 6px;
  }
}
`

/**
 * Inject orchestrator styles into document.head idempotently.
 * @returns Disposer removing the injected style element.
 */
export function installOrchestratorStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (document.getElementById(STYLE_ID) !== null) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}
