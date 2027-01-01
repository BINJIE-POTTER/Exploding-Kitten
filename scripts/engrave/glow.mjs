// Pick out the cuts that catch the lamplight. Coordinates follow the 220-unit
// illustration plates in scripts/engrave, below the name of the card.
const highlights = {
  defuse: 'M50 42L101 105 84 91ZM143 29L120 97 113 97ZM105 113a6 6 0 1 1 12 0 6 6 0 1 1-12 0',
  vision: 'M108 70Q130 100 110 134Q91 104 108 70ZM109 78Q115 95 110 126L107 96Z',
  shuffle:
    'M97 19l3 11 8 3-9 2-2 10-3-11-8-2 9-2ZM181 97l3 11 9 2-10 3-2 10-2-11-10-2 10-2ZM110 168l3 10 9 3-10 2-2 10-3-10-9-2 10-3ZM36 103l3 10 9 2-10 3-2 10-3-10-9-3 10-2ZM81 142C21 105 102 37 133 89Q83 55 70 108Q66 124 81 142ZM100 109C105 80 148 105 128 128Q111 149 89 125Q121 147 125 118Q126 91 100 109Z',
  skip: 'M174 72L187 70 180 80ZM62 162Q90 181 121 165L112 157 153 156 129 186 129 175Q88 190 62 162ZM39 106L54 79 58 91 81 52 83 68 122 49 113 62 171 76 128 55Q78 39 50 93Z',
  attack: 'M42 128L51 105 105 57 72 94ZM58 157L79 116 158 53 114 99ZM90 187L134 128 174 98 131 143Z',
  hook: 'M42 114Q55 92 80 95Q67 121 42 114ZM53 107a7 7 0 1 0 14 0 7 7 0 1 0-14 0M126 121l2 7 7 2-7 2-2 7-2-7-7-2 7-2ZM131 57L158 123 159 143ZM160 148Q152 178 122 182L148 166Z',
  veto: 'M24 186L78 122 59 144 139 70 199 27 130 97 120 102 74 149Z',
  candle:
    'M115 40Q115 57 102 65Q94 76 109 83Q128 73 115 40ZM46 96Q69 81 83 106Q60 119 46 96ZM135 98Q143 71 171 84Q163 111 135 98Z',
  moon: 'M122 19Q36 67 91 145Q137 198 198 128Q135 218 76 149Q22 70 122 19ZM108 90Q123 81 130 94Q117 104 108 90ZM136 92Q142 77 158 86Q150 100 136 92Z',
  bell: 'M51 126Q66 61 91 61L80 74 73 118ZM64 151Q79 143 90 161Q74 166 64 151ZM109 164Q124 144 141 162Q129 177 109 164Z',
  raven:
    'M65 163Q85 147 97 169Q79 183 65 163ZM119 161Q123 140 147 151Q139 172 119 161ZM52 42a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  mirror:
    'M130 14L110 59 116 79 91 96 113 130 93 169 104 131 84 98 110 76 103 55ZM77 80Q97 74 99 92Q80 96 77 80ZM119 87Q127 69 143 81Q134 94 119 87Z',
}

// The original ink and its soft halo share a small transparent sheet.
// In play a change of light only has to composite a different opacity.
export async function glowSheet(page, faces) {
  const paths = faces.map((face) => {
    if (!highlights[face]) throw Error('Missing highlight for ' + face)
    return { face, path: highlights[face] }
  })
  const url = await page.evaluate((entries) => {
    const sheet = document.createElement('canvas')
    sheet.width = 4 * 220
    sheet.height = Math.ceil(entries.length / 4) * 352
    const plate = document.createElement('canvas')
    plate.width = 220
    plate.height = 352
    const ink = plate.getContext('2d')
    const out = sheet.getContext('2d')
    const edge = ink.createLinearGradient(0, 0, 0, 352)
    edge.addColorStop(0.16, 'transparent')
    edge.addColorStop(0.25, 'black')
    edge.addColorStop(0.8, 'black')
    edge.addColorStop(0.89, 'transparent')
    entries.forEach(({ face, path }, i) => {
      ink.clearRect(0, 0, 220, 352)
      const shape = new Path2D(path)
      ink.save()
      ink.translate(0, 78)
      ink.fillStyle = '#cefff3'
      ink.shadowColor = face === 'hook' ? '#70ffe3' : '#45d6bb'
      ink.shadowBlur = face === 'hook' ? 20 : 14
      ink.fill(shape, 'evenodd')
      ink.shadowColor = '#abfff0'
      ink.shadowBlur = 5
      ink.fill(shape, 'evenodd')
      ink.restore()
      ink.save()
      ink.globalCompositeOperation = 'destination-in'
      ink.fillStyle = edge
      ink.fillRect(0, 0, 220, 352)
      ink.restore()
      out.globalAlpha = face === 'hook' ? 1 : ['skip', 'shuffle'].includes(face) ? 0.75 : 0.9
      out.drawImage(plate, (i % 4) * 220, Math.floor(i / 4) * 352)
    })
    return sheet.toDataURL('image/webp', 0.92)
  }, paths)
  return Buffer.from(url.split(',')[1], 'base64')
}
