import * as PIXI from '../../vendor/pixi/pixi.min.mjs';
import { COLORS, ISLAND } from '../config.js';

// ---------- helpers ----------

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function surfaceY(x) {
  const pts = ISLAND.surface;
  if (x <= pts[0][0]) return pts[0][1];
  if (x >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    if (x <= x2) {
      const t = (x - x1) / (x2 - x1);
      const smooth = t * t * (3 - 2 * t);
      return y1 + (y2 - y1) * smooth;
    }
  }
  return pts[pts.length - 1][1];
}

// Gentle uneven turf thickness, seeded once: no repeating wave pattern.
const TURF_CLUMPS = (() => {
  const rng = mulberry32(48151);
  const list = [];
  let x = ISLAND.left + 40;
  while (x < ISLAND.right - 30) {
    list.push({ x, w: 24 + rng() * 46, a: 2 + rng() * 8 });
    x += 70 + rng() * 110;
  }
  return list;
})();

function bandThickness(x) {
  let extra = 0;
  for (const c of TURF_CLUMPS) {
    const d = (x - c.x) / c.w;
    if (Math.abs(d) < 3) extra += c.a * Math.exp(-d * d);
  }
  return 24 + extra;
}

function turfBandY(x) {
  return surfaceY(x) + bandThickness(x);
}

// Grass band stops short of the very tips so both ends stay inside the soil
// silhouette and can close with a rounded cap.
const GRASS_LEFT = ISLAND.left + 8;
const GRASS_RIGHT = ISLAND.right - 8;

function bezierPoints(p0, c1, c2, p1, steps) {
  const out = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    out.push([
      mt * mt * mt * p0[0] + 3 * mt * mt * t * c1[0] + 3 * mt * t * t * c2[0] + t * t * t * p1[0],
      mt * mt * mt * p0[1] + 3 * mt * mt * t * c1[1] + 3 * mt * t * t * c2[1] + t * t * t * p1[1],
    ]);
  }
  return out;
}

function catmullRom(points, subdiv = 8) {
  const out = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < subdiv; s += 1) {
      const t = s / subdiv;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

// Hand-placed soil silhouette, smoothed. No noise, no texture: just shape.
const DIRT_BOTTOM = catmullRom(
  [
    [118, 646],
    [168, 702],
    [232, 742],
    [312, 764],
    [398, 776],
    [492, 783],
    [590, 789],
    [688, 790],
    [778, 784],
    [858, 772],
    [930, 757],
    [1006, 741],
    [1082, 722],
    [1150, 701],
    [1212, 679],
    [1264, 660],
    [1322, 646],
  ],
  10,
);

function rightCapPoints(topY, bottomY, bulge, steps = 10) {
  const { right } = ISLAND;
  return bezierPoints(
    [right, topY],
    [right + bulge, topY + 14],
    [right + bulge * 0.72, bottomY - 22],
    [right, bottomY],
    steps,
  );
}

function surfacePoints(step = 6) {
  const pts = [];
  for (let x = ISLAND.left; x < ISLAND.right; x += step) pts.push([x, surfaceY(x)]);
  pts.push([ISLAND.right, surfaceY(ISLAND.right)]);
  return pts;
}

function bandPoints(fromX, toX, step = 6) {
  const pts = [];
  if (toX >= fromX) {
    for (let x = fromX; x <= toX; x += step) pts.push([x, turfBandY(x)]);
  } else {
    for (let x = fromX; x >= toX; x -= step) pts.push([x, turfBandY(x)]);
  }
  return pts;
}

function traceLine(g, points) {
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) g.lineTo(points[i][0], points[i][1]);
}

function turfOutline() {
  const xL = GRASS_LEFT;
  const xR = GRASS_RIGHT;
  const topL = surfaceY(xL);
  const topR = surfaceY(xR);
  const bandL = turfBandY(xL);
  const bandR = turfBandY(xR);
  const hL = bandL - topL;
  const hR = bandR - topR;

  const top = [];
  for (let x = xL; x <= xR; x += 6) top.push([x, surfaceY(x)]);
  if (top[top.length - 1][0] < xR) top.push([xR, topR]);

  const rightCap = bezierPoints(
    [xR, topR],
    [xR + 7, topR + hR * 0.3],
    [xR + 7, bandR - hR * 0.3],
    [xR, bandR],
    8,
  );

  const bottom = [];
  for (let x = xR; x >= xL; x -= 6) bottom.push([x, turfBandY(x)]);

  const leftCap = bezierPoints(
    [xL, bandL],
    [xL - 7, bandL - hL * 0.3],
    [xL - 7, topL + hL * 0.3],
    [xL, topL],
    8,
  );

  return [...top, ...rightCap.slice(1), ...bottom, ...leftCap.slice(1)];
}

