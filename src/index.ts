import './styles/votion.css'
import VotionEditor from './components/Editor.vue'

export { VotionEditor }
export { default as VotionInline } from './components/Inline.vue'
export { default as EmojiPicker } from './components/EmojiPicker.vue'
export { default as DatePicker } from './components/DatePicker.vue'
export { loadEmojiGroups, type EmojiCategory, type EmojiEntry, type EmojiGroup } from './emoji/data'
export default VotionEditor

export { defineBlock, getBlockDefinition, localize } from './blocks/defineBlock'
export type {
  BlockAttribute,
  BlockAttributeType,
  BlockContent,
  BlockDefinition,
  BlockInsertContext,
  BlockKind,
  BlockMenuAction,
  BlockMenuContext,
  BlockPlacement,
  BlockSlashOptions,
  BlockSticky,
  LocalizedText,
  ResolvedBlockDefinition,
  VotionBlock,
} from './blocks/defineBlock'
export { useBlock, type BlockContext } from './blocks/BlockView'
export { Callout, DateMention, FileBlock, Unsupported, UnsupportedInline } from './blocks/builtin'

export { createExtensions, defaultCaretLabel, historyGroupDelay, type CreateExtensionsOptions } from './extensions/defaults'
export { createMention, type MentionItem, type MentionOptions, type MentionInsertContext } from './extensions/mention'
export { formatDate, parseDateQuery } from './extensions/dates'
export { getUploader, type UploadTask } from './extensions/upload'
export { getLastOrigin, transactionOrigin } from './extensions/origin'
export { findMovableBlock } from './extensions/blockMove'
export { allowLockedMeta } from './extensions/behavior'

export { createDefaultCommands, filterCommands, groupCommands } from './commands/registry'

export {
  commitNodeById,
  deleteNodeById,
  findNodeById,
  findNodes,
  focusNode,
  getNodeRect,
  insertAfter,
  insertAtEnd,
  insertBefore,
  replaceNodeById,
  updateNodeAttrsById,
  updateNodesAttrs,
  type EditOptions,
  type FoundNode,
} from './api/nodes'

export { connectLocalPeers, createLocalPeer, type LocalPeer } from './collaboration/localSync'
export { restoreContent, sanitizeContent } from './format/sanitize'
export { exportMarkdown } from './format/markdown'
export { colorTokens, isColorToken, type ColorToken } from './colors'
export { en, locales, pl, resolveLabels, type Labels, type Locale } from './i18n'
export * as icons from './components/icons'
export type * from './types'
