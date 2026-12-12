import type { DamageInfo, DamageMode, Move, Player } from "../types";

export function computeDisplayDamage(mv: Move, target: Player, moves: Record<string, Move>): DamageInfo {
  let base = mv.baseDamage;
  let mode: DamageMode = "normal";
  if (mv.effectType === "DAMAGE_COPY_LAST") {
    const lastMv = target.lastMoveId ? moves[target.lastMoveId] : null;
    base = lastMv ? lastMv.baseDamage * mv.effectValue : 0;
  }
  const ch = target.character;
  const weak = mv.effectType !== "SPECIAL_IGNORE_WEAKNESS" && !!ch && mv.type === ch.weakness;
  // raw はワザそのもののダメージ（相手側の増減・弱点を入れる前）。キャラコロ効果はここに足していく
  const raw = Math.max(base, 0);
  const mod = target.incomingDamageMod || 0;
  const nullified = target.incomingDamageNullify !== null && target.incomingDamageNullify !== undefined;
  // 弱点 +20 はダメージが 1 以上あるワザにだけ付く（0 のワザは弱点タイプでも 0 のまま）
  const weakApplies = weak && !nullified && raw > 0;
  // 「N 以下なら無効」はキャラコロ効果を足した最終値で決まるので、ここでは適用しない
  const display = resolveDamage(raw, mv, { ...target, incomingDamageNullifyMax: null }, false);
  if (nullified) mode = display < mv.baseDamage ? "down" : display > mv.baseDamage ? "up" : "normal";
  else if (mod) mode = mod > 0 ? "up" : "down";
  else if (weakApplies) mode = "weak";
  return { display, raw, orig: mv.baseDamage, mode, weak: weakApplies };
}

/** 「受けるダメージが N 以下なら無効」を最終ダメージに適用する */
export function applyNullifyThreshold(dmg: number, max: number | null | undefined): number {
  return max !== null && max !== undefined && dmg <= max ? 0 : dmg;
}

/**
 * 弱点 +20 を、ワザのダメージ＋キャラコロ効果の合計に足す。
 * 合計が 0 のとき（ダメージの無いワザ・失敗したワザ）は足さない（BANDAI 問い合わせ済みの裁定）。
 */
export function addWeakness(dmg: number, mv: Move, target: Player, isMiss: boolean): number {
  if (isMiss || dmg <= 0) return dmg;
  if (mv.effectType === "SPECIAL_IGNORE_WEAKNESS") return dmg;
  const ch = target.character;
  if (ch && mv.type === ch.weakness) return dmg + (ch.weaknessDamage || 20);
  return dmg;
}

/**
 * ワザのダメージ＋キャラコロ効果の合計（attack）から、相手に入る最終ダメージを出す。
 * 順番は裁定どおり: 弱点 +20 → 受けるダメージの増減 → 「N 以下なら無効」。
 * 例: 30 + 弱点 20 = 50 に -40 がかかって 10。「ダメージを受けない」が付いていれば弱点も付かず 0。
 */
export function resolveDamage(attack: number, mv: Move, target: Player, isMiss: boolean): number {
  if (isMiss) return 0;
  if (target.incomingDamageNullify !== null && target.incomingDamageNullify !== undefined) {
    return Math.max(target.incomingDamageNullify, 0);
  }
  const withWeak = addWeakness(Math.max(attack, 0), mv, target, false);
  const dmg = Math.max(withWeak + (target.incomingDamageMod || 0), 0);
  return applyNullifyThreshold(dmg, target.incomingDamageNullifyMax);
}
