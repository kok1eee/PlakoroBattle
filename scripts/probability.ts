// エネコロの出目分布を厳密に計算する。
//
// 新プラコロの「フルカスタム」なエネコロ（同一タイプ 5 面）は、
//   0 の面 ×1、1 の面 ×3、2 の面 ×2
// という 6 面を持つ。n 個振ったときの合計が m になる確率を、
// 全列挙（6^n）とwikiの閉形式の両方で出して突き合わせられるようにしている。
//
// 出典: https://w.atwiki.jp/purakoro/pages/192.html

import { facesFor, FULL_CUSTOM } from "../src/rules/energy";

export type DieFaces = number[];

/** フルカスタム前提の 1 個のエネコロ（そのタイプの出る数） */
export const STANDARD_ENERGY_DIE: DieFaces = facesFor(FULL_CUSTOM("くさ"), "くさ");

/**
 * n 個振ったときの合計の分布。faces = 1 個の面の値の並び。
 * 返り値は counts[m] = 場合の数（合計が m になる並びの数）。
 */
export function distribution(faces: DieFaces, n: number): Map<number, number> {
  let counts = new Map<number, number>([[0, 1]]);
  for (let i = 0; i < n; i++) {
    const next = new Map<number, number>();
    for (const [sum, c] of counts) {
      for (const f of faces) next.set(sum + f, (next.get(sum + f) ?? 0) + c);
    }
    counts = next;
  }
  return counts;
}

/** 確率 P(S_n = m) を全列挙で求める。 */
export function probabilityExact(faces: DieFaces, n: number, m: number): number {
  const total = Math.pow(faces.length, n);
  return (distribution(faces, n).get(m) ?? 0) / total;
}

/** 確率 P(S_n >= m) */
export function probabilityAtLeast(faces: DieFaces, n: number, m: number): number {
  let hit = 0;
  for (const [sum, c] of distribution(faces, n)) if (sum >= m) hit += c;
  return hit / Math.pow(faces.length, n);
}

const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};

/**
 * wiki の閉形式（0 が 1 面、1 が 3 面、2 が 2 面のとき）。
 *   P(S_n = m) = 1/6^n * Σ n!/(a! b! (n-a-b)!) * 3^a * 2^b   (a + 2b = m)
 */
export function probabilityClosedForm(n: number, m: number): number {
  let sum = 0;
  for (let b = 0; b * 2 <= m; b++) {
    const a = m - 2 * b;
    if (a < 0 || a + b > n) continue;
    sum += (factorial(n) / (factorial(a) * factorial(b) * factorial(n - a - b))) * Math.pow(3, a) * Math.pow(2, b);
  }
  return sum / Math.pow(6, n);
}

/** 表形式で出力する（CLI 用） */
export function formatTable(faces: DieFaces, n: number): string {
  const max = Math.max(...faces) * n;
  const rows: string[] = [];
  for (let m = 0; m <= max; m++) {
    const p = probabilityExact(faces, n, m);
    rows.push(`m=${m}\t${(p * 100).toFixed(1)}%\t${(probabilityAtLeast(faces, n, m) * 100).toFixed(1)}%`);
  }
  return [`n=${n}`, "m\tちょうど\tm以上", ...rows].join("\n");
}

if (import.meta.main) {
  const n = Number(process.argv[2] ?? 3);
  console.log(formatTable(STANDARD_ENERGY_DIE, n));
}
