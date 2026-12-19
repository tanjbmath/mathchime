import type {
  AxialCoord,
  CellCount,
  DormantHexLayout,
  HexCellLayout,
  HexClusterLayout,
  HexPoint,
  HexSeamEdge,
} from './types';

const SQRT3 = Math.sqrt(3);

/**
 * Six axial neighbor offsets for pointy-top hexagons.
 */
const AXIAL_DIRS: readonly AxialCoord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/**
 * Stable, symmetric, connected axial coordinates ordered left-to-right, top-to-bottom
 * so desktop keyboard keys 1–7 map naturally in reading order.
 */
/**
 * Three consecutive horizontal axial coordinates directly nested above the top
 * row (0,-1) and (1,-1) of every answer cluster (3, 5, and 7).
 * Slot 0 = first number (a), slot 1 = operator, slot 2 = second number (b).
 */
export const QUESTION_COORDS: readonly AxialCoord[] = [
  { q: 0, r: -2 },
  { q: 1, r: -2 },
  { q: 2, r: -2 },
];

export const ACTIVE_COORDS: Record<CellCount, readonly AxialCoord[]> = {
  // 3 cells: sturdy connected triad (2 top, 1 bottom)
  3: [
    { q: 0, r: -1 },
    { q: 1, r: -1 },
    { q: 0, r: 0 },
  ],
  // 5 cells: tightly connected chevron cluster (2 top, 3 bottom)
  5: [
    { q: 0, r: -1 },
    { q: 1, r: -1 },
    { q: -1, r: 0 },
    { q: 0, r: 0 },
    { q: 1, r: 0 },
  ],
  // 7 cells: iconic flower — one center cell surrounded by six
  7: [
    { q: 0, r: -1 },
    { q: 1, r: -1 },
    { q: -1, r: 0 },
    { q: 0, r: 0 },
    { q: 1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ],
};

function coordKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexDistance(a: AxialCoord, b: AxialCoord): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

function axialToUnitPixel(q: number, r: number): HexPoint {
  return {
    x: SQRT3 * (q + r / 2),
    y: 1.5 * r,
  };
}

/**
 * Returns the 6 vertices of a pointy-top hexagon centered at (cx, cy) with outer radius R.
 * Vertex 0 is the top apex (angle -90 deg), proceeding clockwise.
 */
export function pointyHexVertices(cx: number, cy: number, radius: number): HexPoint[] {
  const verts: HexPoint[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i - 90);
    verts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return verts;
}

/**
 * Builds the full connected honeycomb layout (active cells, surrounding dormant
 * structural sockets, and unique seam edges) scaled and centered inside (width x height).
 */
export function buildHexClusterLayout(
  cellCount: CellCount,
  width: number,
  height: number,
  padding = 14,
  includeQuestionSlots = false,
  fitToBounds = false
): HexClusterLayout {
  const coords = ACTIVE_COORDS[cellCount];
  const qCoords = includeQuestionSlots ? QUESTION_COORDS : [];
  const activeUnit = coords.map((c) => axialToUnitPixel(c.q, c.r));
  const questionUnit = qCoords.map((c) => axialToUnitPixel(c.q, c.r));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const halfW = SQRT3 / 2;
  const halfH = 1;

  for (const p of [...questionUnit, ...activeUnit]) {
    if (p.x - halfW < minX) minX = p.x - halfW;
    if (p.x + halfW > maxX) maxX = p.x + halfW;
    if (p.y - halfH < minY) minY = p.y - halfH;
    if (p.y + halfH > maxY) maxY = p.y + halfH;
  }

  const unitSpanX = maxX - minX;
  const unitSpanY = maxY - minY;
  const unitCenterX = (minX + maxX) / 2;
  const unitCenterY = (minY + maxY) / 2;

  // Leave breathing room around active & question tiles for the outer beveled chassis rim
  const chassisPadFactor = cellCount === 7 || includeQuestionSlots ? 0.16 : 0.22;
  const availW = Math.max(80, width - padding * 2);
  const availH = Math.max(80, height - padding * 2);

  const radiusByW = availW / (unitSpanX + chassisPadFactor * 2);
  const radiusByH = availH / (unitSpanY + chassisPadFactor * 2);
  const maxComfortableRadius = includeQuestionSlots
    ? cellCount === 3
      ? 80
      : cellCount === 5
        ? 76
        : 70
    : cellCount === 3
      ? 86
      : cellCount === 5
        ? 74
        : 72;
  const hexRadius = Math.max(24, Math.min(radiusByW, radiusByH, fitToBounds ? Infinity : maxComfortableRadius));

  const centerX = width / 2;
  const centerY = height / 2;

  const coordToIndex = new Map<string, number>();
  coords.forEach((c, idx) => coordToIndex.set(coordKey(c.q, c.r), idx));

  const qCoordToIndex = new Map<string, number>();
  qCoords.forEach((c, idx) => qCoordToIndex.set(coordKey(c.q, c.r), idx));

  const isOccupied = (k: string) => coordToIndex.has(k) || qCoordToIndex.has(k);

  const cells: HexCellLayout[] = coords.map((c, idx) => {
    const up = activeUnit[idx];
    const cx = centerX + (up.x - unitCenterX) * hexRadius;
    const cy = centerY + (up.y - unitCenterY) * hexRadius;
    const neighbors: number[] = [];
    for (const d of AXIAL_DIRS) {
      const nIdx = coordToIndex.get(coordKey(c.q + d.q, c.r + d.r));
      if (nIdx !== undefined) neighbors.push(nIdx);
    }
    return {
      index: idx,
      keyLabel: String(idx + 1),
      q: c.q,
      r: c.r,
      cx,
      cy,
      radius: hexRadius,
      vertices: pointyHexVertices(cx, cy, hexRadius),
      neighbors,
      isCenter: cellCount === 7 && c.q === 0 && c.r === 0,
    };
  });

  const questionCells: HexCellLayout[] = qCoords.map((c, idx) => {
    const up = questionUnit[idx];
    const cx = centerX + (up.x - unitCenterX) * hexRadius;
    const cy = centerY + (up.y - unitCenterY) * hexRadius;
    const neighbors: number[] = [];
    for (const d of AXIAL_DIRS) {
      const nIdx = qCoordToIndex.get(coordKey(c.q + d.q, c.r + d.r));
      if (nIdx !== undefined) neighbors.push(nIdx);
    }
    return {
      index: idx,
      keyLabel: '',
      q: c.q,
      r: c.r,
      cx,
      cy,
      radius: hexRadius,
      vertices: pointyHexVertices(cx, cy, hexRadius),
      neighbors,
      isCenter: idx === 1,
    };
  });

  // Collect surrounding dormant structural sockets (1 ring directly touching occupied tiles)
  const occupiedCoords = [...qCoords, ...coords];
  const dormantMap = new Map<string, { q: number; r: number; ring: number }>();
  for (const c of occupiedCoords) {
    for (const d of AXIAL_DIRS) {
      const nq = c.q + d.q;
      const nr = c.r + d.r;
      const k = coordKey(nq, nr);
      if (!isOccupied(k) && !dormantMap.has(k)) {
        dormantMap.set(k, { q: nq, r: nr, ring: 1 });
      }
    }
  }
  // For compact clusters, add select ring-2 sockets so the frame looks lush and unified
  if (cellCount !== 7 && !includeQuestionSlots) {
    const ring1 = Array.from(dormantMap.values());
    for (const rc of ring1) {
      for (const d of AXIAL_DIRS) {
        const nq = rc.q + d.q;
        const nr = rc.r + d.r;
        const k = coordKey(nq, nr);
        if (!isOccupied(k) && !dormantMap.has(k)) {
          const distFromOrigin = hexDistance({ q: 0, r: 0 }, { q: nq, r: nr });
          if (distFromOrigin <= 2) {
            dormantMap.set(k, { q: nq, r: nr, ring: 2 });
          }
        }
      }
    }
  }

  const dormant: DormantHexLayout[] = Array.from(dormantMap.entries()).map(([id, dc]) => {
    const up = axialToUnitPixel(dc.q, dc.r);
    const cx = centerX + (up.x - unitCenterX) * hexRadius;
    const cy = centerY + (up.y - unitCenterY) * hexRadius;
    let nearestActiveIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = hexDistance(dc, coords[i]);
      if (dist < bestDist) {
        bestDist = dist;
        nearestActiveIndex = i;
      }
    }
    return {
      id,
      q: dc.q,
      r: dc.r,
      cx,
      cy,
      radius: hexRadius,
      vertices: pointyHexVertices(cx, cy, hexRadius),
      ring: dc.ring,
      nearestActiveIndex,
    };
  });

  // Build unique shared seam edges for answer tiles and reserved question tiles
  const edgeMap = new Map<string, HexSeamEdge>();
  // In pointy-top clockwise from vertex 0 (-90 deg):
  // edge i connects vertex i to vertex (i+1)%6.
  const edgeDirs: readonly AxialCoord[] = [
    { q: 1, r: -1 },
    { q: 1, r: 0 },
    { q: 0, r: 1 },
    { q: -1, r: 1 },
    { q: -1, r: 0 },
    { q: 0, r: -1 },
  ];

  // Canonical edge key independent of direction so shared question-answer seams are never doubled
  const edgeCoordKey = (aq: number, ar: number, bq: number, br: number): string => {
    const ka = `${aq},${ar}`;
    const kb = `${bq},${br}`;
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  for (const cell of cells) {
    for (let i = 0; i < 6; i++) {
      const dir = edgeDirs[i];
      const nq = cell.q + dir.q;
      const nr = cell.r + dir.r;
      const nk = coordKey(nq, nr);
      const nIdx = coordToIndex.get(nk);
      const qIdx = qCoordToIndex.get(nk);
      const v1 = cell.vertices[i];
      const v2 = cell.vertices[(i + 1) % 6];
      const ek = edgeCoordKey(cell.q, cell.r, nq, nr);
      if (edgeMap.has(ek)) continue;

      if (nIdx !== undefined) {
        edgeMap.set(ek, {
          id: `in:${Math.min(cell.index, nIdx)}-${Math.max(cell.index, nIdx)}`,
          x1: v1.x,
          y1: v1.y,
          x2: v2.x,
          y2: v2.y,
          cellA: Math.min(cell.index, nIdx),
          cellB: Math.max(cell.index, nIdx),
          kind: 'inner',
        });
      } else if (qIdx !== undefined) {
        // Shared seam between answer row and question crown: rendered as bright answer outer trim
        edgeMap.set(ek, {
          id: `qa:${cell.index}-${qIdx}`,
          x1: v1.x,
          y1: v1.y,
          x2: v2.x,
          y2: v2.y,
          cellA: cell.index,
          cellB: -(qIdx + 10),
          kind: 'outer',
        });
      } else {
        edgeMap.set(ek, {
          id: `out:${cell.index}-${i}`,
          x1: v1.x,
          y1: v1.y,
          x2: v2.x,
          y2: v2.y,
          cellA: cell.index,
          cellB: -1,
          kind: 'outer',
        });
      }
    }
  }

  for (const qCell of questionCells) {
    for (let i = 0; i < 6; i++) {
      const dir = edgeDirs[i];
      const nq = qCell.q + dir.q;
      const nr = qCell.r + dir.r;
      const ek = edgeCoordKey(qCell.q, qCell.r, nq, nr);
      if (edgeMap.has(ek)) continue;
      const nqIdx = qCoordToIndex.get(coordKey(nq, nr));
      const v1 = qCell.vertices[i];
      const v2 = qCell.vertices[(i + 1) % 6];

      edgeMap.set(ek, {
        id: nqIdx !== undefined ? `qin:${qCell.index}-${nqIdx}` : `qout:${qCell.index}-${i}`,
        x1: v1.x,
        y1: v1.y,
        x2: v2.x,
        y2: v2.y,
        cellA: -(qCell.index + 10),
        cellB: nqIdx !== undefined ? -(nqIdx + 10) : -1,
        kind: nqIdx !== undefined ? 'question-inner' : 'question-outer',
      });
    }
  }

  return {
    cellCount,
    width,
    height,
    hexRadius,
    hexWidth: SQRT3 * hexRadius,
    hexHeight: 2 * hexRadius,
    cells,
    questionCells,
    dormant,
    edges: Array.from(edgeMap.values()),
  };
}

/**
 * CSS clip-path polygon for a pointy-top hexagon filling its bounding box
 * (width = sqrt(3)*R, height = 2*R).
 */
export const POINTY_HEX_CLIP_PATH =
  'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)';
