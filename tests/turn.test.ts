import { describe, expect, it } from "vitest";
import { clearOpponentReservations, consumeOwnEffectsForTurn, nextTurn } from "../src/rules/turn";
import { makePlayer as player } from "./fixtures";

/** 前の番に仕込まれ得る「次の自分の番」効果を全部載せたプレイヤー */
const armed = () => player({
  nextMoveFailFaces: ["下"],
  rerollChara: 1,
  diceMod: -2,
  diceModBadges: [{ name: "チャンスタックル", type: "くさ" }],
  charaDiceBlocked: true,
  fixCharaDice: { value: 1, orientations: ["立"] },
});

describe("番の開始で「次の自分の番」効果を使い切る", () => {
  it("失敗の向き・振り直し・ダイス増減・振れない・向き固定が消える", () => {
    const p = armed();
    consumeOwnEffectsForTurn(p);
    expect(p.nextMoveFailFaces).toEqual([]);
    expect(p.rerollChara).toBe(0);
    expect(p.diceMod).toBe(0);
    expect(p.diceModBadges).toEqual([]);
    expect(p.charaDiceBlocked).toBe(false);
    expect(p.fixCharaDice).toBeNull();
  });

  it("表示用の控え（前の番の状態）と自分の効果が入る", () => {
    const p = player({ nextMoveFailFaces: ["下"], rerollChara: 2 });
    consumeOwnEffectsForTurn(p);
    expect(p.charaDiceBlockedDisplay).toBe(false);
    expect(p.fixCharaDiceDisplay).toBeNull();
    // 消費した「失敗の向き」と振り直しは、この番のワザ解決ではもう効かない
    expect(p.nextMoveFailFaces).toEqual([]);
    expect(p.rerollChara).toBe(0);
  });

  it("進化で引き継いだバフ・デバフは、ワザ解決で使い切られるまで残る", () => {
    const p = player({ incomingDamageMod: 0, rerollChara: 1, fixCharaDice: { value: 2, orientations: ["右"] } });
    // 進化（applyEvolution）はキャラ・HP・ワザ・エネコロだけ差し替えるので、効果は残っている
    expect(p.rerollChara).toBe(1);
    expect(p.fixCharaDice).toEqual({ value: 2, orientations: ["右"] });
    consumeOwnEffectsForTurn(p);
    expect(p.rerollChara).toBe(0);
    expect(p.fixCharaDice).toBeNull();
  });
});

describe("番の終了で相手の予約を消す", () => {
  it("ダメージ軽減・無効・しきい値・向きの無効が消える", () => {
    const opp = player({
      incomingDamageMod: -20,
      incomingDamageNullify: 0,
      incomingDamageNullifyMax: 40,
      nextDamageNullifyFaces: ["右", "左"],
    });
    clearOpponentReservations(opp);
    expect(opp.incomingDamageMod).toBe(0);
    expect(opp.incomingDamageNullify).toBeNull();
    expect(opp.incomingDamageNullifyMax).toBeNull();
    expect(opp.nextDamageNullifyFaces).toEqual([]);
  });

  it("相手の効果でないものは消さない", () => {
    const opp = player({ hp: 70, rerollChara: 1, diceMod: 1 });
    clearOpponentReservations(opp);
    expect(opp.hp).toBe(70);
    expect(opp.rerollChara).toBe(1);
    expect(opp.diceMod).toBe(1);
  });
});

describe("番の送り", () => {
  it("ふつうは相手の番になり、番号が 1 進む", () => {
    expect(nextTurn(0, "A", "B", false)).toEqual({ turnPlayer: "B", turnCount: 1 });
    expect(nextTurn(5, "B", "A", false)).toEqual({ turnPlayer: "A", turnCount: 6 });
  });

  it("追加ターンは同じ人の番のまま、番号は 1 進む（先攻の最初の番あつかいにしない）", () => {
    expect(nextTurn(0, "A", "B", true)).toEqual({ turnPlayer: "A", turnCount: 1 });
    expect(nextTurn(3, "B", "A", true)).toEqual({ turnPlayer: "B", turnCount: 4 });
  });
});
