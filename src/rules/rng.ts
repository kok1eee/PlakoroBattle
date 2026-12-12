export type Rng = () => number;

/** シード付き乱数（mulberry32）。同じシードなら同じ並びを返す。戻り値は 0 以上 1 未満。 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** URL の `?seed=123` を読む。無い・数値でないなら null。 */
export function seedFromQuery(search: string): number | null {
  const v = new URLSearchParams(search).get("seed");
  if (v === null || !/^\d+$/.test(v)) return null;
  return Number(v) >>> 0;
}
