import React from 'react'
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react'
import {
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  Heading1,
  Heading2,
  List,
  CheckSquare,
  Quote,
  Code,
  Undo,
  Redo,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../../lib/utils'

interface FormatTool {
  title: string
  icon: LucideIcon
  toggle: (chain: ChainedCommands) => ChainedCommands
  isActive: (editor: Editor) => boolean
}

const FORMAT_GROUPS: FormatTool[][] = [
  [
    { title: 'Bold', icon: Bold, toggle: (c) => c.toggleBold(), isActive: (e) => e.isActive('bold') },
    { title: 'Italic', icon: Italic, toggle: (c) => c.toggleItalic(), isActive: (e) => e.isActive('italic') },
    { title: 'Strikethrough', icon: Strikethrough, toggle: (c) => c.toggleStrike(), isActive: (e) => e.isActive('strike') },
    { title: 'Highlight', icon: Highlighter, toggle: (c) => c.toggleHighlight(), isActive: (e) => e.isActive('highlight') },
  ],
  [
    {
      title: 'Heading 1',
      icon: Heading1,
      toggle: (c) => c.toggleHeading({ level: 1 }),
      isActive: (e) => e.isActive('heading', { level: 1 }),
    },
    {
      title: 'Heading 2',
      icon: Heading2,
      toggle: (c) => c.toggleHeading({ level: 2 }),
      isActive: (e) => e.isActive('heading', { level: 2 }),
    },
  ],
  [
    { title: 'Bullet List', icon: List, toggle: (c) => c.toggleBulletList(), isActive: (e) => e.isActive('bulletList') },
    { title: 'Checklist', icon: CheckSquare, toggle: (c) => c.toggleTaskList(), isActive: (e) => e.isActive('taskList') },
  ],
  [
    { title: 'Quote', icon: Quote, toggle: (c) => c.toggleBlockquote(), isActive: (e) => e.isActive('blockquote') },
    { title: 'Code', icon: Code, toggle: (c) => c.toggleCodeBlock(), isActive: (e) => e.isActive('codeBlock') },
  ],
]

const BUTTON_CLASS =
  'flex-1 sm:flex-none min-w-[22px] sm:w-9 h-9 sm:h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer'

const Divider: React.FC = () => <div className="h-5 w-[1px] bg-glass-border-subtle mx-0.5 sm:mx-1.5 flex-shrink-0" />

export interface EditorToolbarProps {
  editor: Editor | null
}

/** Listens to the editor by itself, so typing renders this bar at most, never the whole note window. */
export const EditorToolbar: React.FC<EditorToolbarProps> = ({ editor }) => {
  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ({
      active: FORMAT_GROUPS.flat()
        .filter((tool) => ed?.isActive && tool.isActive(ed))
        .map((tool) => tool.title),
      canUndo: ed?.can().undo() ?? false,
      canRedo: ed?.can().redo() ?? false,
    }),
  })

  const historyTools = [
    { title: 'Undo', icon: Undo, isEnabled: state?.canUndo, run: () => editor?.chain().focus().undo().run() },
    { title: 'Redo', icon: Redo, isEnabled: state?.canRedo, run: () => editor?.chain().focus().redo().run() },
  ]

  return (
    <div
      role="toolbar"
      aria-label="Text formatting"
      // A tap on a button must not take the focus from the text, or the keyboard of a phone goes away and comes back
      onMouseDown={(e) => e.preventDefault()}
      className="flex items-center w-full sm:w-auto p-0.5 rounded-xl bg-surface border border-glass-border sm:gap-0.5 overflow-x-auto scrollbar-none"
    >
      {FORMAT_GROUPS.map((group) => (
        <React.Fragment key={group[0].title}>
          {group.map(({ title, icon: Icon, toggle }) => {
            const isActive = state?.active.includes(title) ?? false
            return (
              <button
                key={title}
                type="button"
                title={title}
                aria-label={title}
                aria-pressed={isActive}
                onClick={() => editor && toggle(editor.chain().focus()).run()}
                className={cn(
                  BUTTON_CLASS,
                  isActive
                    ? 'bg-accent text-on-accent'
                    : 'text-ink-muted hover:text-ink hover:bg-surface-elevated'
                )}
              >
                <Icon size={20} />
              </button>
            )
          })}
          <Divider />
        </React.Fragment>
      ))}

      {historyTools.map(({ title, icon: Icon, isEnabled, run }) => (
        <button
          key={title}
          type="button"
          title={title}
          aria-label={title}
          disabled={!isEnabled}
          onClick={run}
          className={cn(
            BUTTON_CLASS,
            'text-ink-muted hover:text-ink hover:bg-surface-elevated disabled:opacity-30 disabled:pointer-events-none'
          )}
        >
          <Icon size={20} />
        </button>
      ))}
    </div>
  )
}
