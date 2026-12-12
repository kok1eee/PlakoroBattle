import { describe, expect, it } from "vitest";
import { applyEvolution, evolutionStatDiff, evolutionSucceeds, evolutionTarget } from "../src/rules/evolution";
import { runEffectQueue, type EffectHost } from "../src/rules/effects";
import type { Character, EffectCtx, Move, Player } from "../src/types";

const chara = (o: Partial<Character> = {}): Character => ({
  id: "a1",
  name: "フシギダネ",
  type: "くさ",
  weakness: "ほのお",
  weaknessDamage: 20,
  hp: 120,
  imageUrl: "",
  moves: [],
  stage: 1,
  evolvesTo: "a2",
  energyDice: 3,
  ...o,
});

const player = (o: Partial<Player> = {}): Player => ({
  name: "p",
  character: chara(),
  moveIds: ["m1"],
  locked: false,
  hp: 120,
  maxHp: 120,
  lastMoveId: null,
  incomingDamageMod: 0,
  incomingDamageNullify: null,
  diceMod: 0,
  diceModBadges: [],
  bannedMoveIds: [],
  bannedMoveSourceName: "",
  committedBannedMoveIds: [],
  committedBannedMoveSourceName: "",
  charaDiceBlocked: false,
  fixCharaDice: null,
  lastMoveFailed: false,
  committedLastMoveId: null,
  committedLastMoveFailed: false,
  energyDice: 3,
  nextMoveFailFaces: [],
  incomingDamageNullifyMax: null,
  nextDamageNullifyFaces: [],
  rerollChara: 0,
  tookDamageLastOpponentTurn: false,
  ...o,
});

const move = (o: Partial<Move> = {}): Move => ({
  id: "m1",
  chara_name: "フシギダネ",
  name: "進化チャンス！",
  type: "くさ",
  cost: [],
  baseDamage: 0,
  effect: "",
  effectType: "SPECIAL_EVOLUTION",
  effectValue: 30,
  chara: [],
  ...o,
});

describe("進化サイコロ", () => {
  it("6 面中 4 面が成功", () => {
    expect([1, 2, 3, 4].map(evolutionSucceeds)).toEqual([true, true, true, true]);
    expect([5, 6].map(evolutionSucceeds)).toEqual([false, false]);
  });
  it("範囲外は失敗", () => {
    expect(evolutionSucceeds(0)).toBe(false);
    expect(evolutionSucceeds(7)).toBe(false);
  });
});

describe("進化の適用", () => {
  const next = chara({ id: "a2", name: "フシギソウ", hp: 150, stage: 2, evolvesTo: "a3", energyDice: 4 });

  it("HP 上限は進化先のカード値、現在 HP は +30（上限で頭打ち）", () => {
    const p = player();
    expect(applyEvolution(p, { from: chara(), to: next, hpBonus: 30 })).toEqual({ hp: 150, maxHp: 150, energyDice: 4 });
    expect(p.character?.name).toBe("フシギソウ");
  });
  it("HP が減っていても +30 だけ回復する", () => {
    const p = player({ hp: 40 });
    expect(applyEvolution(p, { from: chara(), to: next, hpBonus: 30 })).toMatchObject({ hp: 70, maxHp: 150 });
  });
  it("+30 が上限を超えたら上限で止まる", () => {
    const p = player({ hp: 140, maxHp: 150 });
    expect(applyEvolution(p, { from: chara(), to: next, hpBonus: 30 }).hp).toBe(150);
  });
  it("進化先にエネコロ数が無ければ据え置き", () => {
    const p = player({ energyDice: 4 });
    applyEvolution(p, { from: chara(), to: chara({ id: "a2", hp: 150, energyDice: undefined }), hpBonus: 30 });
    expect(p.energyDice).toBe(4);
  });
  it("進化前のワザは使えなくなる", () => {
    const p = player();
    applyEvolution(p, { from: chara(), to: next, hpBonus: 30 });
    expect(p.moveIds).toEqual([]);
  });
});

