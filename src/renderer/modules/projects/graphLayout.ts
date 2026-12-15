export interface LayoutNodeInput {
  id: string;
  radius: number;
  parentId?: string | null;
}

export interface LayoutEdgeInput {
  sourceId: string;
  targetId: string;
}

/**
 * Obsidian-inspired organic force-directed layout with radial tree initialization.
 * Produces clean, non-overlapping branching trees where projects act as hubs,
 * subprojects branch outward, and connected notes cluster organically around them.
 */
export function computeOrganicLayout(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[],
  centerX = 460,
  centerY = 300
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  if (nodes.length === 0) return result;
  if (nodes.length === 1) {
    result.set(nodes[0].id, { x: centerX, y: centerY });
    return result;
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const childrenMap = new Map<string, string[]>();
  const roots: string[] = [];

  for (const n of nodes) {
    if (n.parentId && nodeIds.has(n.parentId) && n.parentId !== n.id) {
      const list = childrenMap.get(n.parentId) ?? [];
      list.push(n.id);
      childrenMap.set(n.parentId, list);
    } else {
      roots.push(n.id);
    }
  }

  // Step 1: Radial tree seed positions (gives a clean branching tree structure immediately)
  const pos = new Map<string, { x: number; y: number; vx: number; vy: number }>();

  const placeSubtree = (
    id: string,
    x: number,
    y: number,
    angleStart: number,
    angleSpan: number,
    depth: number
  ) => {
    pos.set(id, { x, y, vx: 0, vy: 0 });
    const kids = childrenMap.get(id) ?? [];
    if (kids.length === 0) return;
    const step = angleSpan / Math.max(1, kids.length);
    const dist = Math.max(105, 165 - depth * 18);
    kids.forEach((kidId, i) => {
      const midAngle = angleStart + step * (i + 0.5);
      const kx = x + Math.cos(midAngle) * dist;
      const ky = y + Math.sin(midAngle) * dist;
      placeSubtree(
        kidId,
        kx,
        ky,
        midAngle - Math.min(step * 0.75, Math.PI * 0.6),
        Math.min(step * 1.5, Math.PI * 1.2),
        depth + 1
      );
    });
  };

  if (roots.length === 1) {
    placeSubtree(roots[0], centerX, centerY, -Math.PI, Math.PI * 2, 0);
  } else {
    const rootRing = Math.max(140, Math.min(260, roots.length * 52));
    const rootSpan = (Math.PI * 2) / roots.length;
    roots.forEach((rId, i) => {
      const a = i * rootSpan - Math.PI / 2;
      const rx = centerX + Math.cos(a) * rootRing;
      const ry = centerY + Math.sin(a) * rootRing;
      placeSubtree(rId, rx, ry, a - rootSpan * 0.45, rootSpan * 0.9, 1);
    });
  }

  // Fallback for any disconnected/cyclic nodes not reached from roots
  let orphanIdx = 0;
  for (const n of nodes) {
    if (!pos.has(n.id)) {
      const a = orphanIdx * 1.7;
      pos.set(n.id, {
        x: centerX + Math.cos(a) * 180,
        y: centerY + Math.sin(a) * 180,
        vx: 0,
        vy: 0,
      });
      orphanIdx++;
    }
  }

  // Step 2: Force-directed relaxation (Obsidian organic balance + zero overlap)
  const radiusMap = new Map(nodes.map((n) => [n.id, n.radius]));
  const validEdges = edges.filter(
    (e) => e.sourceId !== e.targetId && pos.has(e.sourceId) && pos.has(e.targetId)
  );

  const ITERATIONS = 90;
  const REPULSION = 7800;
  const SPRING_K = 0.045;
  const GRAVITY = 0.004;
  const DAMPING = 0.82;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    // Repulsion between every pair
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      const pa = pos.get(a.id)!;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const pb = pos.get(b.id)!;
        let dx = pb.x - pa.x;
        let dy = pb.y - pa.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = (i + 1) * 0.5;
          dy = (j + 1) * 0.5;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const minGap = (radiusMap.get(a.id) ?? 18) + (radiusMap.get(b.id) ?? 18) + 64;
        const repForce =
          dist < minGap
            ? (REPULSION / distSq) * 1.8
            : REPULSION / distSq;
        const fx = (dx / dist) * repForce;
        const fy = (dy / dist) * repForce;
        pa.vx -= fx;
        pa.vy -= fy;
        pb.vx += fx;
        pb.vy += fy;
      }
    }

    // Spring attraction along edges
    for (const e of validEdges) {
      const pa = pos.get(e.sourceId)!;
      const pb = pos.get(e.targetId)!;
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const dist = Math.hypot(dx, dy) || 1;
      const idealLen =
        (radiusMap.get(e.sourceId) ?? 18) + (radiusMap.get(e.targetId) ?? 18) + 88;
      const diff = dist - idealLen;
      const f = diff * SPRING_K;
      const fx = (dx / dist) * f;
      const fy = (dy / dist) * f;
      pa.vx += fx;
      pa.vy += fy;
      pb.vx -= fx;
      pb.vy -= fy;
    }

    // Gentle gravity toward center + integrate velocities
    for (const n of nodes) {
      const p = pos.get(n.id)!;
      p.vx += (centerX - p.x) * GRAVITY;
      p.vy += (centerY - p.y) * GRAVITY;
      p.vx *= DAMPING;
      p.vy *= DAMPING;
      // Clamp step so simulation stays calm and smooth
      const maxStep = 18;
      p.x += Math.max(-maxStep, Math.min(maxStep, p.vx));
      p.y += Math.max(-maxStep, Math.min(maxStep, p.vy));
    }
  }

  for (const n of nodes) {
    const p = pos.get(n.id)!;
    result.set(n.id, { x: Math.round(p.x), y: Math.round(p.y) });
  }
  return result;
}
