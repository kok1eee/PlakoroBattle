import type { CharaEffect, Move, Player } from "../types";
import { MALE_TYPES, FEMALE_TYPES, dieChunks, payable, typeFromKanji, type EnergyDie } from "./energy";
import { EVOLUTION_FACES, EVOLUTION_SUCCESS_FACES } from "./evolution";
import type { Rng } from "./rng";

export const ORIENTATIONS = ["立", "上", "下", "右", "左", "逆"] as const;
/** 「失敗するまで繰り返せる」の上限（合計の成功回数） */
export const REPEAT_CAP = 20;

export interface TurnRoll {
  /** 振ったキャラコロの向き。振れないときは空。複数回振るワザは N 個 */
  chara: string[];
  /** 相手の効果で向きが決められていたか */
  charaFixed: boolean;
  /** エネコロ 1 個ごとの出た面（□の面は同じタイプが 2 個入る） */
  energy: string[][];
  /** 進化サイコロ。振らないワザは null */
  evolution: boolean | null;
}

export interface TurnJudge {
  kind: "success" | "chara" | "fail" | "evolution";
  /** 適用するキャラコロ効果。無ければ null */
  ce: CharaEffect | null;
  /** 相手の効果でダメージだけ 0 にする */
  noDamage: boolean;
  /** kind が "fail" のときの理由。"energy"=エネ不足 / "face"=相手の効果の向き */
  failReason: "energy" | "face" | null;
  /** 「この向きで失敗」に当たった向き（無ければ null） */
  failFace: string | null;
  /** 「この向きでダメージを受けない」に当たった向き（無ければ null） */
  nullFace: string | null;
  /** 出たエネルギーを 1 列に並べたもの */
  energies: string[];
  /** ce の向きに合ったキャラコロの数（複数回振るワザで使う） */
  charaHits: number;
}

export function rollOrientation(rng: Rng): string {
  return ORIENTATIONS[Math.floor(rng() * ORIENTATIONS.length)];
}

export function rollEnergyFace(die: EnergyDie, rng: Rng): string[] {
  const chunks = dieChunks(die);
  return [...chunks[Math.floor(rng() * chunks.length)]];
}

export function rollEvolution(rng: Rng): boolean {
  return Math.floor(rng() * EVOLUTION_FACES) < EVOLUTION_SUCCESS_FACES;
}

const charaRollPattern = /^DAMAGE_EXTRA_(\d+)CHARADICE$/;

export function charaRollCount(mv: Move, mover: Player): number {
  if (mover.charaDiceBlocked) return 0;
  for (const ce of mv.chara) {
    const m = charaRollPattern.exec(ce.type);
    if (m) return parseInt(m[1], 10);
  }
  return 1;
}

export function energyRollCount(mv: Move, mover: Player, isFirstTurn: boolean): number {
  if (mv.effectType === "SPECIAL_EVOLUTION") return 0;
  return Math.max(0, (isFirstTurn ? 2 : (mover.energyDice ?? 3)) + (mover.diceMod || 0));
}

/** 相手の効果で向きが決められているとき、その向きを 1 つ選ぶ。決まっていなければ null。 */
export function fixedOrientation(mover: Player, rng: Rng): string | null {
  const fix = mover.fixCharaDice;
  if (!fix) return null;
  const inFix = (o: string) => fix.orientations.includes(o);
  const candidates = fix.value === 1 ? fix.orientations : ORIENTATIONS.filter((o) => !inFix(o));
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];
  return candidates[Math.floor(rng() * candidates.length)];
}

export function rollChara(mv: Move, mover: Player, rng: Rng): { chara: string[]; charaFixed: boolean } {
  const n = charaRollCount(mv, mover);
  if (n === 0) return { chara: [], charaFixed: false };
  const fixed = fixedOrientation(mover, rng);
  if (fixed) return { chara: Array.from({ length: n }, () => fixed), charaFixed: true };
  return { chara: Array.from({ length: n }, () => rollOrientation(rng)), charaFixed: false };
}

/**
 * 1 ターン分のコロを振る。乱数は キャラコロ → エネコロ → 進化サイコロ の順に使う。
 */
export function rollTurn(a: { mv: Move; mover: Player; isFirstTurn: boolean; die: EnergyDie; rng: Rng }): TurnRoll {
  const { mv, mover, isFirstTurn, die, rng } = a;
  const chara = rollChara(mv, mover, rng);
  const energy = Array.from({ length: energyRollCount(mv, mover, isFirstTurn) }, () => rollEnergyFace(die, rng));
  const evolution = mv.effectType === "SPECIAL_EVOLUTION" ? rollEvolution(rng) : null;
  return { ...chara, energy, evolution };
}

