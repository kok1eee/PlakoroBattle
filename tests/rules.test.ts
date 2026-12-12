import { describe, expect, it } from "vitest";
import { load, rawData } from "../src/data";
import { addWeakness, computeDisplayDamage, resolveDamage } from "../src/rules/damage";
import { charaDiceOrientationAllowed, isCharaColorConditionMet } from "../src/rules/dice";
import { runEffectQueue, type EffectHost } from "../src/rules/effects";
import type { EffectCtx, Move, Player } from "../src/types";

const player = (o: Partial<Player> = {}): Player => ({
  name: "p", character: { id: "c", name: "c", type: "くさ", weakness: "ほのお", weaknessDamage: 20, hp: 100, imageUrl: "", moves: [] },
  moveIds: [], locked: false, hp: 100, maxHp: 100, lastMoveId: null, incomingDamageMod: 0, incomingDamageNullify: null,
  diceMod: 0, diceModBadges: [], bannedMoveIds: [], bannedMoveSourceName: "", committedBannedMoveIds: [],
  committedBannedMoveSourceName: "", charaDiceBlocked: false, fixCharaDice: null, lastMoveFailed: false,
  committedLastMoveId: null, committedLastMoveFailed: false, energyDice: 3, nextMoveFailFaces: [], incomingDamageNullifyMax: null, nextDamageNullifyFaces: [], rerollChara: 0, tookDamageLastOpponentTurn: false, ...o,
});
const move = (o: Partial<Move> = {}): Move => ({
  id: "m", chara_name: "c", name: "m", type: "ほのお", cost: [], baseDamage: 50, effect: "", effectType: "", effectValue: 0, chara: [], ...o,
});
const MOVES: Record<string, Move> = { prev: move({ id: "prev", baseDamage: 30 }) };

describe("damage", () => {
  it("弱点は raw に含めず、表示だけ +20 する", () => {
    expect(computeDisplayDamage(move(), player(), MOVES)).toMatchObject({ raw: 50, display: 70, weak: true, mode: "weak" });
  });
  it("弱点 +20 は合算後に一度だけ足す", () => {
    const mv = move();
    const target = player();
    expect(addWeakness(50, mv, target, false)).toBe(70);
    expect(addWeakness(0, mv, target, false)).toBe(0); // ダメージの無いワザは弱点タイプでも 0 のまま
    expect(addWeakness(10, mv, target, false)).toBe(30); // 基本 0 でもキャラコロ効果で 10 入れば弱点が付く
    expect(addWeakness(70, mv, target, true)).toBe(70); // 失敗時は足さない
    expect(addWeakness(50, move({ effectType: "SPECIAL_IGNORE_WEAKNESS" }), target, false)).toBe(50);
  });
  it("ダメージ 0 のワザは、弱点タイプでも表示が 0 で弱点扱いにしない", () => {
    expect(computeDisplayDamage(move({ baseDamage: 0 }), player(), MOVES)).toMatchObject({ display: 0, raw: 0, weak: false, mode: "normal" });
  });
  it("弱点 +20 を足してから軽減を引く（wiki: 30 + 20 - 40 = 10）", () => {
    const target = player({ incomingDamageMod: -40 });
    expect(resolveDamage(20 + 10, move({ baseDamage: 20 }), target, false)).toBe(10);
    expect(computeDisplayDamage(move({ baseDamage: 30 }), target, MOVES)).toMatchObject({ display: 10, raw: 30, mode: "down" });
    expect(resolveDamage(30, move({ type: "みず" }), target, false)).toBe(0); // 弱点でなければ 30 - 40 で 0
  });
  it("「ダメージを受けない」が付いていれば、弱点も付かず 0", () => {
    expect(resolveDamage(50, move(), player({ incomingDamageNullify: 0 }), false)).toBe(0);
  });
  it("失敗したワザ・キャラコロ効果で失敗になったワザは 0（弱点も付かない）", () => {
    expect(resolveDamage(50, move(), player(), true)).toBe(0);
    expect(resolveDamage(0, move(), player(), false)).toBe(0);
  });
  it("「N 以下なら無効」は弱点と軽減を入れた最終値で判定する", () => {
    expect(resolveDamage(20, move(), player({ incomingDamageNullifyMax: 40 }), false)).toBe(0); // 20 + 20 = 40
    expect(resolveDamage(30, move(), player({ incomingDamageNullifyMax: 40 }), false)).toBe(50);
  });
  it("弱点なしタイプは据え置き", () => expect(computeDisplayDamage(move({ type: "みず" }), player(), MOVES).raw).toBe(50));
  it("SPECIAL_IGNORE_WEAKNESS", () => expect(computeDisplayDamage(move({ effectType: "SPECIAL_IGNORE_WEAKNESS" }), player(), MOVES).raw).toBe(50));
  it("軽減と下限0", () => {
    const r = computeDisplayDamage(move({ type: "みず" }), player({ incomingDamageMod: -80 }), MOVES);
    expect(r).toMatchObject({ display: 0, mode: "down" });
  });
  it("無効化", () => expect(computeDisplayDamage(move(), player({ incomingDamageNullify: 0 }), MOVES)).toMatchObject({ display: 0 }));
  it("コピー", () => {
    const r = computeDisplayDamage(move({ type: "みず", baseDamage: 0, effectType: "DAMAGE_COPY_LAST", effectValue: 2 }), player({ lastMoveId: "prev" }), MOVES);
    expect(r.raw).toBe(60);
  });
});