function dirtOutline() {
  const { left, right } = ISLAND;
  const top = [];
  for (let x = left; x <= right; x += 8) top.push([x, surfaceY(x)]);
  const bottomY = DIRT_BOTTOM[DIRT_BOTTOM.length - 1][1];
  const cap = rightCapPoints(surfaceY(right), bottomY, 24, 18);
  const leftCap = bezierPoints(
    [left, bottomY],
    [left - 14, 632],
    [left - 14, 600],
    [left, surfaceY(left)],
    10,
  );
  return [...top, ...cap.slice(1), ...[...DIRT_BOTTOM].reverse(), ...leftCap.slice(1)];
}

// ---------- soft shading ----------

function bottomYAt(x) {
  const pts = DIRT_BOTTOM;
  if (x <= pts[0][0]) return pts[0][1];
  const last = pts[pts.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 0; i < pts.length - 1; i += 1) {
    if (x <= pts[i + 1][0]) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const t = (x - x1) / (x2 - x1);
      return y1 + (y2 - y1) * t;
    }
  }
  return last[1];
}

// A soft band between two curves, filled as one clean vector shape.
function softBand(topFn, bottomFn, color, alpha, fromX = ISLAND.left, toX = ISLAND.right) {
  const g = new PIXI.Graphics();
  g.moveTo(fromX, topFn(fromX));
  for (let x = fromX + 6; x <= toX; x += 6) g.lineTo(x, topFn(x));
  g.lineTo(toX, topFn(toX));
  for (let x = toX - 6; x >= fromX; x -= 6) g.lineTo(x, bottomFn(x));
  g.lineTo(fromX, bottomFn(fromX));
  g.closePath();
  g.fill({ color, alpha });
  return g;
}

// ---------- public factory ----------

export function createIsland() {
  const container = new PIXI.Container();

  const dirtPoints = dirtOutline();
  const dirtFill = new PIXI.Graphics();
  traceLine(dirtFill, dirtPoints);
  dirtFill.closePath();
  dirtFill.fill({ color: COLORS.dirt });
  container.addChild(dirtFill);

  // A few discreet tones: light rim under the grass, soft shade along the
  // underside, one deeper edge tone. No long gradient.
  container.addChild(softBand((x) => turfBandY(x) + 2, (x) => turfBandY(x) + 11, 0xc99466, 0.05, GRASS_LEFT, GRASS_RIGHT));
  container.addChild(softBand((x) => bottomYAt(x) - 38, (x) => bottomYAt(x) - 14, 0x6b3f22, 0.1));
  container.addChild(softBand((x) => bottomYAt(x) - 14, (x) => bottomYAt(x), 0x53301a, 0.07));

  const dirtLine = new PIXI.Graphics();
  traceLine(dirtLine, dirtPoints);
  dirtLine.closePath();
  dirtLine.stroke({ width: 2, color: 0x33220f, alpha: 0.9 });
  container.addChild(dirtLine);

  const turfPoints = turfOutline();
  const turfFill = new PIXI.Graphics();
  traceLine(turfFill, turfPoints);
  turfFill.closePath();
  turfFill.fill({ color: COLORS.turf });
  container.addChild(turfFill);

  container.addChild(softBand((x) => surfaceY(x) + 2, (x) => surfaceY(x) + 8, 0xa8e070, 0.07, GRASS_LEFT, GRASS_RIGHT));
  container.addChild(
    softBand((x) => turfBandY(x) - 10, (x) => turfBandY(x) - 2, 0x3f6f26, 0.09, GRASS_LEFT, GRASS_RIGHT),
  );

  const turfLine = new PIXI.Graphics();
  traceLine(turfLine, turfPoints);
  turfLine.closePath();
  turfLine.stroke({ width: 1.8, color: 0x2c3a20, alpha: 0.9 });
  container.addChild(turfLine);

  return { container, groundYAt: surfaceY };
}
