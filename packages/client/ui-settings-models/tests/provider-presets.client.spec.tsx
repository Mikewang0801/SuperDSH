// @vitest-environment jsdom
/** Unit and component tests for custom API templates and catalog provider filtering. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Schema from '@deepseek-ai/schemastery'
import { Context } from '@deepseek-ai/cordis'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import type { CredentialInfo, LlmConfigurableProvider, RemoteResult, SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { CustomProviderCard } from '../src/client/CustomProviderCard.tsx'
import { ModelsSection, type ModelsSectionInjected, type ModelsSectionProps } from '../src/client/ModelsSection.tsx'
import { createModelsOperations } from '../src/client/operations.ts'
import { ModelsSettingsStore } from '../src/client/store.ts'
import { en } from '../src/client/locales.ts'
import { matchesCatalogProvider, uniqueRouteId } from '../src/client/provider-presets.ts'
import { settingsSchema } from './settings-schema.client.ts'

afterEach(cleanup)

const t: ModelsSectionInjected['t'] = key => en[key]

const PiAiConfig = Schema.object({
  providers: Schema.dict(Schema.object({
    apiKeyEnv: Schema.string().role('credential-ref'),
    api: Schema.union(['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']),
    baseURL: Schema.string(),
    models: Schema.array(Schema.object({ id: Schema.string().required() })),
  })),
})

const DeepSeekConfig = Schema.object({
  apiKeyEnv: Schema.string().role('credential-ref'),
  baseURL: Schema.string(),
  models: Schema.array(Schema.object({ id: Schema.string().required() })).default([{ id: 'deepseek-v4-flash' }]),
})

function remoteOk<T>(value: T) {
  return { ok: true as const, value }
}

function makeWireNamespaces(): SettingsNamespaceView[] {
  return [
    {
      ns: 'llm-deepseek',
      schema: JSON.parse(JSON.stringify(DeepSeekConfig.toJSON())) as JsonValue,
      value: { apiKeyEnv: 'DEEPSEEK_API_KEY', baseURL: 'https://api.deepseek.com/anthropic', models: [{ id: 'deepseek-v4-flash' }] },
      autoGenerate: true,
      applies: 'live',
      secrets: [],
      revision: 0,
    },
    {
      ns: 'llm-pi-ai',
      schema: JSON.parse(JSON.stringify(PiAiConfig.toJSON())) as JsonValue,
      value: { providers: {} },
      user: { providers: {} },
      autoGenerate: true,
      applies: 'live',
      secrets: [],
      revision: 3,
    },
  ]
}

function createSectionFace(catalogEntries: LlmConfigurableProvider[]) {
  const namespaces = makeWireNamespaces()
  const face = {
    llm: {
      listProviders: vi.fn(async () => remoteOk([{ id: 'deepseek-official', name: 'DeepSeek' }])),
      listConfigurableProviders: vi.fn(async () => remoteOk(catalogEntries)),
      discoverModels: vi.fn(async () => remoteOk([])),
    },
    settings: {
      describe: vi.fn(async () => remoteOk({ writable: true, hasDocument: false, namespaces })),
      update: vi.fn(async () => remoteOk(namespaces[1]!)),
      mutate: vi.fn(async () => remoteOk(namespaces[1]!)),
    },
    credentials: {
      describe: vi.fn(async (refs: string[]): Promise<RemoteResult<Record<string, CredentialInfo>>> =>
        remoteOk(Object.fromEntries(refs.map(ref => [ref, {
          configured: ref === 'DEEPSEEK_API_KEY',
          writable: true,
        }])))),
      set: vi.fn(async () => remoteOk(undefined)),
      unset: vi.fn(async () => remoteOk(undefined)),
    },
  }
  const ctx = Object.assign(new Context(), {
    remote: {
      ...face,
      session: { initializeDefaultModel: async () => ({ ok: true, value: undefined }) },
    },
  })
  return { face, ctx }
}

async function mountCatalogSection(catalogEntries: LlmConfigurableProvider[]) {
  const { ctx } = createSectionFace(catalogEntries)
  const mirror = new SettingsDescribeMirror(ctx)
  const controller = new ModelsSettingsStore(ctx, settingsSchema, mirror)
  await controller.load()
  const injected: ModelsSectionProps = {
    close: () => {},
    controller,
    useSnapshot: bindSnapshotSelector(controller.store),
    operations: createModelsOperations(ctx),
    schema: settingsSchema,
    t,
    renderSlot: () => null,
  }
  render(<ModelsSection {...injected} />)
  fireEvent.click(screen.getByRole('button', { name: en.add }))
}

function dormantCatalogEntry(provider: string): LlmConfigurableProvider {
  return {
    provider,
    displayName: provider,
    settingsNs: 'llm-pi-ai',
    settingsPath: ['providers', provider],
    defaultBaseURL: `https://${provider}.example/v1`,
    nativeAuth: { env: [`${provider.toUpperCase().replaceAll('-', '_')}_API_KEY`], oauth: false },
  }
}

describe('provider-presets helpers', () => {
  it('increments colliding route ids', () => {
    expect(uniqueRouteId('ollama', [])).toBe('ollama')
    expect(uniqueRouteId('ollama', ['ollama'])).toBe('ollama-2')
    expect(uniqueRouteId('ollama', ['ollama', 'ollama-2'])).toBe('ollama-3')
  })

  it('matches catalog providers by id, displayName, and bilingual aliases', () => {
    expect(matchesCatalogProvider('openai', 'openai', '')).toBe(true)
    expect(matchesCatalogProvider('zai-coding-cn', 'zai-coding-cn', '智谱')).toBe(true)
    expect(matchesCatalogProvider('moonshotai-cn', 'moonshotai-cn', 'kimi')).toBe(true)
    expect(matchesCatalogProvider('anthropic', 'anthropic', 'Claude')).toBe(true)
    expect(matchesCatalogProvider('openai', 'OpenAI Chat', 'Chat')).toBe(true)
    expect(matchesCatalogProvider('openai', 'openai', 'anthropic')).toBe(false)
  })
})

describe('CustomProviderCard quick templates', () => {
  it('prefills endpoint, protocol, route id, and placeholder key while skipping taken ids', () => {
    const { ctx } = createSectionFace([])
    render(
      <CustomProviderCard
        taken={['ollama']}
        protocols={['openai-completions', 'anthropic-messages', 'google-generative-ai']}
        reasoningLevels={['off', 'low', 'medium', 'high']}
        revision={3}
        operations={createModelsOperations(ctx as never)}
        t={t}
        readOnly={false}
        onClose={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }))

    expect(screen.getByRole<HTMLInputElement>('textbox', { name: en.customRoute }).value).toBe('ollama-2')
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: en.customDisplayName }).value).toBe('Ollama')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.customApi }).value).toBe('openai-completions')
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: en.baseUrl }).value).toBe('http://127.0.0.1:11434/v1')
    expect(screen.getByLabelText<HTMLInputElement>(en.keyInput).value).toBe('ollama')
  })

  it('preserves an already typed API key and hides templates for unsupported protocols', () => {
    const { ctx } = createSectionFace([])
    render(
      <CustomProviderCard
        taken={[]}
        protocols={['openai-completions']}
        reasoningLevels={['off', 'low']}
        revision={3}
        operations={createModelsOperations(ctx as never)}
        t={t}
        readOnly={false}
        onClose={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: 'Anthropic 中转' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Gemini 中转' })).toBeNull()

    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-user-secret' } })
    fireEvent.click(screen.getByRole('button', { name: 'Ollama' }))

    expect(screen.getByLabelText<HTMLInputElement>(en.keyInput).value).toBe('sk-user-secret')
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: en.customRoute }).value).toBe('ollama')
  })

  it('highlights active template, clears prior placeholder keys on keyed switch, focuses key input, and runs inline connectivity test', async () => {
    const { face, ctx } = createSectionFace([])
    face.llm.discoverModels.mockResolvedValueOnce(remoteOk([{ id: 'gpt-4o', name: 'GPT-4o' }] as never))
    render(
      <CustomProviderCard
        taken={[]}
        protocols={['openai-completions', 'anthropic-messages', 'google-generative-ai']}
        reasoningLevels={['off', 'low']}
        revision={3}
        operations={createModelsOperations(ctx as never)}
        t={t}
        readOnly={false}
        onClose={vi.fn()}
      />,
    )

    const ollamaBtn = screen.getByRole('button', { name: 'Ollama' })
    const openAiBtn = screen.getByRole('button', { name: 'OpenAI 中转' })
    const keyInput = screen.getByLabelText<HTMLInputElement>(en.keyInput)

    // Pick Ollama -> active pressed state + placeholder key filled.
    fireEvent.click(ollamaBtn)
    expect(ollamaBtn.getAttribute('aria-pressed')).toBe('true')
    expect(openAiBtn.getAttribute('aria-pressed')).toBe('false')
    expect(keyInput.value).toBe('ollama')

    // Switch to keyed OpenAI template -> placeholder key cleared, OpenAI active, key input focused.
    fireEvent.click(openAiBtn)
    await Promise.resolve()
    expect(openAiBtn.getAttribute('aria-pressed')).toBe('true')
    expect(ollamaBtn.getAttribute('aria-pressed')).toBe('false')
    expect(keyInput.value).toBe('')
    expect(document.activeElement).toBe(keyInput)

    // Enter API key and click inline connectivity test without echoing key in UI status.
    fireEvent.change(keyInput, { target: { value: 'sk-live-secret-999' } })
    const testBtn = screen.getByRole('button', { name: en.customConnectivityTest })
    fireEvent.click(testBtn)

    const status = await screen.findByText('Connected — 1 models available.')
    expect(status.getAttribute('role')).toBe('status')
    expect(status.textContent).not.toContain('sk-live-secret-999')
    expect(face.llm.discoverModels).toHaveBeenCalledWith('llm-pi-ai', {
      baseURL: 'https://api.example.com/v1',
      api: 'openai-completions',
      apiKey: 'sk-live-secret-999',
    })
  })
})

describe('ModelsSection catalog discovery', () => {
  const deepSeek: LlmConfigurableProvider = {
    provider: 'deepseek-official',
    displayName: 'DeepSeek',
    settingsNs: 'llm-deepseek',
    settingsPath: [],
  }

  it('keeps popular chips and filter hidden when addable count is at most 6', async () => {
    await mountCatalogSection([
      deepSeek,
      ...['openai', 'anthropic', 'google'].map(dormantCatalogEntry),
    ])

    expect(screen.queryByText(en.catalogPopular)).toBeNull()
    expect(screen.queryByRole('textbox', { name: en.catalogFilterPlaceholder })).toBeNull()
  })

  it('renders popular chips and filters catalog providers by bilingual aliases', async () => {
    await mountCatalogSection([
      deepSeek,
      ...[
        'openai',
        'anthropic',
        'google',
        'openrouter',
        'moonshotai-cn',
        'zai-coding-cn',
        'minimax-cn',
      ].map(dormantCatalogEntry),
    ])

    expect(screen.getByText(en.catalogPopular)).toBeTruthy()
    const filterInput = screen.getByRole<HTMLInputElement>('textbox', { name: en.catalogFilterPlaceholder })
    const providerSelect = screen.getByRole<HTMLButtonElement>('button', { name: en.provider })

    fireEvent.change(filterInput, { target: { value: '智谱' } })
    expect(providerSelect.value).toBe('zai-coding-cn')

    fireEvent.change(filterInput, { target: { value: 'nonexistent-xyz' } })
    expect(screen.getByText(en.catalogFilterEmpty)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en.catalogFilterClear }))
    expect(filterInput.value).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Claude' }))
    expect(providerSelect.value).toBe('anthropic')
  })
})