describe("進化できるかの判定", () => {
  const byId = new Map([
    ["a1", chara()],
    ["a2", chara({ id: "a2", name: "フシギソウ", stage: 2, evolvesTo: "a3" })],
  ]);
  it("進化先がいれば返す", () => expect(evolutionTarget(chara(), byId, 30)?.to.name).toBe("フシギソウ"));
  it("進化先が無ければ null", () => expect(evolutionTarget(chara({ evolvesTo: null }), byId, 30)).toBeNull());
  it("進化先 id がデータに無ければ null", () => expect(evolutionTarget(chara({ evolvesTo: "zzz" }), byId, 30)).toBeNull());
  it("キャラ未選択は null", () => expect(evolutionTarget(null, byId, 30)).toBeNull());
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
  const c: EffectCtx = { moverKey: "a", mover: player(), oppKey: "b", opp: player(), mv: move(), dmgToOpp: 0, dmgToSelf: 0, ...ctx };
  let done = false;
  runEffectQueue(host, queue, 0, c, () => (done = true));
  expect(done).toBe(true);
  return c;
};

describe("進化と妨害の効果", () => {
  it("進化チャンス！は効果キューで何もしない（キャラコロ効果は続く）", () => {
    const c = run([{ type: "SPECIAL_EVOLUTION", value: 30 }, { type: "DAMAGE_EXTRA", value: 35 }]);
    expect(c.dmgToOpp).toBe(35);
  });
  it("進化チャンス！のキャラコロ効果は「もう 1 回自分の番」を立てる", () => {
    const c = run([{ type: "SPECIAL_EVOLUTION", value: 30 }, { type: "SPECIAL_EXTRA_TURN", value: 1 }]);
    expect(c.extraTurn).toBe(true);
  });
  it("相手の妨害効果は自分の番を追加しない", () => {
    const c = run([{ type: "SPECIAL_FAIL_ON_OPPONENT_CHARA_逆,下", value: 0 }]);
    expect(c.extraTurn).toBeUndefined();
  });
  it("相手の出目でワザを失敗させる効果は、相手側に予約される", () => {
    const c = run([{ type: "SPECIAL_FAIL_ON_OPPONENT_CHARA_逆,下", value: 0 }]);
    expect(c.opp.nextMoveFailFaces).toEqual(["逆", "下"]);
    expect(c.mover.nextMoveFailFaces).toEqual([]);
  });
});

describe("進化の演出に出す能力差", () => {
  it("HP 増加分とエネコロの変化を返す", () => {
    expect(evolutionStatDiff({ hp: 100, energyDice: 3 }, { hp: 130, energyDice: 4 }))
      .toEqual({ hpGain: 30, energyFrom: 3, energyTo: 4 });
  });
  it("変化が無いときは 0 と同値になる", () => {
    expect(evolutionStatDiff({ hp: 120, energyDice: 3 }, { hp: 120, energyDice: 3 }))
      .toEqual({ hpGain: 0, energyFrom: 3, energyTo: 3 });
  });
});

describe("実データの進化", () => {
  it("たね 3 体だけが進化先を持ち、進化先の id が実在する", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const { CHARACTERS } = load(raw as never);
    const byId = new Map(CHARACTERS.map((c) => [c.id, c]));
    const withEvolution = CHARACTERS.filter((c) => c.evolvesTo);
    expect(withEvolution.map((c) => c.id).sort()).toEqual(["STC01-001", "STC01-002", "STC02-001", "STC02-002", "STC03-001", "STC03-002"]);
    for (const c of withEvolution) expect(byId.has(c.evolvesTo!)).toBe(true);
  });
  it("進化セットのカードは HP とエネコロ数が段階的に増える", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const byId = new Map(load(raw as never).CHARACTERS.map((c) => [c.id, c]));
    expect([1, 2, 3].map((i) => byId.get(`STC01-00${i}`)!.hp)).toEqual([120, 150, 180]);
    expect([1, 2, 3].map((i) => byId.get(`STC01-00${i}`)!.energyDice)).toEqual([3, 4, 5]);
  });
  it("進化チャンス！はエネコロを使わず SPECIAL_EVOLUTION を持つ", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const moves = Object.values(load(raw as never).MOVES);
    const evo = moves.filter((m) => m.effectType === "SPECIAL_EVOLUTION");
    expect(evo).toHaveLength(6);
    for (const m of evo) expect(m.cost).toEqual([]);
  });
});
