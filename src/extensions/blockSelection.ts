import { Extension, type Editor } from '@tiptap/core'
import { AllSelection, NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state'
import { findMovableBlock, isFixed, isTitle, listTypes, type MovableBlock } from './blockMove'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'

const blockSelectionKey = new PluginKey<boolean>('votionBlockSelection')

export const selectBlockMeta = 'votion:selectBlock'

const containers = new Set(['bulletList', 'orderedList', 'taskList', 'detailsContent'])

export function spansBlocks(state: EditorState): boolean {
  const { selection } = state
  if (selection.empty) {
    return false
  }
  if (selection instanceof AllSelection) {
    return true
  }
  if (selection instanceof NodeSelection && !selection.node.isBlock) {
    return false
  }
  return blockSelectionKey.getState(state) === true
}

export const BlockSelection = Extension.create({
  name: 'votionBlockSelection',
  priority: 1001,

  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state } = editor
        if (!spansBlocks(state)) {
          return false
        }
        let end = -1
        state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
          if (node.isTextblock) {
            end = position + node.nodeSize - 1
          }
          return !node.isTextblock
        })
        return end >= 0 && editor.commands.setTextSelection(end)
      },
      Backspace: ({ editor }) => deleteSelectedBlocks(editor),
      Delete: ({ editor }) => deleteSelectedBlocks(editor),
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: blockSelectionKey,
        state: {
          init: () => false,
          apply: (transaction, selected, oldState, newState) =>
            transaction.getMeta(selectBlockMeta) ? true : transaction.selectionSet && !newState.selection.eq(oldState.selection) ? false : selected,
        },
        view(view) {
          const onMouseDown = (event: MouseEvent) => {
            const target = event.target as HTMLElement
            if (event.button !== 0 || !view.editable || target.closest('button, a, input, textarea, select, [data-resize-handle]')) {
              return
            }
            const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.inside ?? -1
            const node = position >= 0 ? view.state.doc.nodeAt(position) : null
            if (node?.isAtom && node.isBlock && node.type.spec.selectable !== false && view.nodeDOM(position)?.contains(target)) {
              view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)).setMeta(selectBlockMeta, true))
            }
          }
          view.dom.addEventListener('mousedown', onMouseDown, true)
          return {
            destroy() {
              view.dom.removeEventListener('mousedown', onMouseDown, true)
            },
          }
        },
        props: {
          handleTextInput: (view) => spansBlocks(view.state),
          attributes: (state): Record<string, string> => (spansBlocks(state) ? { class: 'votion-content--blocks-selected' } : {}),
          decorations: (state) => {
            if (!spansBlocks(state)) {
              return DecorationSet.empty
            }
            return DecorationSet.create(
              state.doc,
              selectedBlocks(state).map((block) => Decoration.node(block.position, block.position + block.node.nodeSize, { class: 'votion-block-selected' })),
            )
          },
        },
      }),
    ]
  },
})

function blockAtPosition(state: EditorState, position: number): MovableBlock {
  const $position = state.doc.resolve(position)
  return { node: $position.nodeAfter!, position, parent: $position.parent, index: $position.index(), parentStart: $position.start() }
}

function neighbourBlock(editor: Editor, block: MovableBlock, direction: 1 | -1): MovableBlock | null {
  const { state } = editor
  let current = block
  for (;;) {
    const index = current.index + direction
    if (index >= 0 && index < current.parent.childCount) {
      const sibling = current.parent.child(index)
      const position = direction > 0 ? current.position + current.node.nodeSize : current.position - sibling.nodeSize
      const target = listTypes.has(sibling.type.name) ? blockAtPosition(state, direction > 0 ? position + 1 : position + sibling.nodeSize - 1 - sibling.lastChild!.nodeSize) : blockAtPosition(state, position)
      return isTitle(editor, target, target.index) || target.node.type.spec.selectable === false ? null : target
    }
    if (current.parent.type.name === 'doc') {
      return null
    }
    const $current = state.doc.resolve(current.position)
    const outer = blockAtPosition(state, $current.before(current.parent.type.name === 'detailsContent' ? $current.depth - 1 : $current.depth))
    if (direction < 0 && !listTypes.has(outer.node.type.name)) {
      return outer
    }
    current = outer
  }
}

function blockAtSelectionEnd(state: EditorState, position: number, bias: 1 | -1): MovableBlock | null {
  return findMovableBlock(Selection.near(state.doc.resolve(position), bias))
}

function selectBlocks(editor: Editor, anchor: MovableBlock, head: MovableBlock): boolean {
  const { state } = editor
  const selection =
    anchor.position === head.position
      ? NodeSelection.create(state.doc, anchor.position)
      : head.position > anchor.position
        ? TextSelection.between(state.doc.resolve(anchor.position), state.doc.resolve(head.position + head.node.nodeSize))
        : TextSelection.between(state.doc.resolve(anchor.position + anchor.node.nodeSize), state.doc.resolve(head.position))
  editor.view.dispatch(state.tr.setSelection(selection).setMeta(selectBlockMeta, true).scrollIntoView())
  return true
}

