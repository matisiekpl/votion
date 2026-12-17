import { Extension, textInputRule } from '@tiptap/core'

const replacements: [RegExp, string][] = [
  [/->$/, '→'],
  [/<-$/, '←'],
  [/--$/, '—'],
  [/=>$/, '⇒'],
  [/!=$/, '≠'],
  [/>=$/, '≥'],
  [/<=$/, '≤'],
  [/←>$/, '↔'],
]

export const AutoReplace = Extension.create({
  name: 'votionAutoReplace',

  addInputRules() {
    return replacements.map(([find, replace]) => textInputRule({ find, replace }))
  },
})
