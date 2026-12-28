export type Key = readonly [number, number];
export const STORY_UNITS = 18;
export const SCROLL_FACTOR = 0.44;
export const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));

/** Fritsch–Carlson monotone cubic, with flat endpoint tangents.
 * Precomputed once per track, not rebuilt in the animation loop. */
export function track(keys: readonly Key[]) {
  if (keys.length < 2 || keys.some((k, i) => !Number.isFinite(k[0]) || !Number.isFinite(k[1]) || (i > 0 && k[0] <= keys[i - 1][0]))) {
    throw new Error("Tracks need at least two finite keys in increasing time order");
  }
  const n = keys.length;
  const d = keys.slice(1).map((key, i) => (key[1] - keys[i][1]) / (key[0] - keys[i][0]));
  const m = keys.map((_, i) => i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const length = Math.hypot(m[i] / d[i], m[i + 1] / d[i]);
    if (length > 3) { const scale = 3 / length; m[i] *= scale; m[i + 1] *= scale; }
  }
  return (time: number) => {
    if (time <= keys[0][0]) return keys[0][1];
    if (time >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (time > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0];
    const t = (time - keys[i][0]) / h;
    return (2 * t ** 3 - 3 * t ** 2 + 1) * keys[i][1] + (t ** 3 - 2 * t ** 2 + t) * h * m[i]
      + (-2 * t ** 3 + 3 * t ** 2) * keys[i + 1][1] + (t ** 3 - t ** 2) * h * m[i + 1];
  };
}

const SCROLL_KEYS = [0, 2.5, 3, 10.5, 11.1, 18];
const TIME_KEYS = [3.2, 5.7, 7, 14.5, 15.7, 22.6];
export function storyTime(scrollUnits: number) {
  const s = clamp(scrollUnits, 0, 18);
  let i = 0;
  while (i < SCROLL_KEYS.length - 2 && s > SCROLL_KEYS[i + 1]) i++;
  return TIME_KEYS[i] + (TIME_KEYS[i + 1] - TIME_KEYS[i]) * (s - SCROLL_KEYS[i]) / (SCROLL_KEYS[i + 1] - SCROLL_KEYS[i]);
}
export function storyScroll(time: number) {
  const tau = clamp(time, 3.2, 22.6);
  let i = 0;
  while (i < TIME_KEYS.length - 2 && tau > TIME_KEYS[i + 1]) i++;
  return SCROLL_KEYS[i] + (SCROLL_KEYS[i + 1] - SCROLL_KEYS[i]) * (tau - TIME_KEYS[i]) / (TIME_KEYS[i + 1] - TIME_KEYS[i]);
}
export function follow(current: number, target: number, dt: number, reduced: boolean) {
  return reduced ? target : target + (current - target) * Math.exp(-dt / 150);
}

const T = {
  intro: track([[0.2, 0], [0.4, .26], [.6, .43], [1, .72], [1.5, .9], [2.1, 1]]),
  density: track([[.3, .3], [2, 1]]),
  settle: track([[1.9, 0], [3, 1]]),
  dolly: track([[3.2, 0], [3.6, .5], [4, 2.4], [4.4, 3.2], [5.4, 3.5]]),
  heroOpacity: track([[3.2, 1], [7, 1], [8.4, .75], [9.2, .75], [11.6, 0]]),
  heroSpread: track([[3.2, 2.05], [7, 2.05], [8.4, .78]]),
  heroCurl: track([[3.2, 0], [4.6, .35], [7, .35], [8.4, .08]]),
  heroY: track([[3.2, 0], [4.6, .25]]),
  heroX: track([[9.2, 0], [11.6, .7]]),
  wall: track([[3.2, .47], [3.6, .48], [4.6, .53], [7, .55]]),
  wallGlow: track([[3.2, 0], [3.4, 1], [7.2, 1], [8.2, 0]]),
  line: track([[4.15, 0], [4.6, 1]]),
  brush: track([[4.6, 0], [4.7, .2], [4.85, .38], [5, .52], [5.2, .68], [5.5, .86], [5.9, 1]]),
  brushX: track([[4.6, .605], [7, .605], [9.2, 1.08]]),
  brushY: track([[4.6, .5], [7, .5], [9.2, .18]]),
  droop: track([[4.6, 2.2], [7, 2], [7.6, .9], [8.2, .2], [9.2, .1]]),
  brushSpread: track([[4.6, 1], [7, 1.1], [8.2, 1.8], [9.2, 2.2]]),
  brushWidth: track([[7, 2.8], [8.2, 1.9]]),
  brushFocus: track([[7, 8.8], [8, 6]]),
  brushOpacity: track([[4.6, 1], [10.2, 1], [12, 0]]),
  wall2Mix: track([[8.5, 0], [9.05, 1]]),
  wall2: track([[8.5, .38], [9.1, .49], [9.25, .52], [9.8, .58], [10.5, .62], [11.5, .7]]),
  wall2Glow: track([[8.55, 0], [9, 1], [10.4, 1], [11.2, 0]]),
  beam: track([[9, 0], [9.3, .2], [9.6, .45], [10, .8], [10.4, 1]]),
  beamX: track([[9, .52], [9.8, .58], [10.5, .62], [11.3, .66], [12.2, .5]]),
  ring: track([[9, .04], [10.4, .4], [12, .09], [13.4, .62], [14.2, 1], [15.7, 1.35], [16.4, .03]]),
  roll: track([[9, 0], [12, -.35], [12.4, -.52], [12.8, -.7], [13.1, -1.15], [13.4, -1.8], [13.7, -2.62], [14, -3.1], [14.5, -Math.PI]]),
  twist: track([[13.2, .6], [15.7, 2.75]]),
  hourglass: track([[13.2, 0], [14.5, 1]]),
  soft: track([[12.8, 6], [13.2, 15], [13.5, 15], [14.4, 6]]),
  tube: track([[16, 0], [16.6, 1]]),
  tubeScale: track([[16, .7], [16.4, .82], [16.8, .98], [17.2, 1.08], [17.6, 1.22], [18, 1.5], [18.4, 1.9]]),
  tubePush: track([[16, 0], [16.4, .6], [16.8, .9], [17.2, 1.4], [17.8, 3], [18.4, 4.4]]),
  tubeDrift: track([[16, 0], [18.4, .7]]),
  tubeTilt: track([[16, 0], [18.4, .9]]),
  beamOpacity: track([[9, 1], [18.2, 1], [18.6, 0]]),
  iris: track([[18.55, 0], [18.8, 1], [21.5, 1], [22.6, .5]]),
  irisInner: track([[18.6, .03], [18.8, .04], [19.2, .09], [19.6, .16], [20.2, .32]]),
  irisOuter: track([[18.6, .05], [18.8, .09], [19.2, .19], [19.6, .45], [20.2, .95]]),
  dashboard: track([[19.3, 0], [20.2, .45], [21.4, .85], [22.6, 1]]),
  heroExit: track([[3.6, 0], [3.95, 1]]),
  platformIn: track([[4.8, 0], [5.15, 1]]),
  platformOut: track([[7, 0], [7.9, 1]]),
  solutionIn: track([[14, 0], [14.4, 1]]),
  solutionOut: track([[15.75, 0], [16.45, 1]]),
  bokehIn: track([[.9, 0], [1.8, 1]]),
  bokehOut: track([[3.3, 1], [4.6, 0]]),
};
export function sampleStory(tau: number, seconds: number, reduced = false) {
  const v = {} as Record<keyof typeof T, number>;
  for (const k of Object.keys(T) as (keyof typeof T)[]) {
    v[k] = T[k](k === 'intro' || k === 'density' || k === 'settle' || k === 'bokehIn' ? (reduced ? 4 : seconds) : tau);
  }
  return v;
}
