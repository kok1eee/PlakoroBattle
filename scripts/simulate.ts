// Phase 3: カードの成功率シミュレータ。
//
// 「そのエネコロ構成で n 個振ったとき、このワザの要求エネルギーを満たす確率」を
// 全列挙で厳密に出す。wiki の成功率表と一致することをテストで固定している。
// 中身の計算は src/rules/energy.ts に置き、アプリと同じものを使う。

import { dieForCost, dieForDeck, FULL_CUSTOM, successProbability, type EnergyDie } from "../src/rules/energy";
import { load, rawData } from "../src/data";
import type { Move } from "../src/types";

export { dieChunks, successProbability } from "../src/rules/energy";

/** そのワザを狙うときの構成。要求色に合わせる（ワザのタイプとコストは一致しないことがある） */
export function dieForMove(mv: Move): EnergyDie {
  const main = mv.cost.find((t) => t !== "無色") ?? mv.type;
  return new Set(mv.cost.filter((t) => t !== "無色")).size <= 1 ? FULL_CUSTOM(main) : dieForCost(mv.cost);
}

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
