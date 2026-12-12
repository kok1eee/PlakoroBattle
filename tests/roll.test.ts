import { describe, expect, it } from "vitest";
import raw from "../data/plakoro-data.json";
import { load } from "../src/data";
import { FULL_CUSTOM, dieForDeck, payable, successProbability } from "../src/rules/energy";
import { mulberry32, seedFromQuery } from "../src/rules/rng";
import {
  ORIENTATIONS,
  REPEAT_CAP,
  charaRollCount,
  countEnergy,
  describeRoll,
  energyRollCount,
  extraEneType,
  judgeTurn,
  mostCommonEnergy,
  rerollCharaDice,
  rollEnergyFace,
  rollEvolution,
  rollOrientation,
  rollRepeat,
  rollTurn,
} from "../src/rules/roll";
import type { CharaEffect } from "../src/types";
import { makeChara as chara, makeMove as move, makePlayer as player } from "./fixtures";

const ce = (orientations: string[], type = "DAMAGE_EXTRA", value = 10, text = "x"): CharaEffect => ({
  orientations, type, value, text,
});

const roll = (o: Partial<{ chara: string[]; charaFixed: boolean; energy: string[][]; evolution: boolean | null }> = {}) => ({
  chara: [] as string[], charaFixed: false, energy: [] as string[][], evolution: null as boolean | null, ...o,
});

