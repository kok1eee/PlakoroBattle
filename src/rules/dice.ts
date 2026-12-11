import type { FixCharaDice, Player } from "../types";

export function charaDiceOrientationAllowed(ceOrientations: string[], fix: FixCharaDice | null | undefined): boolean {
  if (!fix) return true;
  const inFix = (o: string) => fix.orientations.includes(o);
  return fix.value === 1 ? ceOrientations.some(inFix) : ceOrientations.some((o) => !inFix(o));
}

const lastSucceeded = (owner: Player, wazaId: string) =>
  owner.committedLastMoveId !== null && String(owner.committedLastMoveId) === String(wazaId) && !owner.committedLastMoveFailed;

export function isCharaColorConditionMet(effType: string, owner: Player | null, opponent: Player | null): boolean {
  if (!effType || !owner || !opponent) return false;
  if (effType === "DAMAGE_EXTRA_DICE_MISS_ENEMY") return !!opponent.committedLastMoveFailed;
  if (effType === "DAMAGE_EXTRA_DICE_MISS_SELF") return !!owner.committedLastMoveFailed;
  const succ = /^(?:DAMAGE_EXTRA|DAMAGE_SELF)_DICE_SUCCESS_SELF_(.+)$/.exec(effType);
  if (succ) return lastSucceeded(owner, succ[1]);
  const low = /^(?:DAMAGE_EXTRA|MOD_REDUCE_TAKEN)_(\d+)HP_LOW$/.exec(effType);
  if (low) return owner.hp <= parseInt(low[1], 10);
  return false;
}

export { lastSucceeded };

/** 相手の効果で「この向きが出たらワザ失敗」を課されているとき、その出目なら失敗。 */
export function moveFailsOnFace(faces: string[], face: string | null): boolean {
  return !!face && faces.includes(face);
}
