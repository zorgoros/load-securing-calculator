// The island: a small freight yard drawn with mostahub.com's scene kit (assets/js/scenes.js) and placed by its world engine
// (assets/js/insights-world.js). A container on the ground, a truck, a container on a flat wagon and a loaded open wagon
// behind a locomotive; the mode chosen in the tool stands in a glow. Decorative only.
import type { Mode } from './i18n.ts';

declare global {
  interface Window {
    Scenes?: any;
    InsightsWorld?: { mount: (cfg: any) => { wake: () => void } };
  }
}

const SPOT: Record<Mode, [number, number]> = { container: [-150, 120], truck: [120, 150], railContainer: [-80, -20], wagon: [60, -20] };

export function mountWorld(): { update: (mode: Mode) => void } | null {
  const S = window.Scenes;
  const W = window.InsightsWorld;
  if (!S || !W || !document.getElementById('stage')) return null; // the site's frame is missing: the tool works without it
  const { island, sorted, backdrop, solids: k, pal } = S.kit;
  let mode: Mode = 'container';

  const back =
    island({ r: 320, t: 48, top: '#8a8f86', top2: '#5d6560', soil: '#7a6a58', patches: '#a7ab9f', seed: 21 }) +
    k.rails([-300, -20], [300, -20]) +
    k.road([-260, 150], [260, 150]);

  const draw = () => {
    const items = [
      // a 20 ft box on the ground, doors open towards the viewer
      k.container({ x: SPOT.container[0], y: SPOT.container[1], c: '#c4552e' }),
      k.crate({ x: -205, y: 128, h: 10 }),
      k.truck({ x: SPOT.truck[0], y: SPOT.truck[1], c: '#3b79a8' }),
      k.item(SPOT.truck[1], k.box({ x: SPOT.truck[0] - 6, y: SPOT.truck[1], w: 16, d: 10, h: 8, z: 16, c: '#b08850' })),
      // a flat wagon with a container, then an open wagon and the locomotive
      k.item(-20, k.box({ x: SPOT.railContainer[0], y: -20, w: 50, d: 15, h: 3, z: 4, c: '#3a3f4a' })),
      k.container({ x: SPOT.railContainer[0], y: -20, z: 7, c: '#d9a93a' }),
      k.wagonAt({ x: SPOT.wagon[0], y: -20, rot: 0, c: '#b4512d', load: 1 }),
      k.locoAt({ x: 132, y: -20, rot: 0, c: '#2c5f8f' }),
      k.pine({ x: -260, y: -120, h: 36, c: '#3a5a4c' }), k.pine({ x: 250, y: -110, h: 32, c: '#3a5a4c' }), k.bush({ x: 230, y: 60 }),
      k.item(SPOT[mode][1] + 1, k.glow(SPOT[mode][0], SPOT[mode][1], 4, '#ffd27a', 9)),
    ];
    return sorted(items);
  };

  const view = W.mount({
    sky: backdrop(1600, 900, pal.STEEL_PAL, 4),
    back,
    fit: { wide: [640, 430], phone: [660, 470] },
    state: {},
    beats: { hero: { zoom: 1, at: [0, 40] }, calc: { zoom: 1.1, at: [-20, 40] }, summary: { zoom: 1.02, at: [0, 30] } },
    draw,
    rate: 2,
  });

  return {
    update(next) {
      mode = next;
      view.wake();
    },
  };
}
