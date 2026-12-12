import { describe, expect, it } from "vitest";
import { successProbability, dieForMove } from "../scripts/simulate";
import { dieForDeck, FULL_CUSTOM } from "../src/rules/energy";
import type { Move } from "../src/types";

const move = (cost: string[], type = "くさ"): Move => ({
  id: "m", chara_name: "c", name: "m", type, cost, baseDamage: 0, effect: "", effectType: "", effectValue: 0, chara: [],
});

describe("成功率が wiki の表と一致する", () => {
  // 出典: https://w.atwiki.jp/purakoro/pages/215.html
  // 前提: 5 面同一エネルギーのフルカスタム
  const die = FULL_CUSTOM("くさ");

  it("4 個で 草3 = 94.2%", () => {
    expect(successProbability(["くさ", "くさ", "くさ"], die, 4)).toBeCloseTo(0.942, 3);
  });
  it("4 個で 草4 = 80.3%", () => {
    expect(successProbability(["くさ", "くさ", "くさ", "くさ"], die, 4)).toBeCloseTo(0.803, 3);
  });
  it("4 個で 草5 = 55.6%", () => {
    expect(successProbability(new Array(5).fill("くさ"), die, 4)).toBeCloseTo(0.556, 3);
  });
  it("5 個で 草5 = 80.8%", () => {
    expect(successProbability(new Array(5).fill("くさ"), die, 5)).toBeCloseTo(0.808, 3);
  });
  it("5 個で 草6 = 59.2%", () => {
    expect(successProbability(new Array(6).fill("くさ"), die, 5)).toBeCloseTo(0.592, 3);
  });
  it("5 個で ほのお8 = 13.8%（ブラストバーン）", () => {
    expect(successProbability(new Array(8).fill("ほのお"), FULL_CUSTOM("ほのお"), 5)).toBeCloseTo(0.138, 3);
  });
  it("5 個で 無色7 = 53.9%（無色はどのエネルギーでも数える）", () => {
    expect(successProbability(new Array(7).fill("無色"), die, 5)).toBeCloseTo(0.539, 3);
  });
});

describe("境界", () => {
  const die = FULL_CUSTOM("くさ");
  it("コストが空なら常に成功", () => {
    expect(successProbability([], die, 0)).toBe(1);
    expect(successProbability([], die, 3)).toBe(1);
  });
  it("n=0 でコストがあれば失敗", () => {
    expect(successProbability(["くさ"], die, 0)).toBe(0);
  });
  it("色が違えば 0", () => {
    expect(successProbability(["ほのお"], die, 5)).toBe(0);
  });
});

describe("カードから確率を引ける", () => {
  it("タイプに合わせたダイを使う", () => {
    const d = dieForMove(move(["みず"], "みず"));
    expect(d.male).toBe("みず");
    expect(successProbability(["みず"], d, 1)).toBeCloseTo(5 / 6, 6);
  });
});

describe("おすすめ構成", () => {
  it("単色デッキはフルカスタムになる", () => {
    const d = dieForDeck([["くさ"], ["くさ", "くさ"], ["くさ", "くさ", "くさ"]]);
    expect(d).toEqual(FULL_CUSTOM("くさ"));
  });
  it("多色デッキでも、4 枚すべてを払える構成になる", () => {
    const deck = [["みず", "みず", "かくとう"], ["みず", "みず"], ["ほのお", "ほのお"], ["くさ"]];
    const d = dieForDeck(deck);
    for (const cost of deck) expect(successProbability(cost, d, 5)).toBeGreaterThan(0);
  });
});
