const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi
/** Belongs to the sentence around an address, not to the address */
const ENDING = /[.,;:!?*_~]+$/

export interface TextLink {
  /** Where the address is in the text */
  start: number
  end: number
  href: string
}

const count = (text: string, character: string) => text.split(character).length - 1

function isAddress(href: string): boolean {
  try {
    return new URL(href).hostname.includes('.')
  } catch {
    return false
  }
}

function withoutEnding(address: string): string {
  const cut = address.replace(ENDING, '')
  const last = cut[cut.length - 1]
  const opening = last === ')' ? '(' : last === ']' ? '[' : null
  // "(see https://example.com/a)", but not "https://example.com/a_(b)"
  if (opening && count(cut, last) > count(cut, opening)) return withoutEnding(cut.slice(0, -1))
  return cut
}

/** Every web address in a text. Only http and https, so that nothing in a note can run code when it is opened. */
export function findLinks(text: string): TextLink[] {
  return [...text.matchAll(ADDRESS)].flatMap((match) => {
    const address = withoutEnding(match[0])
    const href = /^www\./i.test(address) ? `https://${address}` : address
    return isAddress(href) ? [{ start: match.index, end: match.index + address.length, href }] : []
  })
}

/** 'example.com/trip' for 'https://www.example.com/trip/' */
export const getLinkName = (href: string) => href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
