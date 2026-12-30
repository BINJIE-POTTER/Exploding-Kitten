// The blocks below use a common 220-unit square. Closed, tapering cuts
// remain legible at small sizes without an SVG filter on every stroke.
export const coal = '#11191c'
export const night = '#080e11'
export const bone = '#e8ddc0'
export const light = '#fff0c2'
export const rust = '#993d2d'
export const gold = '#c59c60'
export const fog = '#879d98'
export const sea = '#3b6463'

export const shape = (fill, d) => '<path fill="' + fill + '" fill-rule="evenodd" d="' + d + '"/>'
export const line = (color, width, d) =>
  '<path stroke="' + color + '" stroke-width="' + width + '" fill="none" d="' + d + '"/>'
export const disk = (color, x, y, r) =>
  '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + color + '"/>'
export const group = (transform, parts) => '<g transform="' + transform + '">' + parts.join('') + '</g>'
export const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('')
export const star = (x, y, size, color = gold) =>
  group('translate(' + x + ' ' + y + ') scale(' + size + ')', [
    shape(color, 'M0-12L2-2 8 0 1 2 0 13-2 2-8 0-1-2Z'),
  ])

// Radial score marks, meant to look like a gouge dragged off the plate.
export const rays = (color, x, y, start, count, step, r, length, width = 2) =>
  group('translate(' + x + ' ' + y + ')', [
    repeat(count, (i) => {
      const tip = r + length * (0.61 + ((i * 31) % 13) / 27)
      const k = r + (i % 3) * 1.94
      return group('rotate(' + (start + i * step) + ')', [
        shape(
          color,
          'M' +
            Math.round(k) +
            ' -1L' +
            Math.round(tip) +
            ' 0 ' +
            Math.round(k + 2) +
            ' ' +
            width +
            'Z',
        ),
      ])
    }),
  ])

export const eye = (x, y, k, angle, white = light, black = night) =>
  group('translate(' + x + ' ' + y + ') rotate(' + angle + ') scale(' + k + ')', [
    shape(white, 'M-21 0Q-10-13 0-11Q12-11 21-1Q14 10 1 11Q-12 11-21 0Z'),
    shape(black, 'M-1-11Q5 0 0 11Q-4 0-1-11Z'),
  ])

export function back() {
  return [
    ...[0, 180].map((a) =>
      group('rotate(' + a + ' 110 176)', [
        shape(
          '#98835d',
          'M13 21L28 12 96 14 33 16 15 26 13 144ZM205 24L190 15 135 14 194 12 207 21 206 112Z',
        ),
        shape(
          '#b49b67',
          'M107 17L113 17 112 44 116 50 110 63 104 50 109 43ZM87 46L100 72 91 62ZM133 46L125 66 120 72Z',
        ),
        shape(
          '#6f715f',
          'M110 67L171 152 159 143 111 80 51 152 68 126ZM44 117L74 95 61 111ZM176 117L154 104 146 95Z',
        ),
        rays('#a28c5d', 110, 176, 202, 13, 11.35, 51, 28, 1.4),
      ]),
    ),
    disk(night, 110, 176, 57),
    line(
      '#b19966',
      1.8,
      'M56 171Q61 131 102 123M116 122Q157 127 164 166M164 181Q159 221 118 229M104 230Q63 225 56 186',
    ),
    shape(
      '#74654b',
      'M24 176Q82 119 112 136Q150 126 197 176L181 173Q134 131 91 143ZM24 176L42 179Q79 213 134 210L107 217Q73 215 24 176ZM198 176L148 209 165 190Z',
    ),
    shape('#d8c493', 'M28 176Q72 139 115 143Q150 142 192 176Q146 212 108 209Q68 210 28 176Z'),
    disk(night, 110, 176, 32),
    shape('#e8c786', 'M110 148Q120 176 110 204Q101 175 110 148Z'),
    shape(
      night,
      'M37 174L72 156 56 169ZM39 179L67 192 59 183ZM182 174L151 157 169 170ZM178 179L156 193 163 185Z',
    ),
    star(69, 176, 0.47, night),
    star(151, 176, 0.47, night),
  ].join('')
}
