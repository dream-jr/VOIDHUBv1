import type {
  RunLanePattern,
  RunObstacleKind,
  RunPowerUpType,
} from './runTypes';

export const RUN_LANES: readonly [-1, 0, 1] = [-1, 0, 1];
export const LANE_WIDTH = 2.35;

export interface SpawnRng {
  next: () => number; // returns [0, 1)
}

const DEFAULT_RNG: SpawnRng = {
  next: () => Math.random(),
};

const ALL_OBSTACLES: RunObstacleKind[] = [
  'fallen-tree',
  'rock',
  'magic-barrier',
  'crate',
  'creature',
  'crystal-hazard',
];

const ALL_POWERUPS: RunPowerUpType[] = ['magnet', 'shield', 'boost', 'multiplier'];

export function isLanePassableByAction(kind: RunObstacleKind): 'jump' | 'slide' | 'dodge' {
  switch (kind) {
    case 'fallen-tree':
    case 'crate':
      return 'jump';
    case 'magic-barrier':
      return 'slide';
    case 'rock':
    case 'creature':
    case 'crystal-hazard':
      return 'dodge';
  }
}

/**
 * Generates a fair procedural obstacle/collectible/power-up pattern for a track chunk.
 * Invariant: At least 1 lane is ALWAYS completely open (no solid obstacle) so every wave
 * is solvable even without jumping or sliding, while additional jump/slide obstacles reward mastery.
 */
export function generateFairLanePattern(
  distanceMeters: number,
  chunkIndex: number,
  rng: SpawnRng = DEFAULT_RNG
): RunLanePattern {
  const difficulty = Math.min(1, distanceMeters / 2200);
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rng.next() * arr.length) % arr.length];

  const obstacles: RunLanePattern['obstacles'] = [];
  const collectibles: RunLanePattern['collectibles'] = [];

  // Choose 1 guaranteed open lane
  const openLane = pick(RUN_LANES);
  const otherLanes = RUN_LANES.filter((l) => l !== openLane);

  // Early chunks keep things welcoming so players orient cleanly
  const isWarmup = chunkIndex < 2;
  const roll = rng.next();

  if (isWarmup) {
    // Gentle coin guide line down one lane and 1 simple obstacle on another
    collectibles.push(
      { lane: openLane, kind: 'coin', zOffset: -4, yOffset: 0.9 },
      { lane: openLane, kind: 'coin', zOffset: 0, yOffset: 0.9 },
      { lane: openLane, kind: 'coin', zOffset: 4, yOffset: 0.9 }
    );
    if (chunkIndex === 1) {
      obstacles.push({ lane: otherLanes[0], kind: 'crate', zOffset: 0 });
    }
    return { obstacles, collectibles };
  }

  if (roll < 0.28) {
    // Archetype A: Single jumpable/slidable challenge across 1 or 2 lanes + reward arc
    const kind: RunObstacleKind = rng.next() < 0.52 ? 'fallen-tree' : 'magic-barrier';
    obstacles.push({ lane: otherLanes[0], kind, zOffset: 0 });
    if (difficulty > 0.3 && rng.next() < 0.55) {
      obstacles.push({ lane: otherLanes[1], kind, zOffset: 0 });
    }
    // Coins lead cleanly over the jump or under the barrier on otherLanes[0] OR down openLane
    if (kind === 'fallen-tree') {
      collectibles.push(
        { lane: otherLanes[0], kind: 'coin', zOffset: -3.2, yOffset: 1.05 },
        { lane: otherLanes[0], kind: 'coin', zOffset: 0, yOffset: 2.35 },
        { lane: otherLanes[0], kind: 'coin', zOffset: 3.2, yOffset: 1.05 }
      );
    } else {
      collectibles.push(
        { lane: otherLanes[0], kind: 'coin', zOffset: -2.8, yOffset: 0.52 },
        { lane: otherLanes[0], kind: 'coin', zOffset: 0, yOffset: 0.52 },
        { lane: otherLanes[0], kind: 'coin', zOffset: 2.8, yOffset: 0.52 }
      );
    }
  } else if (roll < 0.72) {
    // Archetype B: 2 blocked lanes (hard or mixed), openLane guaranteed free
    const laneCount = rng.next() < 0.45 + difficulty * 0.4 ? 2 : 1;
    for (let i = 0; i < laneCount; i++) {
      obstacles.push({
        lane: otherLanes[i],
        kind: pick(ALL_OBSTACLES),
        zOffset: laneCount === 2 ? (i === 0 ? -1.2 : 1.2) : 0,
      });
    }
    // Rewarding coin line along the open lane
    const coinCount = 4;
    for (let i = 0; i < coinCount; i++) {
      const z = -5.4 + i * 3.6;
      collectibles.push({
        lane: openLane,
        kind: 'coin',
        zOffset: z,
        yOffset: 0.92,
      });
    }
  } else {
    // Archetype C: Staggered slalom (still guarantees openLane is clear)
    obstacles.push({
      lane: otherLanes[0],
      kind: rng.next() < 0.5 ? 'creature' : 'crystal-hazard',
      zOffset: -4.2,
    });
    if (difficulty > 0.18) {
      obstacles.push({
        lane: otherLanes[1],
        kind: rng.next() < 0.5 ? 'rock' : 'crate',
        zOffset: 4.2,
      });
    }
    collectibles.push(
      { lane: openLane, kind: 'coin', zOffset: -4.5, yOffset: 0.92 },
      { lane: openLane, kind: 'coin', zOffset: -1.5, yOffset: 0.92 },
      { lane: openLane, kind: 'coin', zOffset: 1.5, yOffset: 0.92 },
      { lane: openLane, kind: 'coin', zOffset: 4.5, yOffset: 0.92 }
    );
  }

  // Upgrade or add bonus magical gem
  if (rng.next() < 0.34) {
    collectibles.push({
      lane: openLane,
      kind: 'gem',
      zOffset: rng.next() < 0.5 ? 0 : 3.2,
      yOffset: 1.2,
    });
  }

  // Rare Astral Relic
  if (distanceMeters > 120 && rng.next() < 0.085) {
    collectibles.push({
      lane: openLane,
      kind: 'relic',
      zOffset: 0,
      yOffset: 1.85,
    });
  }

  // Occasional Power-up spawn in the open lane
  let powerUp: RunLanePattern['powerUp'];
  if (chunkIndex > 2 && rng.next() < 0.21) {
    powerUp = {
      lane: openLane,
      type: pick(ALL_POWERUPS),
      zOffset: rng.next() < 0.5 ? -3.0 : 3.0,
    };
  }

  return { obstacles, collectibles, powerUp };
}
