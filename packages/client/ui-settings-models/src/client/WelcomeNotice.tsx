/** Single-page DSHU introduction shared by Web and Desktop. */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { FISH_LOGO_PATH } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { WelcomeNoticeState, WelcomeNoticeStore } from './welcome-store.ts'
import type { en } from './locales.ts'
import { OnboardingModal } from './OnboardingModal.tsx'
import { playInk } from './ink-flow.ts'
import css from './WelcomeNotice.module.css'

/** The desktop icon at its native tile bounds, styled with SuperDSH's signature gradient. */
function Emblem() {
  const tile = useId()
  return (
    <svg viewBox="31 31 962 962" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={tile} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#1e3a8a" />
          <stop offset="0.52" stopColor="#2563eb" />
          <stop offset="1" stopColor="#06b6d4" />
        </linearGradient>
      </defs>
      <rect x="32" y="32" width="960" height="960" rx="224" fill={`url(#${tile})`} stroke="#60a5fa" strokeOpacity="0.45" strokeWidth="2" />
      <path d={FISH_LOGO_PATH} transform="translate(157 261) scale(32.5)" fill="#fff" />
    </svg>
  )
}

/** Metallic SuperDSH wordmark rendered cleanly above the ink-flow animation. */
function Wordmark({ label }: { label: string }) {
  const metal = useId()
  const fill = `url(#${metal})`
  return (
    <svg className={css.mark} viewBox="0 0 420 84" aria-hidden="true" aria-label={label} focusable="false">
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2=".13" y2="1">
          <stop stopColor="var(--brushed-top)" />
          <stop offset=".44" stopColor="var(--brushed-mid)" />
          <stop offset=".62" stopColor="var(--brushed-light)" />
          <stop offset="1" stopColor="var(--brushed-bottom)" />
        </linearGradient>
      </defs>
      <text
        x="210"
        y="62"
        textAnchor="middle"
        fill={fill}
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        fontSize="62"
        fontWeight="800"
        letterSpacing="2"
      >
        {label}
      </text>
    </svg>
  )
}

/** Registration-side dependencies of {@link WelcomeNotice}. */
export interface WelcomeNoticeInjected {
  hooks: {
    /** Durable acknowledgement state. */
    welcome: SnapshotStore<WelcomeNoticeState>
  }
  /** Welcome acknowledgement controller. */
  controller: WelcomeNoticeStore
  /** Onboarding copy. */
  t: (key: keyof typeof en) => string
}

/** Coordinator owner props plus this step's injected face. */
export type WelcomeNoticeProps =
  PropsRuntime<'settings.onboarding'> & InjectFace<WelcomeNoticeInjected>

/**
 * Render the current notice until its exact copy version is acknowledged.
 * @param props - settings-shell owner state and welcome dependencies.
 * @returns the welcome modal or null while the step decides not to show.
 */
export function WelcomeNotice(props: WelcomeNoticeProps): ReactNode {
  const { complete, controller, useWelcome, t } = props
  const canvas = useRef<HTMLCanvasElement>(null)
  const tile = useRef<HTMLDivElement>(null)
  const mark = t('welcomeMark')
  const state = useWelcome(snapshot => snapshot)
  const finished = useRef(false)
  const [entry, setEntry] = useState<'waiting' | 'saving' | 'entering' | 'closed'>('waiting')
  const entering = entry === 'entering'
  const finish = useCallback((): void => {
    if (finished.current) return
    finished.current = true
    setEntry('closed')
    controller.finishUpgrade()
    complete()
  }, [complete, controller])

  useEffect(() => {
    if (state.status === 'idle') void controller.load()
  }, [controller, state.status])

  useEffect(() => {
    if (entry === 'waiting' && !state.upgrade && state.acknowledged) finish()
  }, [entry, finish, state.acknowledged, state.upgrade])

  const visible = entry !== 'closed' && (entry !== 'waiting' || state.upgrade === true
    || (state.status !== 'idle' && state.status !== 'loading' && !state.acknowledged))
  useLayoutEffect(() => {
    if (visible && canvas.current && tile.current) return playInk(canvas.current, tile.current)
  }, [visible])

  useEffect(() => {
    if (!state.upgrade) return
    const open = () => {
      if (!document.hidden) controller.startUpgrade()
    }
    document.addEventListener('visibilitychange', open)
    open()
    return () => { document.removeEventListener('visibilitychange', open) }
  }, [controller, state.upgrade])

  useEffect(() => {
    if (!entering) return
    const timeout = window.setTimeout(finish, 360)
    return () => { window.clearTimeout(timeout) }
  }, [entering, finish])

  if (!visible) return null

  const acknowledge = async (): Promise<void> => {
    if (entry !== 'waiting') return
    setEntry('saving')
    if (!state.upgrade && state.error === null && !await controller.acknowledge()) {
      setEntry('waiting')
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)').matches) setEntry('entering')
    else finish()
  }

  return (
    <OnboardingModal title={t('welcomeTitle')} focusTitle sceneClass={css.scene}>
      <div className={css.stage} data-entering={entering || undefined}>
        <div className={css.identity}>
          <div ref={tile} className={css.emblem} aria-hidden="true"><Emblem /></div>
          <Wordmark label={mark} />
          <p className={css.motto}>{t('welcomeBody')}</p>
        </div>
        <canvas ref={canvas} className={css.stream} aria-hidden="true" />
        <button className={css.enter} type="button" disabled={entry !== 'waiting' || state.status === 'saving'} onClick={() => { void acknowledge() }}>
          {t('welcomeContinue')}
        </button>
        {state.error === null ? null : <p className={css.error} role="alert">{t('welcomeError')}</p>}
      </div>
    </OnboardingModal>
  )
}
