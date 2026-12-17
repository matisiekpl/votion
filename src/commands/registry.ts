import type { Editor, Range } from '@tiptap/core'
import type { ChainedCommands } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import type { CommandItem, CommandItems } from '../types'
import type { Labels } from '../i18n'
import { localize, type VotionBlock } from '../blocks/defineBlock'
import {
  IconBulletList,
  IconCallout,
  IconCode,
  IconDivider,
  IconFile,
  IconHeading1,
  IconHeading2,
  IconHeading3,
  IconHeading4,
  IconHeading5,
  IconHeading6,
  IconImage,
  IconOrderedList,
  IconQuote,
  IconTaskList,
  IconText,
  IconToggle,
  IconVideo,
  IconYoutube,
} from '../components/icons'
import { getUi } from '../extensions/ui'
import { generateId } from '../extensions/ids'

type ChainBuilder = (chain: ChainedCommands, editor: Editor) => ChainedCommands

function run(editor: Editor, range: Range | undefined, build: ChainBuilder) {
  const chain = editor.chain().focus()
  build(range ? chain.deleteRange(range) : chain, editor).run()
}

const shortcuts: Record<string, string> = {
  heading1: '#',
  heading2: '##',
  heading3: '###',
  heading4: '####',
  heading5: '#####',
  heading6: '######',
  bulletList: '-',
  orderedList: '1.',
  taskList: '[]',
  quote: '"',
  code: '```',
  divider: '---',
}

function block(id: string, title: string, description: string, icon: CommandItem['icon'], keywords: string[], isActive: (editor: Editor) => boolean, build: ChainBuilder, group: string, turnInto = true): CommandItem {
  return {
    id,
    title,
    description,
    icon,
    keywords,
    group,
    shortcut: shortcuts[id],
    turnInto,
    isActive,
    command: ({ editor, range }) => {
      if (!range && isActive(editor)) {
        return
      }
      const $from = range ? editor.state.doc.resolve(range.from) : null
      if (!range || !$from || !turnInto || $from.parent.content.size <= range.to - range.from) {
        run(editor, range, build)
        return
      }
      run(editor, range, (chain, current) =>
        build(
          chain.command(({ tr }) => {
            const position = tr.mapping.map($from.after())
            tr.insert(position, current.schema.nodes.paragraph!.create()).setSelection(TextSelection.create(tr.doc, position + 1))
            return true
          }),
          current,
        ),
      )
    },
  }
}

const headingIcons = [IconHeading1, IconHeading2, IconHeading3, IconHeading4, IconHeading5, IconHeading6]

export function createDefaultCommands(labels: Labels): CommandItem[] {
  const basic = labels.groupBasic
  const media = labels.groupMedia
  const headings = ([1, 2, 3, 4, 5, 6] as const).map((level) =>
    block(
      `heading${level}`,
      labels[`blockHeading${level}`],
      labels[`blockHeading${level}Description`],
      headingIcons[level - 1],
      [`h${level}`, 'heading', 'title', '#'.repeat(level)],
      (editor) => editor.isActive('heading', { level }),
      (chain) => chain.clearNodes().setHeading({ level }),
      basic,
    ),
  )
  return [
    block('text', labels.blockText, labels.blockTextDescription, IconText, ['paragraph', 'p', 'plain'], (editor) => editor.isActive('paragraph') && !editor.isActive('bulletList') && !editor.isActive('orderedList') && !editor.isActive('taskList') && !editor.isActive('blockquote') && !editor.isActive('callout') && !editor.isActive('details'), (chain) => chain.clearNodes().setParagraph(), basic),
    ...headings,
    block('bulletList', labels.blockBulletList, labels.blockBulletListDescription, IconBulletList, ['unordered', 'ul', 'bullet', '-'], (editor) => editor.isActive('bulletList'), (chain) => chain.clearNodes().toggleBulletList(), basic),
    block('orderedList', labels.blockOrderedList, labels.blockOrderedListDescription, IconOrderedList, ['ordered', 'ol', 'number', '1.'], (editor) => editor.isActive('orderedList'), (chain) => chain.clearNodes().toggleOrderedList(), basic),
    block('taskList', labels.blockTaskList, labels.blockTaskListDescription, IconTaskList, ['todo', 'task', 'check', 'checkbox', '[]'], (editor) => editor.isActive('taskList'), (chain) => chain.clearNodes().toggleTaskList(), basic),
    block('toggle', labels.blockToggle, labels.blockToggleDescription, IconToggle, ['toggle', 'details', 'collapse', '>'], (editor) => editor.isActive('details'), (chain) => chain.clearNodes().setDetails(), basic),
    block('quote', labels.blockQuote, labels.blockQuoteDescription, IconQuote, ['blockquote', 'citation', '"'], (editor) => editor.isActive('blockquote'), (chain) => chain.clearNodes().setBlockquote(), basic),
    block('callout', labels.blockCallout, labels.blockCalloutDescription, IconCallout, ['callout', 'note', 'info', 'warning'], (editor) => editor.isActive('callout'), (chain) => chain.clearNodes().wrapIn('callout'), basic),
    block('code', labels.blockCode, labels.blockCodeDescription, IconCode, ['codeblock', 'snippet', '```'], (editor) => editor.isActive('codeBlock'), (chain) => chain.clearNodes().setCodeBlock(), basic),
    block('divider', labels.blockDivider, labels.blockDividerDescription, IconDivider, ['hr', 'separator', 'line', '---'], () => false, (chain) => chain.setHorizontalRule(), basic, false),
    ...([
      ['image', labels.blockImage, labels.blockImageDescription, IconImage, ['photo', 'picture', 'media', 'img']],
      ['video', labels.blockVideo, labels.blockVideoDescription, IconVideo, ['movie', 'clip', 'mp4', 'media']],
      ['file', labels.blockFile, labels.blockFileDescription, IconFile, ['attachment', 'upload', 'pdf', 'document']],
    ] as const).map(([kind, title, description, icon, keywords]): CommandItem => ({
      id: kind,
      title,
      description,
      icon,
      keywords: [...keywords],
      group: media,
      visible: (editor) => getUi(editor).uploadEnabled,
      command: ({ editor, range }) => {
        const id = generateId()
        getUi(editor).pendingUpload = id
        run(editor, range, (chain) => chain.insertContent({ type: 'mediaUpload', attrs: { id, kind } }))
      },
    })),
    {
      id: 'youtube',
      title: labels.blockYoutube,
      description: labels.blockYoutubeDescription,
      icon: IconYoutube,
      keywords: ['video', 'embed', 'yt'],
      group: media,
      command: ({ editor, range }) => {
        const id = generateId()
        getUi(editor).pendingUpload = id
        run(editor, range, (chain) => chain.insertContent({ type: 'mediaUpload', attrs: { id, kind: 'youtube' } }))
      },
    },
  ]
}

