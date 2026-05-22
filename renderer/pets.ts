import type { AppearancePreset } from '../shared/config/PetConfig'

export const BUILT_IN_PETS: AppearancePreset[] = [
  {
    id: 'default-emoji',
    displayName: 'Default',
    description: 'Simple text companion.',
    builtIn: true,
    appearance: { type: 'emoji', value: '(o_o)', scale: 1 },
  },
  {
    id: 'clawd',
    displayName: 'Clawd',
    description: 'Hatch Pet spritesheet from Claude Code.',
    builtIn: true,
    appearance: {
      type: 'spritesheet',
      value: 'pets/Clawd/spritesheet.webp',
      scale: 1,
    },
  },
]

export function findBuiltInPet(id: string): AppearancePreset | undefined {
  return BUILT_IN_PETS.find((pet) => pet.id === id)
}
