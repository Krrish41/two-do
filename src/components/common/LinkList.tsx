import React, { useMemo } from 'react'
import { ExternalLink } from 'lucide-react'
import { findLinks, getLinkName } from '../../lib/links'

export interface LinkListProps {
  text: string
}

/** The web addresses of a text. In a text field itself they cannot be opened. */
export const LinkList: React.FC<LinkListProps> = ({ text }) => {
  const links = useMemo(() => [...new Set(findLinks(text).map((link) => link.href))], [text])
  if (links.length === 0) return null

  return (
    <div className="flex flex-wrap gap-1.5">
      {links.map((href) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={href}
          className="max-w-full h-8 inline-flex items-center gap-1.5 px-3 rounded-full border border-glass-border bg-surface text-xs font-semibold text-lavender-accent hover:bg-surface-elevated transition-colors"
        >
          <ExternalLink size={14} className="flex-shrink-0" />
          <span className="truncate">{getLinkName(href)}</span>
        </a>
      ))}
    </div>
  )
}