/** k 番目の面を出す乱数（0=立/オス 1=上/メス 2=下/○ 3=右/○ 4=左/□ 5=逆/□） */
const f = (k: number) => (k + 0.5) / 6;
const seq = (xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("シード付き乱数", () => {
  it("mulberry32: 同じシードで同じ並び、範囲は [0,1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 10 }, () => a());
    expect(xs).toEqual(Array.from({ length: 10 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    const c = mulberry32(43);
    expect(xs).not.toEqual(Array.from({ length: 10 }, () => c()));
  });

  it("seedFromQuery: ?seed=42 を読み、無効は null", () => {
    expect(seedFromQuery("?seed=42")).toBe(42);
    expect(seedFromQuery("")).toBeNull();
    expect(seedFromQuery("?seed=abc")).toBeNull();
    expect(seedFromQuery("?seed=1.5")).toBeNull();
  });
});

describe("コロの出目", () => {
  it("向き 6 種・□は 2 個・進化は 4/6", () => {
    ORIENTATIONS.forEach((o, i) => expect(rollOrientation(() => f(i))).toBe(o));
    const die = FULL_CUSTOM("くさ");
    expect(rollEnergyFace(die, () => f(4))).toEqual(["くさ", "くさ"]);
    expect(rollEnergyFace(die, () => f(1))).toEqual(["あく"]);
    [0, 1, 2, 3].forEach((k) => expect(rollEvolution(() => f(k))).toBe(true));
    [4, 5].forEach((k) => expect(rollEvolution(() => f(k))).toBe(false));
  });

  it("energyRollCount: 先攻初回 2、通常 3、増減、進化チャンスは 0", () => {
    const mv = move({ cost: ["くさ"] });
    expect(energyRollCount(mv, player({ energyDice: 3 }), true)).toBe(2);
    expect(energyRollCount(mv, player({ energyDice: 3 }), false)).toBe(3);
    expect(energyRollCount(mv, player({ energyDice: 3, diceMod: -1 }), false)).toBe(2);
    expect(energyRollCount(mv, player({ energyDice: 3, diceMod: -5 }), false)).toBe(0);
    expect(energyRollCount(move({ effectType: "SPECIAL_EVOLUTION" }), player({ energyDice: 3 }), false)).toBe(0);
  });

  it("charaRollCount: 通常 1、合計 N 回は N、振れないは 0", () => {
    expect(charaRollCount(move({ chara: [ce(["立"])] }), player())).toBe(1);
    expect(charaRollCount(move({ chara: [ce(["立", "左", "右"], "DAMAGE_EXTRA_3CHARADICE", 30)] }), player())).toBe(3);
    expect(charaRollCount(move({ chara: [ce(["立"])] }), player({ charaDiceBlocked: true }))).toBe(0);
  });

  it("fixedOrientation: 除外の向き（value が 1 以外）は、それ以外から選ぶ", () => {
    const mv = move({ chara: [ce(["立"])] });
    for (let seed = 1; seed <= 20; seed++) {
      const r = rollTurn({
        mv,
        mover: player({ fixCharaDice: { value: 2, orientations: ["立", "上", "下", "右", "左"] } }),
        isFirstTurn: false,
        die: FULL_CUSTOM("くさ"),
        rng: mulberry32(seed),
      });
      expect(r.chara).toEqual(["逆"]);
      expect(r.charaFixed).toBe(true);
    }
  });

  it("rollTurn: 向きが固定されていれば全部その向き", () => {
    const r = rollTurn({
      mv: move({ chara: [ce(["立"])] }),
      mover: player({ fixCharaDice: { value: 1, orientations: ["逆"] } }),
      isFirstTurn: false,
      die: FULL_CUSTOM("くさ"),
      rng: mulberry32(1),
    });
    expect(r.chara).toEqual(["逆"]);
    expect(r.charaFixed).toBe(true);
  });
});

describe("判定", () => {
  it("エネ不足は失敗", () => {
    const j = judgeTurn({
      mv: move({ cost: ["くさ", "くさ"] }),
      mover: player(),
      opp: player(),
      roll: roll({ chara: ["立"], energy: [["あく"]] }),
    });
    expect(j.kind).toBe("fail");
    expect(j.failReason).toBe("energy");
  });

  it("相手の失敗の向きは、2 回目以降でも失敗", () => {
    const mv = move({ cost: [], chara: [ce(["立", "左", "右"], "DAMAGE_EXTRA_3CHARADICE", 30)] });
    const mover = player({ nextMoveFailFaces: ["下"] });
    const j = judgeTurn({ mv, mover, opp: player(), roll: roll({ chara: ["立", "下", "左"] }) });
    expect(j.kind).toBe("fail");
    expect(j.failReason).toBe("face");
    expect(j.failFace).toBe("下");
    const ok = judgeTurn({ mv, mover, opp: player(), roll: roll({ chara: ["立", "上", "左"] }) });
    expect(ok.kind).not.toBe("fail");
  });

  it("向きに合うキャラコロ効果を選ぶ", () => {
    const mv = move({ cost: [], chara: [ce(["立"], "DAMAGE_EXTRA", 10)] });
    const hit = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["立"] }) });
    expect(hit.kind).toBe("chara");
    expect(hit.ce?.type).toBe("DAMAGE_EXTRA");
    const miss = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["上"] }) });
    expect(miss.kind).toBe("success");
    expect(miss.ce).toBeNull();
  });

  it("エネ不足と失敗の向きが同時なら、エネ不足を先に出す", () => {
    const mv = move({ cost: ["くさ"], chara: [ce(["立"], "DAMAGE_EXTRA", 10)] });
    const j = judgeTurn({
      mv,
      mover: player({ nextMoveFailFaces: ["立"] }),
      opp: player(),
      roll: roll({ chara: ["立"], energy: [["あく"]] }),
    });
    expect(j.kind).toBe("fail");
    expect(j.failReason).toBe("energy");
    expect(j.failFace).toBeNull();
  });

  it("3 回振るワザでも、3 個目の向きで失敗・ダメージ無効になる", () => {
    const mv = move({ cost: [], chara: [ce(["立", "左", "右"], "DAMAGE_EXTRA_3CHARADICE", 30)] });
    const fail = judgeTurn({
      mv,
      mover: player({ nextMoveFailFaces: ["下"] }),
      opp: player(),
      roll: roll({ chara: ["立", "左", "下"] }),
    });
    expect(fail.failReason).toBe("face");
    expect(fail.failFace).toBe("下");
    const nulled = judgeTurn({
      mv,
      mover: player(),
      opp: player({ nextDamageNullifyFaces: ["逆"] }),
      roll: roll({ chara: ["立", "左", "逆"] }),
    });
    expect(nulled.kind).toBe("chara");
    expect(nulled.noDamage).toBe(true);
    expect(nulled.nullFace).toBe("逆");
  });

  it("ダメージ無効はワザ失敗にせず、効果は残す", () => {
    const mv = move({ cost: [], chara: [ce(["立"], "DAMAGE_EXTRA", 10)] });
    const j = judgeTurn({
      mv,
      mover: player(),
      opp: player({ nextDamageNullifyFaces: ["右"] }),
      roll: roll({ chara: ["立", "右"] }),
    });
    expect(j.kind).toBe("chara");
    expect(j.noDamage).toBe(true);
    expect(j.nullFace).toBe("右");
    expect(j.ce?.type).toBe("DAMAGE_EXTRA");
  });

  it("進化サイコロ成功で evolution、失敗とキャラコロ成功で success", () => {
    const mv = move({ effectType: "SPECIAL_EVOLUTION", cost: [], chara: [ce(["立"], "SPECIAL_EXTRA_TURN", 1)] });
    const evo = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["立"], evolution: true }) });
    expect(evo.kind).toBe("evolution");
    expect(evo.ce?.type).toBe("SPECIAL_EXTRA_TURN");
    const noEvo = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["立"], evolution: false }) });
    expect(noEvo.kind).toBe("success");
    expect(noEvo.ce?.type).toBe("SPECIAL_EXTRA_TURN");
    const noCe = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["上"], evolution: true }) });
    expect(noCe.kind).toBe("evolution");
    expect(noCe.ce).toBeNull();
  });

  it("複数回振るワザは合った数を数える", () => {
    const mv = move({ cost: [], chara: [ce(["立", "左", "右"], "DAMAGE_EXTRA_3CHARADICE", 30)] });
    const j = judgeTurn({ mv, mover: player(), opp: player(), roll: roll({ chara: ["立", "上", "左"] }) });
    expect(j.charaHits).toBe(2);
  });

  it("mover / opp を書き換えない", () => {
    const mover = player({ nextMoveFailFaces: ["下"] });
    const opp = player({ nextDamageNullifyFaces: ["右"] });
    const before = JSON.stringify([mover, opp]);
    judgeTurn({ mv: move({ cost: [], chara: [ce(["立"])] }), mover, opp, roll: roll({ chara: ["立", "右"] }) });
    expect(JSON.stringify([mover, opp])).toBe(before);
  });

  it("キャラコロを振れない進化チャンスは進化サイコロだけ", () => {
    const mv = move({ effectType: "SPECIAL_EVOLUTION", cost: [], chara: [ce(["立"], "SPECIAL_EXTRA_TURN", 1)] });
    const mover = player({ charaDiceBlocked: true });
    const j = judgeTurn({ mv, mover, opp: player(), roll: roll({ evolution: true }) });
    expect(j.kind).toBe("evolution");
    expect(j.ce).toBeNull();
    const fail = judgeTurn({ mv, mover, opp: player(), roll: roll({ evolution: false }) });
    expect(fail.kind).toBe("success");
    expect(fail.ce).toBeNull();
  });
});

