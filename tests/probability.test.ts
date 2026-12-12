import { describe, expect, it } from "vitest";
import { STANDARD_ENERGY_DIE, probabilityAtLeast, probabilityClosedForm, probabilityExact } from "../scripts/probability";

describe("エネコロの出目分布", () => {
  it("wiki の閉形式と全列挙が一致する（n=1..4, 全ての m）", () => {
    for (let n = 1; n <= 4; n++) {
      for (let m = 0; m <= 2 * n; m++) {
        expect(probabilityExact(STANDARD_ENERGY_DIE, n, m)).toBeCloseTo(probabilityClosedForm(n, m), 12);
      }
    }
  });

  it("wiki の表と同じ値（n=1）", () => {
    expect(probabilityExact(STANDARD_ENERGY_DIE, 1, 0)).toBeCloseTo(1 / 6, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 1, 1)).toBeCloseTo(1 / 2, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 1, 2)).toBeCloseTo(1 / 3, 12);
  });

  it("wiki の表と同じ値（n=2）", () => {
    expect(probabilityExact(STANDARD_ENERGY_DIE, 2, 0)).toBeCloseTo(1 / 36, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 2, 1)).toBeCloseTo(1 / 6, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 2, 2)).toBeCloseTo(13 / 36, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 2, 3)).toBeCloseTo(1 / 3, 12);
    expect(probabilityExact(STANDARD_ENERGY_DIE, 2, 4)).toBeCloseTo(1 / 9, 12);
  });

  it("「m 個以上」は表の列と一致する（n=2, m=1 は 97.2%）", () => {
    expect(probabilityAtLeast(STANDARD_ENERGY_DIE, 2, 1)).toBeCloseTo(1 - 1 / 36, 12);
    expect(probabilityAtLeast(STANDARD_ENERGY_DIE, 2, 2)).toBeCloseTo(29 / 36, 12);
  });

  it("確率の総和は 1", () => {
    let sum = 0;
    for (let m = 0; m <= 2 * 3; m++) sum += probabilityExact(STANDARD_ENERGY_DIE, 3, m);
    expect(sum).toBeCloseTo(1, 12);
  });
});