/** キャラコロだけを振り直す（エネコロと進化サイコロは変えない）。 */
export function rerollCharaDice(roll: TurnRoll, mv: Move, mover: Player, rng: Rng): TurnRoll {
  return { ...roll, ...rollChara(mv, mover, rng) };
}

/**
 * 出目から成功・失敗とキャラコロ効果を決める。mover / opp は書き換えない。
 */
export function judgeTurn(a: { mv: Move; mover: Player; opp: Player; roll: TurnRoll }): TurnJudge {
  const { mv, mover, opp, roll } = a;
  const energies = roll.energy.flat();
  const failFaces = mover.nextMoveFailFaces ?? [];
  const nullFaces = opp.nextDamageNullifyFaces ?? [];
  const failFace = roll.chara.find((f) => failFaces.includes(f)) ?? null;
  const nullFace = roll.chara.find((f) => nullFaces.includes(f)) ?? null;
  const base = {
    ce: null as CharaEffect | null,
    noDamage: false,
    failFace: null as string | null,
    nullFace: null as string | null,
    energies,
    charaHits: 0,
  };

  if (!payable(mv.cost, energies)) {
    return { ...base, kind: "fail", failReason: "energy" };
  }
  if (failFace) {
    return { ...base, kind: "fail", failReason: "face", failFace };
  }
  const ce = mv.chara.find((c) => roll.chara.some((f) => c.orientations.includes(f))) ?? null;
  const charaHits = ce ? roll.chara.filter((f) => ce.orientations.includes(f)).length : 0;
  const kind: TurnJudge["kind"] =
    mv.effectType === "SPECIAL_EVOLUTION"
      ? roll.evolution
        ? "evolution"
        : "success"
      : ce
        ? "chara"
        : "success";
  return {
    kind,
    ce,
    noDamage: nullFace !== null,
    failReason: null,
    failFace: null,
    nullFace,
    energies,
    charaHits,
  };
}

/**
 * 出目を読み上げ用の 1 文にする（画面の絵と短いラベルの代わり）。
 * □の面は同じタイプが 2 個出るので「くさ 2 個」と読む。
 */
export function describeRoll(roll: TurnRoll): string {
  const parts: string[] = [];
  if (roll.chara.length) parts.push("キャラコロ " + roll.chara.join("、"));
  if (roll.energy.length) {
    const faces = roll.energy.map((face) => (face.length > 1 ? `${face[0]} ${face.length} 個` : (face[0] ?? "なし")));
    parts.push("エネコロ " + faces.join("、"));
  }
  if (roll.evolution !== null) parts.push("進化サイコロ " + (roll.evolution ? "成功" : "はずれ"));
  return parts.join("。");
}

export function countEnergy(energy: string[][], type: string): number {
  return energy.flat().filter((e) => e === type).length;
}

export function mostCommonEnergy(energy: string[][]): { type: string | null; count: number } {
  const counts = new Map<string, number>();
  for (const e of energy.flat()) counts.set(e, (counts.get(e) ?? 0) + 1);
  let type: string | null = null;
  let count = 0;
  for (const [t, n] of counts) {
    if (n > count) {
      type = t;
      count = n;
    }
  }
  return { type, count };
}

/**
 * 「失敗するまで繰り返せる」の続きを振る。
 * failFaces の向きが出たらそこで止める（相手の妨害が効く）。
 * nullFaces の向きが 1 回でも出たら nullified（ワザ全体のダメージが 0。止めはしない）。
 */
export function rollRepeat(
  orientations: string[],
  fixedFace: string | null,
  failFaces: string[],
  rng: Rng,
  cap: number,
  nullFaces: string[] = [],
): { faces: string[]; successes: number; stoppedByFail: boolean; nullified: boolean } {
  const faces: string[] = [];
  let successes = 0;
  let stoppedByFail = false;
  while (successes < cap) {
    const face = fixedFace ?? rollOrientation(rng);
    faces.push(face);
    if (failFaces.includes(face)) { stoppedByFail = true; break; }
    if (!orientations.includes(face)) break;
    successes++;
  }
  return { faces, successes, stoppedByFail, nullified: faces.some((x) => nullFaces.includes(x)) };
}

const ENERGY_TYPES: readonly string[] = [...MALE_TYPES, ...FEMALE_TYPES];

/** 「エネコロで出た○○エネルギーの数」のタイプ。効果文から読み、分からなければワザのタイプ。 */
export function extraEneType(mv: Move): string {
  const ce = mv.chara.find((c) => c.type === "DAMAGE_EXTRA_ENE");
  const m = /エネコロで出た(.+?)エネルギー/.exec(ce?.text ?? "");
  const name = m?.[1] ?? "";
  const type = typeFromKanji(name) ?? name;
  if (ENERGY_TYPES.includes(type)) return type;
  return mv.type;
}
