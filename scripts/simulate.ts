// Phase 3: カードの成功率シミュレータ。
//
// 「そのエネコロ構成で n 個振ったとき、このワザの要求エネルギーを満たす確率」を
// 全列挙で厳密に出す。wiki の成功率表と一致することをテストで固定している。

import { FEMALE_TYPES, FULL_CUSTOM, MALE_TYPES, payable, type EnergyDie } from "../src/rules/energy";
import { load, rawData } from "../src/data";
import type { Move } from "../src/types";

/** 1 個のダイの 6 面を、出るエネルギーの並び（□は 2 個に展開）で返す */
export function dieChunks(die: EnergyDie): string[][] {
  return [
    [die.male],
    [die.female],
    [die.round[0]],
    [die.round[1]],
    [die.square[0], die.square[0]],
    [die.square[1], die.square[1]],
  ];
}

/**
 * n 個振って cost を支払える確率。全列挙（6^n）。
 * ponytail: n<=5 前提の素朴な全列挙（最大 7776 通り）。n が増えるなら分布の畳み込みに変える。
 */
export function successProbability(cost: string[], die: EnergyDie, n: number): number {
  const chunks = dieChunks(die);
  const total = Math.pow(chunks.length, n);
  let ok = 0;
  const rec = (i: number, energies: string[]) => {
    if (i === n) {
      if (payable(cost, energies)) ok++;
      return;
    }
    for (const c of chunks) rec(i + 1, [...energies, ...c]);
  };
  rec(0, []);
  return ok / total;
}

/**
 * そのワザを狙うときの「無理のない」構成。
 * オス/メスは要求色から選び、残り 4 枠は不足している色に寄せる。
 * 単色ならフルカスタムと一致する（= wiki の前提）。
 */
export function dieForCost(cost: string[]): EnergyDie {
  const need = new Map<string, number>();
  for (const t of cost) if (t !== "無色") need.set(t, (need.get(t) ?? 0) + 1);
  const types = [...need.keys()];

  const male = types.find((t) => (MALE_TYPES as readonly string[]).includes(t)) ?? types[0] ?? "くさ";
  const female = types.find((t) => (FEMALE_TYPES as readonly string[]).includes(t)) ?? "あく";
  const left = new Map(need);
  left.set(male, (left.get(male) ?? 0) - 1);
  left.set(female, (left.get(female) ?? 0) - 1);

  const take = (weight: number): string => {
    let best = male;
    let bestN = -1;
    for (const [t, n] of left) {
      if (n > bestN) { best = t; bestN = n; }
    }
    if (bestN <= 0) return male;
    left.set(best, (left.get(best) ?? 0) - weight);
    return best;
  };

  return { male, female, round: [take(1), take(1)], square: [take(2), take(2)] };
}

export function dieForMove(mv: Move): EnergyDie {
  // 要求色に合わせる（ワザのタイプと要求色は一致しないことがある。例: 竜のワザでコスト炎）
  const main = mv.cost.find((t) => t !== "無色") ?? mv.type;
  return costIsMono(mv.cost) ? FULL_CUSTOM(main) : dieForCost(mv.cost);
}

const costIsMono = (cost: string[]) => new Set(cost.filter((t) => t !== "無色")).size <= 1;

export interface CardProbability {
  id: string;
  name: string;
  chara: string;
  cost: string[];
  p3: number;
  p4: number;
  p5: number;
}

export function cardProbabilities(moves: Record<string, Move>): CardProbability[] {
  return Object.values(moves).map((mv) => ({
    id: mv.id,
    name: mv.name,
    chara: mv.chara_name,
    cost: mv.cost,
    p3: successProbability(mv.cost, dieForMove(mv), 3),
    p4: successProbability(mv.cost, dieForMove(mv), 4),
    p5: successProbability(mv.cost, dieForMove(mv), 5),
  }));
}

if (import.meta.main) {
  const { MOVES } = load(rawData);
  const rows = cardProbabilities(MOVES)
    .filter((r) => r.cost.length > 0)
    .sort((a, b) => b.p5 - a.p5);
  console.log("ワザ\t要求\t3個\t4個\t5個");
  for (const r of rows) {
    console.log(`${r.chara} / ${r.name}\t${r.cost.join("")}\t${(r.p3 * 100).toFixed(1)}%\t${(r.p4 * 100).toFixed(1)}%\t${(r.p5 * 100).toFixed(1)}%`);
  }
}
