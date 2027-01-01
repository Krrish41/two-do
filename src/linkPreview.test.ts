import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const ROOT = join(__dirname, '..')
const page = readFileSync(join(ROOT, 'index.html'), 'utf8')
const readTag = (name: string) => page.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1]

/** Width and height are in the part of a JPEG that starts with FF C0 to FF C2. */
function readSize(jpeg: Buffer) {
  for (let at = 2; at < jpeg.length; at += 2 + jpeg.readUInt16BE(at + 2)) {
    if (jpeg[at + 1] >= 0xc0 && jpeg[at + 1] <= 0xc2) return { width: jpeg.readUInt16BE(at + 7), height: jpeg.readUInt16BE(at + 5) }
  }
}

it('other sites find a picture for links to the app, in the size that the page names', () => {
  const [address, version] = (readTag('og:image') ?? '').split('?')
  expect(address).toBe(`${readTag('og:url')}preview.jpg`)
  expect(address).toMatch(/^https:/)
  expect(version).toMatch(/^v=\d+$/)

  const picture = readFileSync(join(ROOT, 'public/preview.jpg'))
  expect(picture.length).toBeLessThan(250 * 1024)
  expect(readSize(picture)).toEqual({ width: Number(readTag('og:image:width')), height: Number(readTag('og:image:height')) })
  expect(readTag('og:description')).toBe(readTag('description'))
})