describe("dice", () => {
  it("固定コロ: value=1 は含む、それ以外は含まない側", () => {
    const fix = { value: 1, orientations: ["立"] };
    expect(charaDiceOrientationAllowed(["立", "上"], fix)).toBe(true);
    expect(charaDiceOrientationAllowed(["上"], fix)).toBe(false);
    expect(charaDiceOrientationAllowed(["上"], { value: 0, orientations: ["立"] })).toBe(true);
    expect(charaDiceOrientationAllowed(["立"], { value: 0, orientations: ["立"] })).toBe(false);
  });
  it("色条件", () => {
    const owner = player({ hp: 40, committedLastMoveId: "7", committedLastMoveFailed: false });
    const foe = player({ committedLastMoveFailed: true });
    expect(isCharaColorConditionMet("DAMAGE_EXTRA_40HP_LOW", owner, foe)).toBe(true);
    expect(isCharaColorConditionMet("DAMAGE_EXTRA_30HP_LOW", owner, foe)).toBe(false);
    expect(isCharaColorConditionMet("DAMAGE_EXTRA_DICE_MISS_ENEMY", owner, foe)).toBe(true);
    expect(isCharaColorConditionMet("DAMAGE_EXTRA_DICE_SUCCESS_SELF_7", owner, foe)).toBe(true);
    expect(isCharaColorConditionMet("DAMAGE_EXTRA_DICE_SUCCESS_SELF_8", owner, foe)).toBe(false);
  });
});

const fakeHost = (n: number): EffectHost => ({
  diceNumber: (_m, _x, _c, cb) => cb(n),
  charaDiceCount: (_n, _v, _c, cb) => cb(n),
  charaDiceRepeat: (_v, _c, cb) => cb(n),
  bindWaza: (_k, _c, _x, cb) => cb(["a"]),
  eneCount: (_v, _c, cb) => cb(n),
  charaDiceEnemyManual: (_o, _v, _c, cb) => cb(n > 0),
  charaDiceComboEnemy: (_n, _o, _v, _c, cb) => cb(n),
  charaDiceSelect: (o, _v, _c, _w, cb) => cb(o[0]),
  eneTypeCount: (_t, _v, _c, cb) => cb(2),
});
const run = (queue: { type: string; value: number }[], ctx: Partial<EffectCtx> = {}, n = 2) => {
  const c: EffectCtx = { moverKey: "a", mover: player(), oppKey: "b", opp: player(), mv: move(), dmgToOpp: 10, dmgToSelf: 0, ...ctx };
  let finished = false;
  runEffectQueue(fakeHost(n), queue, 0, c, () => (finished = true));
  expect(finished).toBe(true);
  return c;
};

