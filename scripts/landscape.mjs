import { writeFileSync } from 'node:fs';
let seed = 387;
function random() {
  seed = Math.imul(seed, 16807) >>> 0;
  return seed / 4294967296;
}
const n = Math.round;
const color = [
  '#b2d1f7',
  '#80aff2',
  '#4889ed',
  '#205bd6',
  '#1243b7',
  '#0a2f96',
];
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 322" width="1200" height="322">
<defs>
<linearGradient x2="0" y2="1" id="sky"><stop stop-color="#b7d7ff"/><stop offset=".75" stop-color="#f5faff"/></linearGradient>
<linearGradient x2="0" y2="1" id="lake"><stop stop-color="#ebf5ff"/><stop offset="1" stop-color="#75afff"/></linearGradient>
<pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse"><path d="M0 48V0H48" stroke="#528bdd" opacity=".32" fill="none"/></pattern>
<pattern id="print" width="4" height="4" patternUnits="userSpaceOnUse"><circle r=".85" fill="#1451d1" opacity=".32" cx="2" cy="2"/></pattern>
<pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path stroke="white" stroke-width="1.6" d="M0 0V5"/></pattern>
</defs>
<path fill="url(#sky)" d="M0 0h1200v322H0z"/><path fill="url(#grid)" d="M0 0h1200v322H0z"/>
<circle cx="796" cy="112" r="72" fill="#fff"/><circle cx="796" cy="112" r="82" stroke="white" opacity=".75" fill="none"/>
<path fill="#fff" opacity=".78" d="M0 94H71l16-4h75l14 5h139l32 5H0zm831 20h105l17-6h87l4-2h156v11H840zM398 57h144l21-5h42l35 6H398z"/>`;
for (const [x, y, k] of [
  [608, 95, 1],
  [649, 77, 0.7],
  [585, 74, 0.45],
  [551, 106, 0.54],
  [674, 93, 0.41],
]) {
  svg += `<path transform="translate(${x} ${y}) scale(${k})" fill="#174cb3" d="M-13-6Q-4-5 0 0Q4-8 15-8Q4-5 1 4Q-4-3-13-6"/>`;
}
function ridge(points, rough, ink, snow = false, forest = 0) {
  const pts = [];
  function split(x, y, u, v, a) {
    if (u - x <= 3) {
      pts.push([x, n(y)]);
      return;
    }
    const middle = n((x + u) / 2),
      height = (y + v) / 2 + (random() - 0.5) * a;
    split(x, y, middle, height, a * 0.64);
    split(middle, height, u, v, a * 0.64);
  }
  points.slice(1).forEach(([u, v], i) => split(...points[i], u, v, rough));
  pts.push(points.at(-1));
  const path = 'M' + pts.join(' ') + 'V345H0Z';
  svg += `<path fill="${color[ink]}" d="${path}"/>`;
  if (snow) {
    let shadows = '',
      light = '';
    for (const [i, [x, y]] of pts.entries()) {
      const drop = pts[Math.min(pts.length - 1, i + 5)][1] - y;
      const deep = 16 + random() * 62;
      if (drop > 0)
        shadows +=
          'M' +
          x +
          ' ' +
          (y + 2) +
          'l' +
          n(deep * 0.64) +
          ' ' +
          n(deep) +
          ' -' +
          n(random() * 30) +
          ' -' +
          n(random() * 40) +
          'z';
      else
        light +=
          'M' +
          x +
          ' ' +
          y +
          'l-' +
          n(deep * 1.15) +
          ' ' +
          n(deep * 0.88) +
          ' 17 -24z';
    }
    svg += `<path d="${shadows}" opacity=".48" fill="${color[ink + 1]}"/><path fill="#eef7ff" opacity=".86" d="${light}"/><path fill="url(#hatch)" d="${path}" opacity=".4"/>`;
  }
  if (forest) {
    let trees = '';
    for (const [x, y] of pts) {
      const h = n(forest * (0.3 + random() ** 3)),
        w = n(h * 0.24);
      trees +=
        'M' + x + ' ' + (y - h) + 'l-' + w + ' ' + (h + 5) + 'h' + w * 2 + 'Z';
    }
    svg += `<path d="${trees}" fill="${color[ink]}"/>`;
  }
}
ridge(
  [
    [0, 86],
    [180, 169],
    [301, 129],
    [405, 164],
    [481, 120],
    [586, 179],
    [683, 158],
    [777, 189],
    [963, 120],
    [1200, 150],
  ],
  32,
  0
);
ridge(
  [
    [0, 80],
    [75, 109],
    [111, 95],
    [156, 117],
    [225, 65],
    [264, 86],
    [313, 41],
    [378, 115],
    [411, 101],
    [500, 174],
    [535, 157],
    [677, 218],
    [728, 183],
    [754, 198],
    [925, 84],
    [976, 112],
    [1036, 65],
    [1200, 144],
  ],
  35,
  1,
  true
);
ridge(
  [
    [0, 161],
    [111, 130],
    [187, 166],
    [252, 145],
    [356, 189],
    [410, 182],
    [535, 228],
    [684, 234],
    [801, 196],
    [876, 202],
    [1009, 133],
    [1107, 143],
    [1200, 89],
  ],
  27,
  2
);
ridge(
  [
    [0, 111],
    [140, 160],
    [170, 155],
    [350, 215],
    [525, 246],
    [772, 246],
    [892, 207],
    [919, 211],
    [1181, 125],
    [1200, 130],
  ],
  20,
  3,
  false,
  7
);
svg += '<path fill="url(#lake)" d="M0 240H1200V322H0z"/>';
let water = '';
for (let i = 0; i < 200; i++)
  water +=
    'M' +
    n(random() * 1200) +
    ' ' +
    n(240 + random() * 82) +
    'h' +
    n(5 + random() * 64);
svg += '<path stroke="#fff" stroke-width="1.7" d="' + water + '"/>';
ridge(
  [
    [0, 163],
    [61, 177],
    [121, 216],
    [259, 247],
    [412, 259],
    [515, 267],
    [565, 272],
    [576, 337],
    [746, 337],
    [755, 284],
    [924, 247],
    [1127, 218],
    [1200, 202],
  ],
  15,
  4,
  false,
  10
);
ridge(
  [
    [0, 233],
    [122, 255],
    [180, 270],
    [311, 303],
    [469, 326],
    [830, 340],
    [1009, 296],
    [1094, 261],
    [1200, 212],
  ],
  12,
  5,
  false,
  30
);
svg += '<path fill="url(#print)" d="M0 0h1200v322H0z"/></svg>';
writeFileSync('public/landscape.svg', svg);
