/** Built-in quick templates for custom model APIs and popular catalog discovery helpers. */

/** One prefilled gateway or local-model template for the Custom model API card. */
export interface CustomApiTemplate {
  /** Stable template identifier. */
  readonly id: string
  /** Short chip label displayed in the card. */
  readonly label: string
  /** Preferred settings route key (deduplicated against existing providers). */
  readonly route: string
  /** Human-readable provider display name. */
  readonly displayName: string
  /** Wire protocol identifier accepted by `llm-pi-ai`. */
  readonly api: string
  /** Default endpoint URL for the template. */
  readonly baseURL: string
  /** Optional placeholder API key for local servers without real authentication. */
  readonly placeholderKey?: string
}

/** Curated custom API templates for local servers, domestic providers, and common relays. */
export const CUSTOM_API_TEMPLATES: readonly CustomApiTemplate[] = [
  {
    id: 'ollama',
    label: 'Ollama',
    route: 'ollama',
    displayName: 'Ollama',
    api: 'openai-completions',
    baseURL: 'http://127.0.0.1:11434/v1',
    placeholderKey: 'ollama',
  },
  {
    id: 'lm-studio',
    label: 'LM Studio',
    route: 'lm-studio',
    displayName: 'LM Studio',
    api: 'openai-completions',
    baseURL: 'http://127.0.0.1:1234/v1',
    placeholderKey: 'lm-studio',
  },
  {
    id: 'siliconflow',
    label: '硅基流动',
    route: 'siliconflow',
    displayName: '硅基流动 SiliconFlow',
    api: 'openai-completions',
    baseURL: 'https://api.siliconflow.cn/v1',
  },
  {
    id: 'volcengine-ark',
    label: '火山方舟',
    route: 'volcengine-ark',
    displayName: '火山方舟 Ark',
    api: 'openai-completions',
    baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
  },
  {
    id: 'dashscope',
    label: '阿里百炼',
    route: 'dashscope',
    displayName: '阿里百炼 DashScope',
    api: 'openai-completions',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
  {
    id: 'openai-relay',
    label: 'OpenAI 中转',
    route: 'openai-relay',
    displayName: 'OpenAI 中转',
    api: 'openai-completions',
    baseURL: 'https://api.example.com/v1',
  },
  {
    id: 'anthropic-relay',
    label: 'Anthropic 中转',
    route: 'anthropic-relay',
    displayName: 'Anthropic 中转',
    api: 'anthropic-messages',
    baseURL: 'https://api.example.com',
  },
  {
    id: 'gemini-relay',
    label: 'Gemini 中转',
    route: 'gemini-relay',
    displayName: 'Gemini 中转',
    api: 'google-generative-ai',
    baseURL: 'https://api.example.com/v1beta',
  },
]

/**
 * Derive a non-colliding route key by appending `-2`, `-3`, ... when `base` is already taken.
 * @param base - preferred route identifier.
 * @param taken - already declared provider route keys.
 * @returns unique route key.
 */
export function uniqueRouteId(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base
  let index = 2
  while (taken.includes(`${base}-${String(index)}`)) {
    index += 1
  }
  return `${base}-${String(index)}`
}

/** Quick-pick metadata for frequently used built-in catalog providers. */
export interface PopularCatalogProvider {
  readonly provider: string
  readonly label: string
}

/** Curated popular providers surfaced as one-click chips above the full catalog dropdown. */
export const POPULAR_CATALOG_PROVIDERS: readonly PopularCatalogProvider[] = [
  { provider: 'openai', label: 'OpenAI' },
  { provider: 'anthropic', label: 'Claude' },
  { provider: 'google', label: 'Gemini' },
  { provider: 'openrouter', label: 'OpenRouter' },
  { provider: 'moonshotai-cn', label: 'Kimi 国内' },
  { provider: 'zai-coding-cn', label: '智谱 GLM' },
  { provider: 'minimax-cn', label: 'MiniMax' },
  { provider: 'xai', label: 'xAI Grok' },
  { provider: 'qwen-token-plan-cn', label: '通义千问' },
]

/** Chinese and English search aliases keyed by pi-ai catalog provider id. */
export const CATALOG_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  openai: ['gpt', 'chatgpt', 'openai'],
  anthropic: ['claude', 'anthropic'],
  google: ['gemini', 'google'],
  'google-vertex': ['vertex', 'gemini', 'google'],
  openrouter: ['openrouter', '聚合', '路由'],
  moonshotai: ['kimi', 'moonshot', '月之暗面'],
  'moonshotai-cn': ['kimi', 'moonshot', '月之暗面', '国内'],
  'kimi-coding': ['kimi', 'moonshot', 'coding'],
  zai: ['glm', 'zhipu', '智谱', 'chatglm'],
  'zai-coding-cn': ['glm', 'zhipu', '智谱', 'chatglm', '国内'],
  minimax: ['minimax', 'hailuo', '海螺'],
  'minimax-cn': ['minimax', 'hailuo', '海螺', '国内'],
  'qwen-token-plan': ['qwen', 'tongyi', '阿里', '通义', '千问'],
  'qwen-token-plan-cn': ['qwen', 'tongyi', '阿里', '通义', '千问', '国内'],
  'qwen-token-plan-individual': ['qwen', 'tongyi', '阿里', '通义', '千问'],
  xai: ['grok', 'xai'],
  xiaomi: ['mimo', 'xiaomi', '小米'],
  'xiaomi-token-plan-cn': ['mimo', 'xiaomi', '小米', '国内'],
  deepseek: ['deepseek', '深度求索'],
  azure: ['azure', '微软', 'openai'],
  'amazon-bedrock': ['aws', 'bedrock', '亚马逊'],
  groq: ['groq'],
  mistral: ['mistral'],
  nvidia: ['nvidia', 'nim', '英伟达'],
  together: ['together'],
  fireworks: ['fireworks'],
  huggingface: ['huggingface', 'hf'],
  'github-copilot': ['copilot', 'github'],
}

/**
 * Match a catalog provider by id, display name, or Chinese/English search aliases.
 * @param providerId - route key in the provider catalog.
 * @param displayName - UI display name.
 * @param query - raw user filter text.
 * @returns true when the query is empty or matches any identifier/alias.
 */
export function matchesCatalogProvider(providerId: string, displayName: string, query: string): boolean {
  const normalized = query.trim().toLowerCase()
  if (normalized.length === 0) return true
  if (providerId.toLowerCase().includes(normalized)) return true
  if (displayName.toLowerCase().includes(normalized)) return true
  const aliases = CATALOG_SEARCH_ALIASES[providerId]
  return aliases !== undefined && aliases.some(alias => alias.toLowerCase().includes(normalized))
}
