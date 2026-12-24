import { useState, useSyncExternalStore } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import { getNavBadgeState, getSidebarRowView } from './selectors.ts'
import type { WorkflowClientStore } from './store.ts'

export { getNavBadgeState, getSidebarRowView } from './selectors.ts'
export type { NavBadgeState, SidebarRowView, SidebarTone } from './selectors.ts'

export interface SidebarStoreInjected {
  readonly store: WorkflowClientStore
}

function WorkflowGlyph({ size = 14 }: { readonly size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
      <rect x="5.5" y="1.5" width="5" height="3.8" rx="1" />
      <path d="M8 5.3v2.9m-4.5 2.8V8.2h9v2.8" />
      <rect x="1.5" y="11" width="4" height="3.5" rx="1" />
      <rect x="10.5" y="11" width="4" height="3.5" rx="1" />
    </svg>
  )
}

export function WorkflowNavBadge({
  wide,
  store,
  t,
}: PropsRuntime<'sidebar.panellist.trailing'> & PropsLocale<'superdsh-workflow'> & SidebarStoreInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const badge = getNavBadgeState(snapshot)
  if (!badge.visible) return null

  if (!wide) {
    return (
      <span
        className="sdshWfSbNavDot"
        data-tone={badge.tone}
        aria-hidden="true"
      />
    )
  }

  return (
    <span
      className="sdshWfSbNavCount"
      data-tone={badge.tone}
      aria-label={`${t('sidebarNavBadgeAria')}: ${badge.count}`}
    >
      {badge.label}
    </span>
  )
}

export function WorkflowSessionLeading({
  sessionId,
  store,
  t,
}: PropsRuntime<'sidebar.session.row.leading'> & PropsLocale<'superdsh-workflow'> & SidebarStoreInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const view = getSidebarRowView(snapshot, sessionId, t, Date.now())
  if (!view) return null

  return (
    <span className="sdshWfSbLeading" data-tone={view.tone} data-superdsh-wf-leading="">
      <WorkflowGlyph size={14} />
      <span className="sdshWfSrOnly">{t('sidebarLeadingAria')}</span>
    </span>
  )
}

export function WorkflowSessionTrailing({
  sessionId,
  store,
  t,
}: PropsRuntime<'sidebar.session.row.trailing'> & PropsLocale<'superdsh-workflow'> & SidebarStoreInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const view = getSidebarRowView(snapshot, sessionId, t, Date.now())
  if (!view) return null

  return (
    <span className="sdshWfSbPill" data-tone={view.tone} data-superdsh-wf-trailing="">
      {view.badgeText}
    </span>
  )
}

export function WorkflowSessionHover({
  sessionId,
  store,
  t,
}: PropsRuntime<'sidebar.session.row.hover'> & PropsLocale<'superdsh-workflow'> & SidebarStoreInjected) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [mountedAt] = useState(() => Date.now())
  const view = getSidebarRowView(snapshot, sessionId, t, mountedAt)
  if (!view) return null

  return (
    <div className="sdshWfSbHover" data-superdsh-wf-hover="">
      <div className="sdshWfSbHoverRow">
        <span className="sdshWfSbHoverIcon" data-tone={view.tone} aria-hidden="true">
          <WorkflowGlyph size={12} />
        </span>
        <span className="sdshWfSbHoverTitle">{view.templateName}</span>
      </div>
      <div className="sdshWfSbHoverStep">{view.stepLine}</div>
      <div className="sdshWfSbHoverStatus" data-tone={view.tone}>{view.statusLine}</div>
    </div>
  )
}
