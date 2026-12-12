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
  if (target.incomingDamageMod) {
    base += target.incomingDamageMod;
    if (mode === "normal") mode = target.incomingDamageMod > 0 ? "up" : "down";
  }
  const nullified = target.incomingDamageNullify !== null && target.incomingDamageNullify !== undefined;
  if (nullified) {
    base = target.incomingDamageNullify as number;
    mode = base < mv.baseDamage ? "down" : base > mv.baseDamage ? "up" : "normal";
  }
  // raw は弱点を足す前の値。弱点 +20 はキャラコロ効果を合算した後に一度だけ足す
  const display = Math.max(base + (!nullified && weak ? (ch?.weaknessDamage || 20) : 0), 0);
  return { display, raw: Math.max(base, 0), orig: mv.baseDamage, mode: weak && mode === "normal" ? "weak" : mode, weak: weak && !nullified };
}

/** 「受けるダメージが N 以下なら無効」を最終ダメージに適用する */
export function applyNullifyThreshold(dmg: number, max: number | null | undefined): number {
  return max !== null && max !== undefined && dmg <= max ? 0 : dmg;
}

/**
 * 弱点 +20 を最終ダメージに足す（wiki: ワザのダメージ＋キャラコロ効果の合計に +20）。
 * ワザ失敗時は加算しない。
 */
export function addWeakness(dmg: number, mv: Move, target: Player, isMiss: boolean): number {
  if (isMiss) return dmg;
  if (mv.effectType === "SPECIAL_IGNORE_WEAKNESS") return dmg;
  const ch = target.character;
  if (ch && mv.type === ch.weakness) return dmg + (ch.weaknessDamage || 20);
  return dmg;
}
