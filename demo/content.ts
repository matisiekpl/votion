import type { JSONContent } from '../src'

export const initialContent: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Weekly sync' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Type ' },
        { type: 'text', marks: [{ type: 'code' }], text: '/' },
        { type: 'text', text: ' for blocks, ' },
        { type: 'text', marks: [{ type: 'code' }], text: '@' },
        { type: 'text', text: ' for people. Select text for ' },
        { type: 'text', marks: [{ type: 'bold' }], text: 'formatting' },
        { type: 'text', text: ', ' },
        { type: 'text', marks: [{ type: 'textColor', attrs: { color: 'red' } }], text: 'colors' },
        { type: 'text', text: ' and ' },
        { type: 'text', marks: [{ type: 'highlight', attrs: { color: 'yellow' } }], text: 'highlights' },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'callout',
      attrs: { icon: '💡', color: 'blue' },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Drag blocks with the handle or press Alt+Shift+↑/↓.' }] }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Owner: ' },
        { type: 'person', attrs: { personId: 'ada', name: 'Ada Lovelace', status: 'suggested' } },
        { type: 'text', text: ' ' },
      ],
    },
    {
      type: 'taskList',
      content: [
        { type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Draft agenda' }] }] },
        { type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Book a room' }] }] },
      ],
    },
    {
      type: 'bulletList',
      content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Design' }] }] },
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Engineering' }] },
            { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Frontend' }] }] }] },
          ],
        },
      ],
    },
    {
      type: 'details',
      content: [
        { type: 'detailsSummary', content: [{ type: 'text', text: 'Decisions' }] },
        { type: 'detailsContent', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ship the beta on Friday.' }] }] },
      ],
    },
    { type: 'speakerLine', attrs: { role: 'guest' }, content: [{ type: 'text', text: 'Can we move the review to Tuesday?' }] },
    { type: 'paragraph' },
  ],
}
