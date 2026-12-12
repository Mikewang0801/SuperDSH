/** Scoped Kettu-inspired theme-aware styles for the SuperDSH usage panel. */

const STYLE_ID = 'superdsh-usage-styles'

const CSS_TEXT = `
.sdshUsageRoot {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: 20px 24px 36px;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageContainer {
  max-width: 1080px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sdshUsageHeader {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.sdshUsageTitleRow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.sdshUsageTitle {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageMetaText {
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

.sdshUsageControlRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.sdshUsageSelect {
  height: 30px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.sdshUsageSegGroup {
  display: inline-flex;
  align-items: center;
  padding: 2px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-module-platform);
  gap: 2px;
}

.sdshUsageSegBtn {
  height: 26px;
  padding: 0 10px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}

.sdshUsageSegBtn:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
}

.sdshUsageSegBtnActive {
  background: var(--dsw-alias-settings-card-fill);
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.sdshUsageActionBtn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-settings-card-fill);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.sdshUsageActionBtn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}

.sdshUsageActionBtn:disabled {
  opacity: 0.45;
  cursor: default;
}

.sdshUsageSpacer {
  flex: 1 1 auto;
}

.sdshUsageKpiGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

@media (max-width: 720px) {
  .sdshUsageKpiGrid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.sdshUsageCard {
  border: 0.5px solid var(--dsw-alias-settings-card-stroke);
  background: var(--dsw-alias-settings-card-fill);
  border-radius: var(--dsw-radius-xl);
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.sdshUsageKpiTop {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.sdshUsageKpiLabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.sdshUsageKpiRange {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

.sdshUsageKpiMain {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
}

.sdshUsageKpiValue {
  font-size: 26px;
  line-height: 32px;
  font-weight: 700;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageKpiSub {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}

.sdshUsageDeltaPos {
  color: var(--dsw-alias-state-success-primary);
  font-weight: 500;
}

.sdshUsageDeltaNeg {
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}

.sdshUsageSectionHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}

.sdshUsageSectionTitle {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageLegend {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}

.sdshUsageLegendItem {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.sdshUsageDot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: none;
}

.sdshUsageSummaryStrip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  padding-top: 6px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

.sdshUsageBreakdownGrid {
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr);
  gap: 18px;
  align-items: center;
}

@media (max-width: 720px) {
  .sdshUsageBreakdownGrid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.sdshUsageDonutWrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.sdshUsageDonutCenterText {
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.sdshUsageDonutTotal {
  font-size: 18px;
  line-height: 24px;
  font-weight: 700;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageDonutSub {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
}

.sdshUsageTable {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}

.sdshUsageTable th {
  text-align: left;
  font-weight: 500;
  color: var(--dsw-alias-label-tertiary);
  padding: 6px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
}

.sdshUsageTable th:not(:first-child),
.sdshUsageTable td:not(:first-child) {
  text-align: right;
}

.sdshUsageTable td {
  padding: 7px 8px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}

.sdshUsageTable tr:last-child td {
  border-bottom: none;
}

.sdshUsageRowNameCell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 280px;
}

.sdshUsageRowNameText {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sdshUsageMuted {
  color: var(--dsw-alias-label-tertiary);
}

.sdshUsageStreakGrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 24px;
  padding-top: 8px;
  border-top: 0.5px solid var(--dsw-alias-border-l2);
}

.sdshUsageStreakItem {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sdshUsageStreakVal {
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}

.sdshUsageTooltip {
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-secondary);
  min-height: 16px;
}

.sdshUsageEmptyState {
  padding: 28px 18px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.sdshUsageExpandBtn {
  align-self: center;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  padding: 4px 10px;
}

.sdshUsageExpandBtn:hover {
  color: var(--dsw-alias-label-primary);
}
`

export function installUsageStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  if (document.getElementById(STYLE_ID) !== null) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS_TEXT
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}
