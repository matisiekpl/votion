import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import type { Editor, JSONContent } from '@tiptap/core'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  computed,
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  provide,
  ref,
  shallowRef,
  watch,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from 'vue'
import type { ResolvedBlockDefinition } from './defineBlock'
import { getLastOrigin } from '../extensions/origin'
import { getUploader, type UploadTask } from '../extensions/upload'
import { getUi } from '../extensions/ui'
import type { UploadKind } from '../types'

export interface BlockContext {
  editor: Editor
  node: Ref<ProseMirrorNode>
  attrs: ComputedRef<Record<string, any>>
  selected: ComputedRef<boolean>
  editable: Ref<boolean>
  remote: Ref<boolean>
  getPos: () => number | undefined
  update: (attributes: Record<string, unknown>, options?: { history?: boolean }) => void
  remove: (options?: { history?: boolean }) => void
  replaceWith: (content: JSONContent | JSONContent[], options?: { history?: boolean }) => void
  upload: (file: File, kind: UploadKind) => UploadTask
  popover: {
    open: () => void
    close: () => void
    toggle: () => void
    isOpen: ComputedRef<boolean>
  }
}

const blockContextKey: InjectionKey<BlockContext> = Symbol('votion-block')

export function useBlock(): BlockContext {
  const context = inject(blockContextKey, null)
  if (!context) {
    throw new Error('votion: useBlock() must be called inside a component registered with defineBlock()')
  }
  return context
}

function nodeRange(context: { getPos: () => number | undefined; node: Ref<ProseMirrorNode> }) {
  const position = context.getPos()
  if (position === undefined) {
    return null
  }
  return { from: position, to: position + context.node.value.nodeSize }
}

export function createBlockView(definition: ResolvedBlockDefinition) {
  return defineComponent({
    name: `VotionBlock_${definition.name}`,
    props: nodeViewProps,
    setup(props) {
      const editor = props.editor
      const node = shallowRef(props.node)
      const editable = ref(editor.isEditable)
      const remote = ref(false)

      watch(
        () => props.node,
        (next) => {
          node.value = next
          remote.value = getLastOrigin(editor.state) === 'remote'
        },
      )

      const onUpdate = () => {
        editable.value = editor.isEditable
      }
      editor.on('update', onUpdate)
      onBeforeUnmount(() => {
        editor.off('update', onUpdate)
      })

      const getPos = () => {
        const position = props.getPos()
        return typeof position === 'number' ? position : undefined
      }
      const popoverRevision = ref(0)
      const popoverOpen = computed(() => {
        void popoverRevision.value
        const position = getUi(editor).popoverPosition?.()
        return position !== undefined && position === getPos()
      })
      const onPopoverChange = () => {
        popoverRevision.value++
      }
      editor.on('transaction', onPopoverChange)
      onBeforeUnmount(() => {
        editor.off('transaction', onPopoverChange)
      })

      const context: BlockContext = {
        editor,
        node,
        attrs: computed(() => node.value.attrs),
        selected: computed(() => props.selected),
        editable,
        remote,
        getPos,
        update: (attributes, options = {}) => {
          const position = getPos()
          if (position === undefined) {
            return
          }
          const transaction = editor.state.tr.setNodeMarkup(position, undefined, { ...node.value.attrs, ...attributes })
          if (options.history === false) {
            transaction.setMeta('addToHistory', false)
          }
          editor.view.dispatch(transaction)
        },
        remove: (options = {}) => {
          const range = nodeRange({ getPos, node })
          if (!range) {
            return
          }
          const transaction = editor.state.tr.delete(range.from, range.to).setMeta('votion:allowLocked', true)
          if (options.history === false) {
            transaction.setMeta('addToHistory', false)
          }
          editor.view.dispatch(transaction)
        },
        replaceWith: (content, options = {}) => {
          const range = nodeRange({ getPos, node })
          if (!range) {
            return
          }
          editor
            .chain()
            .command(({ tr }) => {
              tr.setMeta('votion:allowLocked', true)
              if (options.history === false) {
                tr.setMeta('addToHistory', false)
              }
              return true
            })
            .insertContentAt(range, content, { updateSelection: false })
            .run()
        },
        upload: (file, kind) => getUploader(editor).start(file, kind),
        popover: {
          open: () => {
            if (!popoverOpen.value) {
              getUi(editor).togglePopover?.({ getPos })
            }
          },
          close: () => {
            if (popoverOpen.value) {
              getUi(editor).togglePopover?.(null)
            }
          },
          toggle: () => getUi(editor).togglePopover?.(popoverOpen.value ? null : { getPos }),
          isOpen: computed(() => popoverOpen.value),
        },
      }

      provide(blockContextKey, context)

      return () =>
        h(
          NodeViewWrapper,
          {
            as: definition.kind === 'inline' ? 'span' : 'div',
            class: [
              'votion-block',
              `votion-block--${definition.name}`,
              definition.sticky ? `votion-sticky votion-sticky--${definition.sticky}` : null,
              props.selected ? 'votion-block--selected' : null,
            ],
            'data-block': definition.name,
            contenteditable: definition.content === 'none' ? 'false' : undefined,
          },
          () => h(definition.component!, { ...props }),
        )
    },
  })
}