describe("エネルギーの数え方", () => {
  it("countEnergy / mostCommonEnergy は□を 2 個と数える", () => {
    const energy = [["くさ"], ["くさ", "くさ"], ["あく"]];
    expect(countEnergy(energy, "くさ")).toBe(3);
    expect(mostCommonEnergy(energy)).toEqual({ type: "くさ", count: 3 });
    expect(mostCommonEnergy([])).toEqual({ type: null, count: 0 });
  });

  it("extraEneType: 効果文からタイプを読む（実データ 3 枚）", () => {
    const { MOVES } = load(raw as never);
    expect(extraEneType(MOVES["STW02-005"])).toBe("ほのお");
    expect(extraEneType(MOVES["EVW01-024"])).toBe("ほのお");
    expect(extraEneType(MOVES["TBW02-019"])).toBe("かみなり");
  });
});

describe("くり返しと振り直し", () => {
  it("rollRepeat: 外れるまで振り、妨害の向きで止まる", () => {
    const r = rollRepeat(["立", "上"], null, [], seq([f(0), f(1), f(2)]), REPEAT_CAP);
    expect(r).toEqual({ faces: ["立", "上", "下"], successes: 2, stoppedByFail: false, nullified: false });
    const stopped = rollRepeat(["立", "上"], null, ["下"], seq([f(0), f(2)]), REPEAT_CAP);
    expect(stopped).toEqual({ faces: ["立", "下"], successes: 1, stoppedByFail: true, nullified: false });
    const fixed = rollRepeat(["立"], "立", [], seq([f(5)]), 3);
    expect(fixed).toEqual({ faces: ["立", "立", "立"], successes: 3, stoppedByFail: false, nullified: false });
    // 上限（REPEAT_CAP）で必ず止まる
    const capped = rollRepeat(["立"], "立", [], seq([f(5)]), REPEAT_CAP);
    expect(capped.faces).toHaveLength(REPEAT_CAP);
    expect(capped.successes).toBe(REPEAT_CAP);
  });

  it("rollRepeat: 続きでダメージ無効の向きが出たら nullified（止めはしない）", () => {
    const hit = rollRepeat(["立", "上"], null, [], seq([f(0), f(1), f(2)]), REPEAT_CAP, ["上"]);
    expect(hit).toEqual({ faces: ["立", "上", "下"], successes: 2, stoppedByFail: false, nullified: true });
    const miss = rollRepeat(["立", "上"], null, [], seq([f(0), f(2)]), REPEAT_CAP, ["右"]);
    expect(miss.nullified).toBe(false);
  });

  it("rerollCharaDice: キャラコロだけ振り直す", () => {
    const r = rerollCharaDice(
      { chara: ["立"], charaFixed: false, energy: [["くさ"]], evolution: null },
      move({ chara: [ce(["立"])] }),
      player(),
      () => f(3),
    );
    expect(r.chara).toEqual(["右"]);
    expect(r.energy).toEqual([["くさ"]]);
    expect(r.evolution).toBeNull();
  });
});

