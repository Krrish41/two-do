import React from 'react'
import { CheckIcon } from '../icons'
import { DEFAULT_TAG_COLOR } from '../../lib/colors'

export interface TagMarkProps {
  color: string | null
  isSelected: boolean
}

/** The dot in front of a tag, or a tick. Both are equally wide: the tags stay under the finger. */
export const TagMark: React.FC<TagMarkProps> = ({ color, isSelected }) => (
  <span className="w-3 flex items-center justify-center flex-shrink-0">
    {isSelected ? (
      <CheckIcon size={12} className="stroke-[3]" />
    ) : (
      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color || DEFAULT_TAG_COLOR }} />
    )}
  </span>
)
