// 図鑑カードと既存データの突き合わせ、および「未判定」の収集。
// main() から切り離してテストできるようにしている。

import type { DexMoveCard } from "./parse";
import type { InferContext, Orientation } from "./parse";
import { inferEffect } from "./parse";

export interface DraftIssue {
  where: string;
  text: string;
  reason: string;
}

export interface GuessedEffect {
  text: string;
  type: string | null;
  value: number | null;
}

export function contextFor(card: DexMoveCard, idByName: Map<string, string>): InferContext {
  return {
    damage: card.damage,
    charaSpinCount: card.charaSpinCount ?? undefined,
    selfOrientations: card.charaEffects[0]?.orientations as Orientation[] | undefined,
    resolveWazaId: (name: string) => idByName.get(`${card.usableBy}|${name}`) ?? null,
  };
}

/** カード 1 枚ぶんの未判定を集める。推定できない効果文は必ずここに出る。 */
export function collectIssues(card: DexMoveCard, idByName: Map<string, string>): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const at = (text: string, reason: string) => issues.push({ where: card.slug, text, reason });
  if (!card.usableBy) at(card.name, "使用可能が不明");
  // マークアップが変わると null / 0 / 空で黙って通ってしまうので、欠けを未判定に出す
  if (!card.type) at(card.name, "タイプが取れない");
  if (!card.cost.length) at(card.name, "要求エネルギーが取れない");
  if (!card.charaEffects.length) at(card.name, "キャラコロ効果が取れない");
  for (const t of card.unmappedTypes) at(t, "未知のタイプ");
  for (const ce of card.charaEffects) {
    if (!ce.text) at(card.name, "キャラコロ効果の文が空");
    if (!ce.orientations.length) at(ce.text || card.name, "適用される向きが取れない");
    for (const o of ce.unmappedOrientations) at(o, "未知の向き");
  }
  return issues;
}

export function guessEffects(card: DexMoveCard, idByName: Map<string, string>): { guesses: GuessedEffect[]; issues: DraftIssue[] } {
  const ctx = contextFor(card, idByName);
  const issues: DraftIssue[] = [];
  const guesses = card.charaEffects.map((ce) => {
    const g = inferEffect(ce.text, ctx);
    if (!g) issues.push({ where: card.slug, text: ce.text, reason: "キャラコロ効果の未対応文" });
    return { text: ce.text, type: g?.type ?? null, value: g?.value ?? null };
  });
  for (const text of card.effectTexts) {
    if (!inferEffect(text, ctx)) issues.push({ where: card.slug, text, reason: "ワザ効果の未対応文" });
  }
  return { guesses, issues };
}

export interface MoveKeyFields {
  chara_name: string;
  name: string;
  type: string;
  baseDamage: number;
  cost: string[];
}

export function moveKey(m: MoveKeyFields): string {
  return [m.chara_name, m.name, m.type, m.baseDamage, [...m.cost].sort().join(",")].join("|");
}

/** 図鑑にあって既存データに無いカード。key は moveKey と同じ形。 */
export function diffMoves(cards: DexMoveCard[], existing: MoveKeyFields[]) {
  const have = new Set(existing.map(moveKey));
  return cards.filter((c) => c.usableBy && !have.has(moveKey({ chara_name: c.usableBy, name: c.name, type: c.type ?? "", baseDamage: c.damage, cost: c.cost })));
}
