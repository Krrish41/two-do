import React from 'react'
import { CollapsingHeader } from './CollapsingHeader'
import { cn } from '../../lib/utils'

export interface PageLayoutProps {
  title: string
  subtitle: string
  /** Phones show the line below the title only where it says something that is not seen in the list. */
  hasSubtitleOnPhones?: boolean
  /** Phones reach this page through the menu, so the top bar leads back there. */
  isInMenu?: boolean
  /** Search field and buttons beside the title. All are 42 px high. */
  actions?: React.ReactNode
  children: React.ReactNode
}

/** The frame of every page. Title, buttons and content are in the same place everywhere. */
export const PageLayout: React.FC<PageLayoutProps> = ({
  title,
  subtitle,
  hasSubtitleOnPhones = false,
  isInMenu = false,
  actions,
  children,
}) => (
  <div className="flex flex-col max-w-5xl mx-auto pb-32 md:pb-16">
    <CollapsingHeader title={title} isInMenu={isInMenu} />

    <div className="flex flex-col gap-2.5 sm:gap-4 px-3.5 sm:px-0 pt-1 md:pt-0">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4 lg:h-[60px]">
        <div className={cn('min-w-0', !hasSubtitleOnPhones && 'hidden md:block')}>
          <h1 className="hidden md:block text-3xl font-extrabold text-ink tracking-tight truncate">{title}</h1>
          <p className="text-xs sm:text-sm text-ink-muted md:mt-0.5 md:truncate">{subtitle}</p>
        </div>
        {actions && <div className="flex items-center gap-2 w-full lg:w-auto flex-shrink-0">{actions}</div>}
      </div>

      {children}
    </div>
  </div>
)
