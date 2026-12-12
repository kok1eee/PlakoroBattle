import { describe, expect, it } from "vitest";
import { isKnownEffect } from "../src/rules/effects";

describe("データの効果タイプが実装と一致する", () => {
  it("全カードの効果タイプを実装が解釈できる（typo 検出）", async () => {
    const raw = (await import("../data/plakoro-data.json")).default as unknown as {
      waza: Array<Record<string, string | number | null>>;
    };
    const unknown = new Set<string>();
    for (const w of raw.waza) {
      const types = [w.waza_effect_type, w.chara_effect_type1, w.chara_effect_type2, w.chara_effect_type3];
      for (const t of types) if (typeof t === "string" && t && !isKnownEffect(t)) unknown.add(t);
    }
    expect([...unknown]).toEqual([]);
  });
});
