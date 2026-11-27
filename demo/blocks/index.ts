import { defineBlock, icons } from '../../src'
import SpeakerLine from './SpeakerLine.vue'
import PersonChip from './PersonChip.vue'
import UploadBox from './UploadBox.vue'

export const Speaker = defineBlock({
  name: 'speakerLine',
  content: 'inline',
  attrs: { role: { default: 'host' } },
  component: SpeakerLine,
  html: { tag: 'p' },
  slash: { title: { en: 'Speaker line', pl: 'Wypowiedź' }, description: { en: 'Line with a speaker role.', pl: 'Linia z rolą mówiącego.' }, icon: icons.IconQuote, keywords: ['speaker', 'transcript', 'wypowiedz', 'rozmowa'] },
  markdown: { serialize: (node, helpers) => `**${node.attrs?.role}:** ${helpers.renderChildren(node.content ?? [])}` },
})

export const Person = defineBlock({
  name: 'person',
  kind: 'inline',
  attrs: {
    personId: { default: null, type: 'string' },
    name: { default: '' },
    status: { default: 'suggested' },
    role: { default: 'Owner' },
    due: { default: null, type: 'string' },
  },
  component: PersonChip,
  renderText: (attributes) => `@${attributes.name}`,
})

export const UploadBoxBlock = defineBlock({
  name: 'uploadBox',
  component: UploadBox,
  slash: { title: { en: 'Upload box', pl: 'Pole przesyłania' }, description: { en: 'Dropzone block that turns into a file.', pl: 'Blok do upuszczenia pliku.' }, icon: icons.IconPaperclip, keywords: ['dropzone', 'upload', 'przeslij'] },
  menu: [{ id: 'toParagraph', label: { en: 'Replace with text', pl: 'Zamień na tekst' }, run: ({ editor, pos, node }) => editor.chain().focus().insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'paragraph' }).run() }],
})

export const demoBlocks = [Speaker, Person, UploadBoxBlock]
