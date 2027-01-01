import { element } from './graph.ts';
import { pelagosGeometry } from './profile.ts';
import type { ResolvedPlanet } from './resolve.ts';

/** Where the gradient of the depth has its stops, as a share of the radius. */
export const depthOffsets = [
  '0',
  '.15',
  '.3',
  '.4',
  '.5',
  '.6',
  '.7',
  '.75',
  '.8',
  '.85',
  '.9',
  '.93',
  '.95',
  '.97',
  '.98',
  '.99',
  '.995',
  '.998',
  '.9995',
  '1',
];

export function buildNormals(geometry: ResolvedPlanet['geometry'] = pelagosGeometry) {
  const circle = {
    cx: String(geometry.center),
    cy: String(geometry.center),
    r: String(geometry.radius),
  };
  const square = { width: String(geometry.size), height: String(geometry.size) };
  return {
    definitions: [
      element('clipPath', { id: 'disc' }, [element('circle', circle)]),
      element(
        'linearGradient',
        {
          id: 'nx',
          gradientUnits: 'userSpaceOnUse',
          x1: String(geometry.near),
          x2: String(geometry.far),
        },
        [
          element('stop', { 'stop-color': '#f00' }),
          element('stop', { offset: '1', 'stop-color': '#000' }),
        ],
      ),
      element(
        'linearGradient',
        {
          id: 'ny',
          gradientUnits: 'userSpaceOnUse',
          x2: '0',
          y1: String(geometry.near),
          y2: String(geometry.far),
        },
        [
          element('stop', { 'stop-color': '#0f0' }),
          element('stop', { offset: '1', 'stop-color': '#000' }),
        ],
      ),
      element(
        'radialGradient',
        { id: 'nz', gradientUnits: 'userSpaceOnUse', ...circle },
        depthOffsets.map((offset) => {
          const r = Number(offset);
          const blue = Math.round(255 * Math.sqrt(1 - r * r));
          return element('stop', {
            offset,
            'stop-color': `#0000${blue.toString(16).padStart(2, '0')}`,
          });
        }),
      ),
    ],
    content: element('g', { 'clip-path': 'url(#disc)' }, [
      element('g', { filter: 'url(#planet)', style: 'isolation:isolate' }, [
        element('rect', { ...square, fill: 'url(#nx)' }),
        element('rect', { ...square, fill: 'url(#ny)', style: 'mix-blend-mode:screen' }),
        element('rect', { ...square, fill: 'url(#nz)', style: 'mix-blend-mode:screen' }),
      ]),
    ]),
  };
}
