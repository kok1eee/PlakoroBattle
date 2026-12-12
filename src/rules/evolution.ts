// 進化のルール。DOM も状態機械も知らない純関数だけ。
//
// 進化は「進化チャンス！」というワザカードを使い、進化サイコロ（6 面中 4 面が成功）と
// キャラコロを同時に振って判定する。成功したら進化先のキャラに置き換わり、HP と
// エネコロ数がカード記載の値になる。失敗してもキャラコロ効果は発動する。

import type { Character, Player } from "../types";

export const EVOLUTION_FACES = 6;
export const EVOLUTION_SUCCESS_FACES = 4;

/** 進化サイコロの出目（1〜6）が成功か。4 面が当たり。 */
export function evolutionSucceeds(face: number): boolean {
  return Number.isInteger(face) && face >= 1 && face <= EVOLUTION_SUCCESS_FACES;
}

export interface EvolutionTarget {
  from: Character;
  to: Character;
  hpBonus: number;
}

/** 進化できるか。進化先が無い・進化チャンス！以外・2 進化済みなら null。 */
export function evolutionTarget(
  character: Character | null,
  charactersById: Map<string, Character>,
  hpBonus: number,
): EvolutionTarget | null {
  const to = character?.evolvesTo ? charactersById.get(character.evolvesTo) : null;
  if (!character || !to) return null;
  return { from: character, to, hpBonus };
}

export interface EvolutionResult {
  hp: number;
  maxHp: number;
  energyDice: number;
}

export interface EvolutionStatDiff {
  hpGain: number;
  energyFrom: number;
  energyTo: number;
}

/** 進化の前後で比べる能力差（演出表示用）。変化が無いものは 0 / 同値になる。 */
export function evolutionStatDiff(
  before: { hp: number; energyDice: number },
  after: { hp: number; energyDice: number },
): EvolutionStatDiff {
  return { hpGain: after.hp - before.hp, energyFrom: before.energyDice, energyTo: after.energyDice };
}

/**
 * 進化をプレイヤーに適用する。
 * - キャラを進化先へ差し替える
 * - HP 上限は進化先のカード値。現在 HP はカード記載の回復量（+30 等）だけ増やし、上限で頭打ち
 * - 振れるエネコロ数は進化先の値（未設定なら据え置き）
 */
export function applyEvolution(player: Player, target: EvolutionTarget): EvolutionResult {
  const { to, hpBonus } = target;
  player.character = to;
  const maxHp = to.hp > 0 ? to.hp : player.maxHp + hpBonus;
  player.maxHp = maxHp;
  player.hp = Math.min(maxHp, player.hp + hpBonus);
  if (to.energyDice) player.energyDice = to.energyDice;
  // 進化前のワザは使えなくなる（呼び出し側が 4 枚を選び直す）
  player.moveIds = [];
  return { hp: player.hp, maxHp: player.maxHp, energyDice: player.energyDice };
}
