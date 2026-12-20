/**
 * Deterministic 32-bit hash (FNV-1a style mix) for reproducible hourly slots.
 */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Maps a string key to a deterministic float in [0, 1).
 */
export function seededUnit(key: string): number {
  const h = hashString(key);
  let x = h ^ (h >>> 16);
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/**
 * Picks one item deterministically from a non-empty array.
 */
export function seededPick<T>(items: readonly T[], key: string): T {
  const index = Math.floor(seededUnit(key) * items.length);
  const picked = items[index];
  if (picked === undefined) {
    throw new Error(`Cannot pick from empty array for key: ${key}`);
  }
  return picked;
}

/**
 * Smooth periodic wave in [-1, 1] used for realistic diurnal latency drift.
 */
export function diurnalWave(timestampMs: number, phaseOffset: number): number {
  const dayMs = 86_400_000;
  const angle = ((timestampMs % dayMs) / dayMs) * Math.PI * 2 + phaseOffset;
  return Math.sin(angle);
}