function moveBlockSelection(editor: Editor, direction: 1 | -1, extend: boolean): boolean {
  const { state } = editor
  const { selection } = state
  if (!spansBlocks(state)) {
    return false
  }
  const anchor = selection instanceof NodeSelection ? findMovableBlock(selection) : blockAtSelectionEnd(state, selection.anchor, selection.anchor < selection.head ? 1 : -1)
  const head = selection instanceof NodeSelection ? anchor : extend ? blockAtSelectionEnd(state, selection.head, selection.anchor < selection.head ? -1 : 1) : blockAtSelectionEnd(state, direction < 0 ? selection.from : selection.to, -direction as 1 | -1)
  const target = head ? neighbourBlock(editor, head, direction) : null
  if (!anchor || !target) {
    return true
  }
  return selectBlocks(editor, extend ? anchor : target, target)
}

function collapseBlockSelection(editor: Editor): boolean {
  const { state } = editor
  const { selection } = state
  if (!spansBlocks(state)) {
    return false
  }
  const head = selection instanceof NodeSelection ? null : blockAtSelectionEnd(state, selection.head, selection.anchor < selection.head ? -1 : 1)
  return head ? selectBlocks(editor, head, head) : true
}

export function selectedBlocks(state: EditorState): { node: ProseMirrorNode; position: number }[] {
  const blocks: { node: ProseMirrorNode; position: number }[] = []
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, position) => {
    if (!node.isBlock || containers.has(node.type.name) || (node.firstChild?.isBlock && state.selection.from >= position + 1 + node.firstChild.nodeSize)) {
      return true
    }
    if (node.type.spec.selectable !== false) {
      blocks.push({ node, position })
    }
    return false
  })
  return blocks
}

function deleteSelectedBlocks(editor: Editor): boolean {
  const { state } = editor
  const { selection } = state
  if (!(selection instanceof TextSelection) || !spansBlocks(state)) {
    return false
  }
  const blocks = selectedBlocks(state).filter((block) => !isFixed(editor, block.node))
  if (blocks.length === 0) {
    return false
  }
  const transaction = state.tr
  for (const block of blocks.reverse()) {
    transaction.deleteRange(block.position, block.position + block.node.nodeSize)
  }
  editor.view.dispatch(transaction.setSelection(Selection.near(transaction.doc.resolve(transaction.mapping.map(blocks[blocks.length - 1]!.position)))).scrollIntoView())
  return true
}

function skipDivider(editor: Editor, direction: 1 | -1): boolean {
  const { state, view } = editor
  const { $head, empty } = state.selection
  if (!empty || $head.depth === 0 || !view.endOfTextblock(direction > 0 ? 'down' : 'up')) {
    return false
  }
  const edge = state.doc.resolve(direction > 0 ? $head.after() : $head.before())
  const divider = direction > 0 ? edge.nodeAfter : edge.nodeBefore
  if (divider?.type.name !== 'horizontalRule') {
    return false
  }
  const target = Selection.findFrom(state.doc.resolve(edge.pos + direction * divider.nodeSize), direction, true)
  if (!target) {
    return false
  }
  view.dispatch(state.tr.setSelection(target).scrollIntoView())
  return true
}

export const BlockKeyboard = Extension.create({
  name: 'votionBlockKeyboard',
  priority: 50,

  addKeyboardShortcuts() {
    return {
      Escape: ({ editor }) => {
        const { state } = editor
        if (spansBlocks(state)) {
          editor.view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(state.selection.from))))
          return editor.commands.blur()
        }
        const block = findMovableBlock(state.selection)
        if (!block || (block.parent.type.name === 'doc' && isTitle(editor, block, block.index))) {
          return false
        }
        return selectBlocks(editor, block, block)
      },
      ArrowUp: ({ editor }) => moveBlockSelection(editor, -1, false) || skipDivider(editor, -1),
      ArrowDown: ({ editor }) => moveBlockSelection(editor, 1, false) || skipDivider(editor, 1),
      'Shift-ArrowUp': ({ editor }) => moveBlockSelection(editor, -1, true),
      'Shift-ArrowDown': ({ editor }) => moveBlockSelection(editor, 1, true),
      ...Object.fromEntries(['ArrowLeft', 'ArrowRight', 'Shift-ArrowLeft', 'Shift-ArrowRight'].map((key) => [key, ({ editor }: { editor: Editor }) => collapseBlockSelection(editor)])),
      Tab: ({ editor }) => editor.state.selection instanceof NodeSelection && spansBlocks(editor.state),
    }
  },
})
