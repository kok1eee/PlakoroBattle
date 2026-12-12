import { describe, expect, it } from "vitest";
import { applyNullifyThreshold, computeDisplayDamage } from "../src/rules/damage";
import { runEffectQueue, type EffectHost } from "../src/rules/effects";
import type { Character, EffectCtx, Move, Player } from "../src/types";

const chara = (o: Partial<Character> = {}): Character => ({
  id: "c", name: "c", type: "ドラゴン", weakness: "ドラゴン", weaknessDamage: 20, hp: 120, imageUrl: "", moves: [], ...o,
});

const player = (o: Partial<Player> = {}): Player => ({
  name: "p", character: chara(), moveIds: [], locked: false, hp: 120, maxHp: 120, lastMoveId: null,
  incomingDamageMod: 0, incomingDamageNullify: null, diceMod: 0, diceModBadges: [], bannedMoveIds: [],
  bannedMoveSourceName: "", committedBannedMoveIds: [], committedBannedMoveSourceName: "", charaDiceBlocked: false,
  fixCharaDice: null, lastMoveFailed: false, committedLastMoveId: null, committedLastMoveFailed: false,
  energyDice: 3, nextMoveFailFaces: [], incomingDamageNullifyMax: null, nextDamageNullifyFaces: [],
  rerollChara: 0, tookDamageLastOpponentTurn: false, ...o,
});

const move = (o: Partial<Move> = {}): Move => ({
  id: "m", chara_name: "c", name: "m", type: "ほのお", cost: [], baseDamage: 50, effect: "",
  effectType: "", effectValue: 0, chara: [], ...o,
});

const host: EffectHost = {
  diceNumber: (_m, _x, _c, cb) => cb(1),
  charaDiceCount: (_n, _v, _c, cb) => cb(1),
  charaDiceRepeat: (_v, _c, cb) => cb(1),
  bindWaza: (_k, _c, _x, cb) => cb([]),
  eneCount: (_v, _c, cb) => cb(1),
  charaDiceEnemyManual: (_o, _v, _c, cb) => cb(true),
  charaDiceComboEnemy: (_n, _o, _v, _c, cb) => cb(1),
  charaDiceSelect: (o, _v, _c, _w, cb) => cb(o[0]),
  eneTypeCount: (_t, _v, _c, cb) => cb(2),
};

const run = (queue: { type: string; value: number }[], ctx: Partial<EffectCtx> = {}) => {
  const c: EffectCtx = { moverKey: "a", mover: player(), oppKey: "b", opp: player(), mv: move(), dmgToOpp: 10, dmgToSelf: 0, ...ctx };
  let done = false;
  runEffectQueue(host, queue, 0, c, () => (done = true));
  expect(done).toBe(true);
  return c;
};

describe("ダメージ無効のしきい値", () => {
  it("最終ダメージがしきい値以下なら 0、超えたらそのまま", () => {
    expect(applyNullifyThreshold(40, 40)).toBe(0);
    expect(applyNullifyThreshold(41, 40)).toBe(41);
    expect(applyNullifyThreshold(50, null)).toBe(50);
  });
  it("表示用の計算ではしきい値を適用しない（キャラコロ効果を足す前の値のため）", () => {
    expect(computeDisplayDamage(move({ baseDamage: 40 }), player({ incomingDamageNullifyMax: 40 }), {}).display).toBe(40);
  });
  it("しきい値が無ければ従来どおり", () => {
    expect(computeDisplayDamage(move({ baseDamage: 40 }), player(), {}).display).toBe(40);
  });
  it("効果でしきい値を立てる", () => {
    expect(run([{ type: "MOD_NULLIFY_TAKEN_MAX_30", value: 0 }]).mover.incomingDamageNullifyMax).toBe(30);
  });
});

describe("条件つき追加ダメージ・全回復", () => {
  it("相手が竜タイプなら追加", () => {
    expect(run([{ type: "DAMAGE_EXTRA_IF_TYPE_ドラゴン", value: 40 }]).dmgToOpp).toBe(50);
    expect(run([{ type: "DAMAGE_EXTRA_IF_TYPE_ドラゴン", value: 40 }], { opp: player({ character: chara({ type: "みず" }) }) }).dmgToOpp).toBe(10);
  });
  it("前の番にダメージを受けていなければ追加", () => {
    expect(run([{ type: "DAMAGE_EXTRA_IF_NO_DAMAGE_LAST", value: 40 }]).dmgToOpp).toBe(50);
    expect(run([{ type: "DAMAGE_EXTRA_IF_NO_DAMAGE_LAST", value: 40 }], { mover: player({ tookDamageLastOpponentTurn: true }) }).dmgToOpp).toBe(10);
  });
  it("HP をすべて回復する", () => {
    expect(run([{ type: "DAMAGE_SELF_ALL", value: 0 }], { mover: player({ hp: 30 }) }).dmgToSelf).toBe(-90);
  });
  it("「このワザは失敗する」はダメージを 0 にする（弱点 +20 も残さない）", () => {
    expect(run([{ type: "SPECIAL_MOVE_FAIL", value: 0 }], { dmgToOpp: 70, dmgToSelf: 10 })).toMatchObject({ dmgToOpp: 0, dmgToSelf: 0 });
  });
});

describe("向きによるダメージ無効・振り直し", () => {
  it("向きの予約を立てる", () => {
    expect(run([{ type: "MOD_NULLIFY_DAMAGE_ON_FACE_右,左", value: 0 }]).mover.nextDamageNullifyFaces).toEqual(["右", "左"]);
  });
  it("振り直し回数は上書き（「2回」が3回にならない）", () => {
    expect(run([{ type: "SPECIAL_REROLL_CHARA", value: 2 }]).mover.rerollChara).toBe(2);
    const p = player({ rerollChara: 1 });
    run([{ type: "SPECIAL_REROLL_CHARA", value: 1 }], { mover: p });
    expect(p.rerollChara).toBe(1);
  });
  it("アプリで表現しない効果でもキューは止まらない", () => {
    const c = run([{ type: "SPECIAL_SWAP_CHIP", value: 0 }, { type: "SPECIAL_REROLL_ENEMY_ENE", value: 1 }, { type: "SPECIAL_CHOOSE_ENEMY_MOVE", value: 0 }, { type: "DAMAGE_EXTRA", value: 5 }]);
    expect(c.dmgToOpp).toBe(15);
  });
});
