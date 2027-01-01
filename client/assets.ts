import { CARDS, type Face } from '../shared/cards'

const ART: Record<Face, string> = {
  bomb: 'eclipse',
  defuse: 'sever',
  vision: 'oracle',
  shuffle: 'vortex',
  skip: 'leap',
  attack: 'claw',
  hook: 'hook',
  veto: 'veto',
  candle: 'candle',
  moon: 'moon',
  bell: 'bell',
  raven: 'raven',
  mirror: 'mirror',
  back: 'back',
}
export const faceUrl = (id: Face, hand = false) =>
  '/' + (hand && id !== 'back' ? 'hand' : 'cards') + '/' + ART[id] + '.webp'
export const stillUrl = (scene: 'home' | 'table', wide: boolean) =>
  '/stills/' + scene + (wide ? '-wide.webp' : '.webp')

// Keep the decoded images for the life of this table. In particular, the
// hand, inspection view and 3D pile should never fetch a print mid-gesture.
const images = new Map<string, HTMLImageElement>()

// WebKit can revalidate the original HTTP URL on the first tap even if
// Image.decode() already succeeded. Use the exact decoded blob for CSS,
// WebGL and HTML until the document unloads.
async function decode(path: string, variable?: string) {
  const response = await fetch(path)
  if (!response.ok) return
  const image = new Image()
  image.src = URL.createObjectURL(await response.blob())
  try {
    await image.decode()
  } catch (error) {
    URL.revokeObjectURL(image.src)
    throw error
  }
  images.set(path, image)
  if (variable) document.documentElement.style.setProperty(variable, 'url("' + image.src + '")')
  return image
}

async function warmStill(scene: 'home' | 'table', wide: boolean) {
  const path = stillUrl(scene, wide)
  if (await decode(path).catch(() => undefined)) return
  const alternate = await decode(stillUrl(scene, !wide))
  if (alternate) images.set(path, alternate)
}

// Keep the original path as a fallback when preloading was interrupted.
export function imageSource(path: string) {
  return { srcSet: images.get(path)?.src, src: path }
}

// Warm both screens together only when we actually need the static scene.
export function prepareStills() {
  const wide = matchMedia('(orientation: landscape)').matches
  return Promise.allSettled([warmStill('home', wide), warmStill('table', wide)])
}

export async function prepareArtwork() {
  const urls = [
    '/mark.svg',
    '/title.svg',
    faceUrl('back'),
    ...CARDS.flatMap((id) => [faceUrl(id), faceUrl(id, true)]),
  ]
  // Let the browser use its normal fallback if one resource is unavailable.
  await Promise.allSettled([
    decode('/worn-paper.webp', '--worn-paper'),
    decode('/hand/glow.webp', '--hand-glow'),
    document.fonts.load('450 16px "Night Serif"'),
    document.fonts.load('18px "Night Codes"'),
    ...urls.map((path) => decode(path)),
  ])
  // The two prints share an aspect ratio. If one is missing, use the
  // decoded partner for both DOM and WebGL without retrying on every tap.
  for (const id of CARDS) {
    const full = faceUrl(id)
    const small = faceUrl(id, true)
    const face = images.get(full)
    const hand = images.get(small)
    if (face && !hand) images.set(small, face)
    if (hand && !face) images.set(full, hand)
  }
}

export function cardPrint(id: Face) {
  return images.get(faceUrl(id))
}
