export interface GenerateSuperdshUpdateMetadataOptions {
  readonly dir: string
  readonly tag: string
  readonly repo?: string
  readonly notesFile: string
  readonly existingNotesFile?: string
  readonly requireAll?: boolean
  readonly releaseDate?: string
}

export function generateSuperdshUpdateMetadata(options: GenerateSuperdshUpdateMetadataOptions): Promise<void>
