export type ToolId =
  | 'merge'
  | 'split'
  | 'id-photo'
  | 'edit'
  | 'convert'
  | 'compress'
  | 'crop'
  | 'add-pages';

export const TOOLS: ReadonlyArray<{ id: ToolId; title: string; line: string }> = [
  { id: 'merge', title: 'Merge PDFs', line: 'Staple several files into one, in your order.' },
  { id: 'split', title: 'Split PDF', line: 'Cut a document into separate files.' },
  {
    id: 'id-photo',
    title: 'ID Photo',
    line: 'Passport and ID sizes, with background changes where allowed.',
  },
  { id: 'edit', title: 'Delete & Reorder', line: 'Take pages out or move them around.' },
  { id: 'convert', title: 'Convert', line: 'iPhone photos, images, PDF, Word, and Markdown.' },
  { id: 'compress', title: 'Compress PDF', line: 'Press a file down to a smaller size.' },
  { id: 'crop', title: 'Crop PDF', line: 'Trim the margins off your pages.' },
  { id: 'add-pages', title: 'Add Pages', line: 'Slip in blank pages, images, or another PDF.' },
];