describe("effects", () => {
  it("DAMAGE_EXTRA / SELF / MULTIPLY は順に適用", () => {
    const c = run([{ type: "DAMAGE_EXTRA", value: 10 }, { type: "DAMAGE_MULTIPLY", value: 2 }, { type: "DAMAGE_SELF", value: 5 }]);
    expect(c.dmgToOpp).toBe(40);
    expect(c.dmgToSelf).toBe(5);
  });
  it("HP_LOW は境界を含む", () => {
    expect(run([{ type: "DAMAGE_EXTRA_40HP_LOW", value: 30 }], { mover: player({ hp: 40 }) }).dmgToOpp).toBe(40);
    expect(run([{ type: "DAMAGE_EXTRA_40HP_LOW", value: 30 }], { mover: player({ hp: 41 }) }).dmgToOpp).toBe(10);
  });
  it("プロンプト系はホスト応答 × value", () => {
    expect(run([{ type: "DAMAGE_EXTRA_3CHARADICE", value: 10 }], {}, 3).dmgToOpp).toBe(40);
    expect(run([{ type: "DAMAGE_BY_ENEMY_3DICE", value: 10 }], {}, 2).dmgToOpp).toBe(30);
  });
  it("軽減・無効化・コロ固定", () => {
    const c = run([{ type: "MOD_REDUCE_TAKEN", value: -20 }, { type: "FIX_CHARADICE_ENEMY_立,逆", value: 1 }, { type: "MOD_DICE_STEAL", value: 1 }]);
    expect(c.mover.incomingDamageMod).toBe(-20);
    expect(c.opp.fixCharaDice).toEqual({ value: 1, orientations: ["立", "逆"] });
    expect(c.opp.diceMod).toBe(-1);
    expect(c.mover.diceMod).toBe(1);
  });
  it("未知の効果は無視して完了", () => expect(run([{ type: "UNKNOWN", value: 1 }]).dmgToOpp).toBe(10));
});

describe("data", () => {
  const { MOVES: M, CHARACTERS: C } = load(rawData);
  it("件数", () => {
    expect(C).toHaveLength(29);
    expect(Object.keys(M)).toHaveLength(242);
  });
  it("図鑑との照合で直した値を固定する", () => {
    // 2026-12 に plakoro-dex.com と突き合わせて修正した 3 件 + 追加 1 件
    expect(M["EBW01-053"].baseDamage).toBe(0);
    expect(M["STW05-007"].chara[0]).toMatchObject({ type: "DAMAGE_EXTRA", value: 10 });
    expect(M["EBW01-057"].chara[0]).toMatchObject({ type: "DAMAGE_EXTRA_CHARADICE_ENEMY_下,逆,右,左", orientations: ["下", "逆", "右", "左"] });
    expect(M["PRW01-5-08"]).toMatchObject({ chara_name: "イーブイ", name: "ねころぶ", type: "無色", baseDamage: 0, cost: ["無色", "無色"] });
    expect(M["PRW01-5-08"].chara[0]).toMatchObject({ type: "DAMAGE_SELF", value: -20 });
  });
  it("全ワザに持ち主キャラがいる", () => {
    const names = new Set(C.map((c) => c.name));
    for (const m of Object.values(M)) expect(names.has(m.chara_name), m.id).toBe(true);
  });
  it("未知の効果タイプが無い（ハンドラに対応）", () => {
    const ok = /^(DAMAGE_|MOD_|SPECIAL_|FIX_CHARADICE_)/;
    for (const m of Object.values(M)) for (const t of [m.effectType, ...m.chara.map((c) => c.type)]) if (t) expect(t, m.id).toMatch(ok);
  });
});
