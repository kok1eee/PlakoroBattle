// 番の開始と終了で、プレイヤーの「次の番」効果を使い切る処理。DOM も状態機械も知らない。
//
// 裁定(決定 16・17): 自分の妨害（振れない・向き固定・失敗の向き・振り直し・ダイス増減）は
// 自分のワザを解決するとき（番の開始）に使い切り、次の番の効果はそのあとのワザ効果が入れる。
// 相手側の予約（ダメージ軽減・無効）は相手の番が終わったとき（番の終了）に消す。
// 追加ターンも 1 つの番なので、どちらも同じ場所を通る。

import type { Player } from "../types";

/** 番の開始: 前の番に仕込まれた「次の自分の番」効果を使い切る。 */
export function consumeOwnEffectsForTurn(mover: Player): void {
  mover.nextMoveFailFaces = [];
  mover.rerollChara = 0;
  mover.diceMod = 0;
  mover.diceModBadges = [];
  mover.charaDiceBlockedDisplay = mover.charaDiceBlocked;
  mover.fixCharaDiceDisplay = mover.fixCharaDice;
  mover.charaDiceBlocked = false;
  mover.fixCharaDice = null;
}

/** 番の終了: 終わった番の相手に予約されていた「ダメージ軽減・無効」を消す。 */
export function clearOpponentReservations(opp: Player): void {
  opp.incomingDamageMod = 0;
  opp.incomingDamageNullify = null;
  opp.incomingDamageNullifyMax = null;
  opp.nextDamageNullifyFaces = [];
}

/**
 * 番の終了: 次に動くプレイヤーと番の通し番号を返す。
 * 追加ターン（進化チャンス！のキャラコロ効果）も 1 つの番として数えるので、どちらでも番号は 1 進む。
 * 番号が進むことで、追加ターンは「先攻の最初の番（エネコロ 2 個）」の扱いにならない。
 */
export function nextTurn<K extends string>(
  turnCount: number,
  moverKey: K,
  oppKey: K,
  extraTurn: boolean,
): { turnPlayer: K; turnCount: number } {
  return { turnPlayer: extraTurn ? moverKey : oppKey, turnCount: turnCount + 1 };
}