export function createBlockCommands(blocks: VotionBlock[], labels: Labels, locale = 'en'): CommandItem[] {
  return blocks
    .filter((item) => item.definition.slash)
    .map((item) => {
      const slash = item.definition.slash!
      return {
        id: item.name,
        title: localize(slash.title, locale) ?? item.name,
        description: localize(slash.description, locale),
        icon: slash.icon,
        keywords: slash.keywords,
        group: slash.group ?? labels.groupCustom,
        command: ({ editor, range }) => {
          const insert = (attributes: Record<string, unknown> = {}) => {
            const chain = editor.chain().focus()
            ;(range ? chain.deleteRange(range) : chain).insertContent({ type: item.name, attrs: attributes }).run()
          }
          if (slash.onInsert) {
            slash.onInsert({ editor, range: range ?? { from: editor.state.selection.from, to: editor.state.selection.from }, insert })
          } else {
            insert()
          }
        },
      }
    })
}

export function resolveCommands(defaults: CommandItem[], custom: CommandItems | undefined): CommandItem[] {
  if (!custom) {
    return defaults
  }
  return typeof custom === 'function' ? custom(defaults) : custom
}

export function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .trim()
}

function score(item: CommandItem, query: string): number | null {
  const title = normalize(item.title)
  const keywords = (item.keywords ?? []).map(normalize)
  const description = normalize(item.description ?? '')
  if (title.startsWith(query) || title.replace(/\s+/g, '').startsWith(query.replace(/\s+/g, ''))) {
    return 0
  }
  if (title.split(/\s+/).some((word) => word.startsWith(query))) {
    return 1
  }
  if (keywords.some((keyword) => keyword.startsWith(query))) {
    return 2
  }
  if (title.includes(query)) {
    return 3
  }
  if (keywords.some((keyword) => keyword.includes(query))) {
    return 4
  }
  if (query.length > 2 && description.includes(query)) {
    return 5
  }
  return null
}

export function filterCommands(items: CommandItem[], query: string, editor?: Editor): CommandItem[] {
  const available = items.filter((item) => !editor || !item.visible || item.visible(editor))
  const normalized = normalize(query)
  if (!normalized) {
    return available
  }
  return available
    .map((item, index) => ({ item, index, score: score(item, normalized) }))
    .filter((entry): entry is { item: CommandItem; index: number; score: number } => entry.score !== null)
    .sort((left, right) => left.score - right.score || left.index - right.index)
    .map((entry) => entry.item)
}

export interface CommandGroup {
  name: string
  items: CommandItem[]
}

export function groupCommands(items: CommandItem[]): CommandGroup[] {
  const groups: CommandGroup[] = []
  for (const item of items) {
    const name = item.group ?? ''
    let group = groups.find((existing) => existing.name === name)
    if (!group) {
      group = { name, items: [] }
      groups.push(group)
    }
    group.items.push(item)
  }
  return groups
}
