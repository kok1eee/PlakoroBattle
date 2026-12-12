// テスト用のひな形。Player にフィールドが増えたら、ここだけ直せば全テストに効く。
import type { Character, Move, Player } from "../src/types";

export const makeChara = (o: Partial<Character> = {}): Character => ({
  id: "c", name: "c", type: "ドラゴン", weakness: "ドラゴン", weaknessDamage: 20, hp: 120, imageUrl: "", moves: [], ...o,
});

export const makePlayer = (o: Partial<Player> = {}): Player => ({
  name: "p", character: makeChara(), moveIds: [], locked: false, hp: 120, maxHp: 120, lastMoveId: null,
  incomingDamageMod: 0, incomingDamageNullify: null, diceMod: 0, diceModBadges: [], bannedMoveIds: [],
  bannedMoveSourceName: "", committedBannedMoveIds: [], committedBannedMoveSourceName: "", charaDiceBlocked: false,
  fixCharaDice: null, lastMoveFailed: false, committedLastMoveId: null, committedLastMoveFailed: false,
  energyDice: 3, nextMoveFailFaces: [], incomingDamageNullifyMax: null, nextDamageNullifyFaces: [],
  rerollChara: 0, tookDamageLastOpponentTurn: false, ...o,
});

export const makeMove = (o: Partial<Move> = {}): Move => ({
  id: "m", chara_name: "c", name: "m", type: "ほのお", cost: [], baseDamage: 50, effect: "",
  effectType: "", effectValue: 0, chara: [], ...o,
});
