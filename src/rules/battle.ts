// 簡易バトルシミュレータ（テスト用）。
//
// 実際の画面と同じルール（エネコロの成功判定・弱点・キャラコロ効果）で、
// 1 試合を最後まで自動で進める。プロンプトが必要な効果は「もっとも単純な答え」で進める。
// 進化・妨害の一部は簡略化しているので、結果は参考値として扱う。

import { dieForDeck, payable, successProbability } from "./energy";
import type { Character, Move } from "../types";

const ORIENTATIONS = ["立", "上", "下", "右", "左", "逆"] as const;

export interface BattleResult {
  winner: "A" | "B" | "none";
  turns: number;
}

export interface BattleOptions {
  rng: () => number;
  maxTurns?: number;
  /** 進化先を引くため */
  charactersById?: Map<string, Character>;
}

interface Side {
  char: Character;
  hp: number;
  maxHp: number;
  moveIds: string[];
  lastMoveName: string | null;
  diceMod: number;
  reduce: number;
  nullify: boolean;
}

const pick = <T>(arr: T[], rng: () => number): T => arr[Math.floor(rng() * arr.length)];

function rollCount(side: Side, isFirst: boolean, turnIndex: number): number {
  const base = isFirst ? 2 : (side.char.energyDice ?? 3);
  return Math.max(0, base + side.diceMod);
}

const DIE_CACHE = new Map<string, ReturnType<typeof dieForDeck>>();
const dieOf = (t: string) => {
  if (!DIE_CACHE.has(t)) DIE_CACHE.set(t, dieForDeck([[t]]));
  return DIE_CACHE.get(t)!;
};

function rollEnergies(n: number, rng: () => number, dieType: string): string[] {
  const die = dieOf(dieType);
  const faces = [die.male, die.female, die.round[0], die.round[1], die.square[0], die.square[0], die.square[1], die.square[1]];
  const counts = [1, 1, 1, 1, 2, 2];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    // 6 面（□ は 2 個ぶん）
    const idx = Math.floor(rng() * 6);
    const weight = idx === 4 ? 2 : idx === 5 ? 2 : 1;
    const type = weight === 2 ? (idx === 4 ? die.square[0] : die.square[1]) : [die.male, die.female, die.round[0], die.round[1]][idx];
    for (let k = 0; k < weight; k++) out.push(type);
  }
  void faces; void counts;
  return out;
}

function charaEffect(mv: Move, rng: () => number) {
  const face = pick([...ORIENTATIONS], rng);
  return mv.chara.find((ce) => ce.orientations.includes(face));
}

function applyDamage(target: Side, amount: number) {
  let dmg = amount + (target.reduce || 0);
  if (target.nullify) { dmg = 0; target.nullify = false; }
  target.hp = Math.max(0, target.hp - Math.max(0, dmg));
  target.reduce = 0;
}

export function autoBattle(a: Character, b: Character, moves: Record<string, Move>, opts: BattleOptions): BattleResult {
  const { rng } = opts;
  const maxTurns = opts.maxTurns ?? 200;
  const mk = (c: Character): Side => ({
    char: c,
    hp: c.hp,
    maxHp: c.hp,
    moveIds: c.moves.slice(0, 4),
    lastMoveName: null,
    diceMod: 0,
    reduce: 0,
    nullify: false,
  });
  const sides: Record<"A" | "B", Side> = { A: mk(a), B: mk(b) };
  let turn = 0;
  let isFirst = true;

  while (turn < maxTurns) {
    const key: "A" | "B" = turn % 2 === 0 ? "A" : "B";
    const me = sides[key];
    const foe = sides[key === "A" ? "B" : "A"];
    turn++;

    const usable = me.moveIds.filter((id) => moves[id] && moves[id].name !== me.lastMoveName);
    if (!usable.length) break;
    const mv = moves[pick(usable, rng)];
    me.lastMoveName = mv.name;

    const n = rollCount(me, isFirst && turn === 1, turn);
    isFirst = false;
    const energies = rollEnergies(n, rng, mv.cost.find((t) => t !== "無色") ?? mv.type);
    if (!payable(mv.cost, energies)) continue;

    let dmg = mv.baseDamage;
    const ce = charaEffect(mv, rng);
    if (ce) {
      const t = ce.type;
      const v = ce.value;
      if (t.startsWith("DAMAGE_EXTRA_2CHARADICE") || t.startsWith("DAMAGE_EXTRA_3CHARADICE")) dmg += v;
      else if (t === "DAMAGE_EXTRA") dmg += v;
      else if (t === "DAMAGE_SELF") me.hp = Math.max(0, Math.min(me.maxHp, me.hp - v));
      else if (t === "MOD_REDUCE_TAKEN") me.reduce += v;
      else if (t === "MOD_NULLIFY_TAKEN") me.nullify = true;
      else if (t === "DAMAGE_MULTIPLY") dmg *= v;
      else if (t === "SPECIAL_EXTRA_TURN" || t === "SPECIAL_REPEAT") turn--;
      else if (t.startsWith("DAMAGE_EXTRA_CHARADICE_ENEMY")) dmg += v;
    }
    if (mv.effectType === "DAMAGE_SELF") me.hp = Math.max(0, me.hp + mv.effectValue);
    if (mv.effectType === "MOD_REDUCE_TAKEN") me.reduce += mv.effectValue;

    // 弱点は合算後に +20（wiki の裁定）
    if (dmg > 0 && mv.type === foe.char.weakness) dmg += foe.char.weaknessDamage || 20;
    applyDamage(foe, dmg);

    if (me.hp <= 0) return { winner: key === "A" ? "B" : "A", turns: turn };
    if (foe.hp <= 0) return { winner: key, turns: turn };
    me.diceMod = 0;
  }
  return { winner: "none", turns: turn };
}

export interface MatchupStat {
  chara: string;
  wins: number;
  games: number;
}

/** 総当たり（または指定同士）で複数回対戦し、勝率を集計する */
export function runMatches(
  characters: Character[],
  moves: Record<string, Move>,
  gamesPerPair: number,
  rng: () => number,
): { byCharacter: MatchupStat[]; averageTurns: number } {
  const stats = new Map<string, MatchupStat>();
  const add = (name: string, win: boolean) => {
    const s = stats.get(name) ?? { chara: name, wins: 0, games: 0 };
    s.games++;
    if (win) s.wins++;
    stats.set(name, s);
  };
  let totalTurns = 0;
  let totalGames = 0;
  for (let i = 0; i < characters.length; i++) {
    for (let j = 0; j < characters.length; j++) {
      if (i === j) continue;
      for (let g = 0; g < gamesPerPair; g++) {
        const r = autoBattle(characters[i], characters[j], moves, { rng });
        totalTurns += r.turns;
        totalGames++;
        if (r.winner === "A") { add(characters[i].name, true); add(characters[j].name, false); }
        else if (r.winner === "B") { add(characters[i].name, false); add(characters[j].name, true); }
      }
    }
  }
  return {
    byCharacter: [...stats.values()].sort((a, b) => b.wins / b.games - a.wins / a.games),
    averageTurns: totalGames ? totalTurns / totalGames : 0,
  };
}

export { successProbability };
