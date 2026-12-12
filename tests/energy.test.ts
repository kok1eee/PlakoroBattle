import { describe, expect, it } from "vitest";
import { FULL_CUSTOM, MALE_TYPES, FEMALE_TYPES, TYPE_KANJI, dieForDeck, faceCount, facesFor, payable, typeFromKanji, validateDie, type EnergyDie } from "../src/rules/energy";

const die = (o: Partial<EnergyDie> = {}): EnergyDie => ({
  male: "くさ",
  female: "あく",
  round: ["くさ", "くさ"],
  square: ["くさ", "くさ"],
  ...o,
});

describe("エネコロの構造", () => {
  it("フルカスタムは wiki の前提（0 が 1 面・1 が 3 面・2 が 2 面）になる", () => {
    expect(facesFor(FULL_CUSTOM("くさ"), "くさ").sort()).toEqual([0, 1, 1, 1, 2, 2]);
    expect(facesFor(FULL_CUSTOM("みず"), "みず").sort()).toEqual([0, 1, 1, 1, 2, 2]);
  });

  it("1 タイプの面数は最大 5（6 面は作れない）", () => {
    expect(faceCount(die(), "くさ")).toBe(5);
    // オスとメスを同じタイプにすると違反
    expect(validateDie(die({ female: "くさ" })).some((e) => e.field === "female")).toBe(true);
  });

  it("オス・メスのグループを守る", () => {
    expect(validateDie(die()).length).toBe(0);
    expect(validateDie(die({ male: "あく" })).some((e) => e.field === "male")).toBe(true);
    expect(validateDie(die({ female: "くさ" })).some((e) => e.field === "female")).toBe(true);
    expect(MALE_TYPES).toContain("はがね");
    expect(FEMALE_TYPES).toContain("無色");
  });

  it("サブタイプを 1 面だけ持てる（余り 1 面の使い方）", () => {
    const d = die({ female: "あく", round: ["あく", "くさ"], square: ["くさ", "くさ"] });
    expect(faceCount(d, "くさ")).toBe(4);
    expect(faceCount(d, "あく")).toBe(2);
  });
});

describe("コストの支払い判定", () => {
  it("同色はその色で払う", () => {
    expect(payable(["くさ", "くさ", "くさ"], ["くさ", "くさ", "くさ", "あく", "あく", "あく"])).toBe(true);
    expect(payable(["くさ", "くさ", "くさ"], ["くさ", "くさ", "あく", "あく", "あく", "あく"])).toBe(false);
  });

  it("無色はどのエネルギーでも払える", () => {
    expect(payable(["くさ", "無色"], ["くさ", "あく", "あく", "あく", "あく", "あく"])).toBe(true);
    expect(payable(["くさ", "無色", "無色"], ["くさ", "あく", "あく", "あく", "あく", "あく"])).toBe(true);
    expect(payable(["くさ", "無色", "無色"], ["くさ", "あく"])).toBe(false);
  });

  it("多色コストは色ごとに足りている必要がある", () => {
    expect(payable(["くさ", "くさ", "かくとう"], ["くさ", "くさ", "かくとう", "あく", "あく", "あく"])).toBe(true);
    expect(payable(["くさ", "くさ", "かくとう"], ["くさ", "くさ", "あく", "あく", "あく", "あく"])).toBe(false);
  });

  it("□チップの 2 エネは 2 個ぶんとして数える", () => {
    const d = die();
    // 6 面のうち 4 面がくさ（□は 2 個）
    const faces = facesFor(d, "くさ");
    const total = faces.reduce((a, b) => a + b, 0);
    expect(total).toBe(7); // 1 + 1 + 1 + 2 + 2
    expect(payable(new Array(7).fill("くさ"), ["くさ", "くさ", "くさ", "くさ", "くさ", "くさ", "くさ"])).toBe(true);
  });
});

describe("おすすめ構成が実データで必ず組める", () => {
  it("全キャラの先頭 4 枚で、停止して・不正なしの構成になる", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const { CHARACTERS, MOVES } = load(raw as never);
    let checked = 0;
    for (const c of CHARACTERS) {
      const ids = c.moves.slice(0, 4);
      if (ids.length < 4) continue;
      const costs = ids.map((id) => MOVES[id].cost);
      const d = dieForDeck(costs);
      expect(validateDie(d)).toEqual([]);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });
});

describe("タイプと漢字の対応", () => {
  it("表示の漢字からタイプ名に戻せる（全タイプ）", () => {
    for (const [type, kanji] of Object.entries(TYPE_KANJI)) {
      expect(typeFromKanji(kanji)).toBe(type);
    }
  });

  it("効果文だけの書き方（雷・空）も読め、知らない字は null", () => {
    expect(typeFromKanji("雷")).toBe("かみなり");
    expect(typeFromKanji("空")).toBe("ひこう");
    expect(typeFromKanji("氷")).toBeNull();
  });
});
