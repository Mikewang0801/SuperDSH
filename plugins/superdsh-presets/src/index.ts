import { type Context, Service } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { SUPERDSH_PRESETS } from './presets.ts'

export { SUPERDSH_PRESETS }
export const name = 'superdsh-presets'

export default class SuperDshPresets {
  static inject = ['agentPresets']
  constructor(private readonly ctx: Context) {}

  async* [Service.init]() {
    for (const preset of SUPERDSH_PRESETS) {
      yield await this.ctx.agentPresets.register(preset)
    }
  }
}
