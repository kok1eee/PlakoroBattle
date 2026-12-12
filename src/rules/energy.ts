// エネコロの構造。
//
// 実物は「オス(凸)＋メス(凹)」の土台に、○枠 2・□枠 2 のチップをはめる。
//  - オス側の固定面: 草・炎・水・雷・鋼
//  - メス側の固定面: 超・闘・悪・空・無色
//  - ○チップ: 1 エネ、□チップ: 2 エネ
//  - 同じタイプをオスとメスに置けない（グループが分かれているので自動的に満たす）
// そのため 1 タイプの最大面数は 1(オス or メス) + ○2 + □2 = 5 面。6 面は作れない。
//
// 出典: https://w.atwiki.jp/purakoro/pages/192.html （フルカスタムは 0 が 1 面、1 が 3 面、2 が 2 面）

export const MALE_TYPES = ["くさ", "ほのお", "みず", "かみなり", "はがね"] as const;
export const FEMALE_TYPES = ["ちょう", "かくとう", "あく", "ひこう", "無色"] as const;

export interface EnergyDie {
  /** オス(凸)側の固定面 */
  male: string;
  /** メス(凹)側の固定面 */
  female: string;
  /** ○枠 2 つ（各 1 エネ） */
  round: [string, string];
  /** □枠 2 つ（各 2 エネ） */
  square: [string, string];
}

export const FULL_CUSTOM = (type: string): EnergyDie => {
  const other = FEMALE_TYPES.includes(type as never) ? "くさ" : "あく";
  return { male: MALE_TYPES.includes(type as never) ? type : other, female: FEMALE_TYPES.includes(type as never) ? type : other, round: [type, type], square: [type, type] };
};

/** 1 個のダイについて、指定タイプが出る数の配列（6 面ぶん）。 */
export function facesFor(die: EnergyDie, type: string): number[] {
  return [
    die.male === type ? 1 : 0,
    die.female === type ? 1 : 0,
    die.round[0] === type ? 1 : 0,
    die.round[1] === type ? 1 : 0,
    die.square[0] === type ? 2 : 0,
    die.square[1] === type ? 2 : 0,
  ];
}

/** そのタイプの面数（0 でない面の数）。最大 5。 */
export function faceCount(die: EnergyDie, type: string): number {
  return facesFor(die, type).filter((v) => v > 0).length;
}

export interface DieError {
  field: "male" | "female" | "round" | "square";
  message: string;
}

export function validateDie(die: EnergyDie): DieError[] {
  const errors: DieError[] = [];
  if (!MALE_TYPES.includes(die.male as never)) errors.push({ field: "male", message: `オス側に置けるのは ${MALE_TYPES.join("/")} だけ` });
  if (!FEMALE_TYPES.includes(die.female as never)) errors.push({ field: "female", message: `メス側に置けるのは ${FEMALE_TYPES.join("/")} だけ` });
  if (die.male === die.female) errors.push({ field: "female", message: "同じタイプをオスとメスに置けない" });
  return errors;
}

/**
 * 振った結果（各面のエネルギー。□チップは 2 個ぶん入る）でコストを払えるか。
 * 無色は「どのタイプでも数えられる」ので、同色の不足ぶんを無色の要求として扱う。
 */
export function payable(cost: string[], energies: string[]): boolean {
  const need = new Map<string, number>();
  let wildNeed = 0;
  for (const t of cost) {
    if (t === "無色") wildNeed++;
    else need.set(t, (need.get(t) ?? 0) + 1);
  }
  const have = new Map<string, number>();
  for (const e of energies) have.set(e, (have.get(e) ?? 0) + 1);

  let used = 0;
  for (const [t, n] of need) {
    const avail = have.get(t) ?? 0;
    if (avail < n) return false;
    used += n;
    have.set(t, avail - n);
  }
  // 残りのエネルギーはどれでも無色の要求に使える
  const rest = energies.length - used;
  return rest >= wildNeed;
}

/** 1 個のダイを振ったときの、出たエネルギーの並び（□は 2 個に展開）。 */
export function rollEnergies(die: EnergyDie, chunks: Array<"male" | "female" | "round0" | "round1" | "square0" | "square1">, faceOf: (key: string) => string): string[] {
  const out: string[] = [];
  for (const c of chunks) {
    if (c === "male") out.push(die.male);
    else if (c === "female") out.push(die.female);
    else if (c === "round0") out.push(die.round[0]);
    else if (c === "round1") out.push(die.round[1]);
    else if (c === "square0") out.push(die.square[0], die.square[0]);
    else out.push(die.square[1], die.square[1]);
    void faceOf;
  }
  return out;
}