describe("実データと統計", () => {
  it("全ワザ × 5 シードで rollTurn → judgeTurn が落ちない", () => {
    const { MOVES } = load(raw as never);
    const kinds = new Set(["success", "chara", "fail", "evolution"]);
    for (const mv of Object.values(MOVES)) {
      const die = dieForDeck([mv.cost]);
      for (let seed = 1; seed <= 5; seed++) {
        const r = rollTurn({ mv, mover: player({ energyDice: 3 }), isFirstTurn: false, die, rng: mulberry32(seed) });
        const j = judgeTurn({ mv, mover: player({ energyDice: 3 }), opp: player(), roll: r });
        expect(kinds.has(j.kind)).toBe(true);
      }
    }
  });

  it("成功率が successProbability と統計的に合う", () => {
    const die = FULL_CUSTOM("くさ");
    const cost = ["くさ", "くさ", "くさ"];
    const rng = mulberry32(1);
    const total = 20000;
    let ok = 0;
    for (let i = 0; i < total; i++) {
      const energy = Array.from({ length: 3 }, () => rollEnergyFace(die, rng)).flat();
      if (payable(cost, energy)) ok++;
    }
    expect(Math.abs(ok / total - successProbability(cost, die, 3))).toBeLessThan(0.02);
  });
});

describe("出目の読み上げ文", () => {
  it("キャラコロ・エネコロ・進化サイコロを 1 文にする（□の面は 2 個と読む）", () => {
    expect(describeRoll({ chara: ["立"], charaFixed: false, energy: [["くさ"], ["ほのお", "ほのお"], ["あく"]], evolution: null }))
      .toBe("キャラコロ 立。エネコロ くさ、ほのお 2 個、あく");
  });

  it("複数回振ったキャラコロは全部読む。進化チャンス！はエネコロが無い", () => {
    expect(describeRoll({ chara: ["立", "下", "逆"], charaFixed: false, energy: [["かみなり"]], evolution: null }))
      .toBe("キャラコロ 立、下、逆。エネコロ かみなり");
    expect(describeRoll({ chara: ["右"], charaFixed: false, energy: [], evolution: true })).toBe("キャラコロ 右。進化サイコロ 成功");
    expect(describeRoll({ chara: [], charaFixed: false, energy: [], evolution: false })).toBe("進化サイコロ はずれ");
  });
});
