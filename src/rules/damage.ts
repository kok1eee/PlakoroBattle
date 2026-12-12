import type { DamageInfo, DamageMode, Move, Player } from "../types";

export function computeDisplayDamage(mv: Move, target: Player, moves: Record<string, Move>): DamageInfo {
  let base = mv.baseDamage;
  let mode: DamageMode = "normal";
  if (mv.effectType === "DAMAGE_COPY_LAST") {
    const lastMv = target.lastMoveId ? moves[target.lastMoveId] : null;
    base = lastMv ? lastMv.baseDamage * mv.effectValue : 0;
  }
  const ch = target.character;
  if (mv.effectType !== "SPECIAL_IGNORE_WEAKNESS" && ch && mv.type === ch.weakness && base > 0) {
    base += ch.weaknessDamage || 20;
    mode = "weak";
  }
  if (target.incomingDamageMod) {
    base += target.incomingDamageMod;
    if (mode === "normal") mode = target.incomingDamageMod > 0 ? "up" : "down";
  }
  if (target.incomingDamageNullifyMax !== null && target.incomingDamageNullifyMax !== undefined && base <= target.incomingDamageNullifyMax) {
    // 「受けるダメージが N 以下なら、そのダメージを受けない」
    base = 0;
    mode = "down";
  }
  if (target.incomingDamageNullify !== null && target.incomingDamageNullify !== undefined) {
    base = target.incomingDamageNullify;
    mode = base < mv.baseDamage ? "down" : base > mv.baseDamage ? "up" : "normal";
  }
  return { display: Math.max(base, 0), raw: base, orig: mv.baseDamage, mode };
}
