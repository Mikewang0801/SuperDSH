/** Stable visual identities for shipped and SuperDSH modes. */
import {
  IconAgentPresetOutlineRegular, IconCodeOutlineRegular, IconFilesDiffOutlineRegular, IconGlobeOutlineRegular,
  IconInspectOutlineRegular, IconListPenOutlineRegular, IconNewChatOutlineRegular, IconShieldOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'

const icons = new Map([
  ['standard', IconCodeOutlineRegular],
  ['security', IconShieldOutlineRegular],
  ['reverse', IconInspectOutlineRegular],
  ['writing', IconListPenOutlineRegular],
  ['research', IconGlobeOutlineRegular],
  ['review', IconFilesDiffOutlineRegular],
  ['chat', IconNewChatOutlineRegular],
])

/** @param props - Preset identity and host-controlled icon sizing. @returns Its mode glyph, or the generic custom-preset glyph. */
export function PresetIcon({ id, size = 16, className }: { id: string; size?: number; className?: string | undefined }) {
  const Icon = icons.get(id) ?? IconAgentPresetOutlineRegular
  return <Icon size={size} className={className} />
}
