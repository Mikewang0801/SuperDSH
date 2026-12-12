/** Idempotent stylesheet injection for superdsh-voice UI components. */

const STYLE_ELEMENT_ID = 'superdsh-voice-styles'

const VOICE_CSS = `
.sdsh-voice-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, var(--dsh-text-secondary, #a1a1aa));
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
}

.sdsh-voice-icon-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.08));
  color: var(--dsw-alias-label-primary, var(--dsh-text-primary, #f4f4f5));
}

.sdsh-voice-icon-btn:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

.sdsh-voice-icon-btn[data-active='listening'] {
  background: rgba(239, 68, 68, 0.16);
  color: #ef4444;
  animation: sdsh-voice-pulse 1.5s ease-in-out infinite;
}

.sdsh-voice-icon-btn[data-active='speaking'] {
  background: rgba(79, 124, 255, 0.16);
  color: #4f7cff;
}

@keyframes sdsh-voice-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.35); }
  50% { box-shadow: 0 0 0 5px rgba(239, 68, 68, 0); }
}

.sdsh-voice-eq {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 14px;
}

.sdsh-voice-eq > i {
  display: block;
  width: 2px;
  height: 6px;
  border-radius: 999px;
  background: currentColor;
  animation: sdsh-voice-bars 0.85s ease-in-out infinite;
}

.sdsh-voice-eq > i:nth-child(2) { animation-delay: 0.15s; height: 11px; }
.sdsh-voice-eq > i:nth-child(3) { animation-delay: 0.3s; height: 8px; }
.sdsh-voice-eq > i:nth-child(4) { animation-delay: 0.45s; height: 12px; }

.sdsh-voice-eq[data-paused='true'] > i {
  animation-play-state: paused;
  height: 5px;
}

@keyframes sdsh-voice-bars {
  0%, 100% { transform: scaleY(0.45); }
  50% { transform: scaleY(1); }
}

.sdsh-voice-overlay-wrap {
  box-sizing: border-box;
  width: 100%;
  max-width: var(--dsh-composer-card-max-width, 760px);
  margin: 0 auto 6px;
  padding: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  pointer-events: auto;
}

.sdsh-voice-overlay {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 11px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.12));
  background: var(--dsw-specific-menu, rgba(24, 24, 28, 0.94));
  color: var(--dsw-alias-label-primary, #f4f4f5);
  font-size: 12px;
  line-height: 1.4;
  box-shadow: var(--dsw-elevation-panel, 0 8px 24px rgba(0, 0, 0, 0.25));
}

.sdsh-voice-overlay[data-tone='warning'] {
  border-color: rgba(245, 158, 11, 0.35);
}

.sdsh-voice-overlay[data-tone='listening'] {
  border-color: rgba(239, 68, 68, 0.38);
}

.sdsh-voice-overlay[data-tone='speaking'] {
  border-color: rgba(79, 124, 255, 0.38);
}

.sdsh-voice-overlay-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.sdsh-voice-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  flex: none;
  background: #4f7cff;
}

.sdsh-voice-overlay[data-tone='listening'] .sdsh-voice-dot {
  background: #ef4444;
  animation: sdsh-voice-pulse 1.3s ease-in-out infinite;
}

.sdsh-voice-overlay[data-tone='warning'] .sdsh-voice-dot {
  background: #f59e0b;
}

.sdsh-voice-overlay-badge {
  flex: none;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, #f4f4f5);
}

.sdsh-voice-overlay-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}

.sdsh-voice-overlay-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.sdsh-voice-pill-btn {
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.14));
  background: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06));
  color: var(--dsw-alias-label-primary, #f4f4f5);
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  line-height: 1.5;
}

.sdsh-voice-pill-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}

.sdsh-voice-pill-btn[data-variant='danger'] {
  border-color: rgba(239, 68, 68, 0.35);
  color: #fca5a5;
}

/* Settings section */
.sdsh-voice-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: var(--dsw-alias-label-primary, #f4f4f5);
}

.sdsh-voice-settings-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}

.sdsh-voice-status-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 10px;
}

.sdsh-voice-status-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.1));
  background: var(--dsw-alias-bg-secondary, rgba(255, 255, 255, 0.03));
}

.sdsh-voice-status-title {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}

.sdsh-voice-status-value {
  font-size: 13px;
  font-weight: 600;
}

.sdsh-voice-status-value[data-ok='true'] {
  color: #34d399;
}

.sdsh-voice-status-value[data-ok='false'] {
  color: #fbbf24;
}

.sdsh-voice-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.08));
  background: var(--dsw-alias-bg-secondary, rgba(255, 255, 255, 0.02));
}

.sdsh-voice-row-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.sdsh-voice-row-title {
  font-size: 13px;
  font-weight: 500;
}

.sdsh-voice-row-hint {
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}

.sdsh-voice-select {
  min-width: 190px;
  max-width: 260px;
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255, 255, 255, 0.14));
  background: var(--dsw-alias-bg-primary, #18181b);
  color: var(--dsw-alias-label-primary, #f4f4f5);
  font-size: 12px;
}

.sdsh-voice-range-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 190px;
}

.sdsh-voice-range {
  flex: 1;
  accent-color: #4f7cff;
}

.sdsh-voice-range-val {
  min-width: 40px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}

.sdsh-voice-toggle {
  position: relative;
  width: 38px;
  height: 22px;
  border-radius: 999px;
  border: none;
  padding: 2px;
  cursor: pointer;
  background: rgba(255, 255, 255, 0.18);
  transition: background-color 0.16s ease;
}

.sdsh-voice-toggle[aria-checked='true'] {
  background: #4f7cff;
}

.sdsh-voice-toggle-thumb {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 999px;
  background: #ffffff;
  transition: transform 0.16s ease;
}

.sdsh-voice-toggle[aria-checked='true'] .sdsh-voice-toggle-thumb {
  transform: translateX(16px);
}

.sdsh-voice-tip {
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid rgba(79, 124, 255, 0.25);
  background: rgba(79, 124, 255, 0.08);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.sdsh-voice-tip-title {
  font-size: 12px;
  font-weight: 600;
  color: #93c5fd;
}

.sdsh-voice-tip-body {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
}
`

export function ensureVoiceStyles(): () => void {
  if (typeof document === 'undefined') return () => {}
  let el = document.getElementById(STYLE_ELEMENT_ID) as HTMLStyleElement | null
  if (el === null) {
    el = document.createElement('style')
    el.id = STYLE_ELEMENT_ID
    el.textContent = VOICE_CSS
    document.head.appendChild(el)
  }
  return () => {
    const existing = document.getElementById(STYLE_ELEMENT_ID)
    if (existing !== null) existing.remove()
  }
}
