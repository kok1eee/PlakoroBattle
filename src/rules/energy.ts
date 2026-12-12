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

/** タイプ名 → 画面に出す漢字 1 文字 */
export const TYPE_KANJI: Record<string, string> = {
  くさ: "草",
  ほのお: "炎",
  みず: "水",
  かみなり: "電",
  ちょう: "超",
  かくとう: "闘",
  あく: "悪",
  はがね: "鋼",
  ひこう: "飛",
  ドラゴン: "龍",
  無色: "無",
};

/** カードの効果文だけに出てくる別の書き方（表示には使わない） */
const KANJI_ALIASES: Record<string, string> = { 雷: "かみなり", 空: "ひこう" };

const KANJI_TO_TYPE: Record<string, string> = {
  ...Object.fromEntries(Object.entries(TYPE_KANJI).map(([type, kanji]) => [kanji, type])),
  ...KANJI_ALIASES,
};

/** 漢字 1 文字（草・炎・雷 など）からタイプ名を引く。知らない字は null。 */
export function typeFromKanji(kanji: string): string | null {
  return KANJI_TO_TYPE[kanji] ?? null;
}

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
  // エネルギーでないタイプ（ドラゴン等）は既定の構成に落とす
  if (!MALE_TYPES.includes(type as never) && !FEMALE_TYPES.includes(type as never)) {
    return { male: "くさ", female: "あく", round: ["くさ", "くさ"], square: ["くさ", "くさ"] };
  }
  const other = FEMALE_TYPES.includes(type as never) ? "くさ" : "あく";
  return {
    male: MALE_TYPES.includes(type as never) ? type : other,
    female: FEMALE_TYPES.includes(type as never) ? type : other,
    round: [type, type],
    square: [type, type],
  };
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

/** そのワザを狙うときの「無理のない」構成。単色ならフルカスタムと一致する。 */
export function dieForCost(cost: string[]): EnergyDie {
  const need = new Map<string, number>();
  for (const t of cost) if (t !== "無色") need.set(t, (need.get(t) ?? 0) + 1);
  const types = [...need.keys()];

  // オス・メスは必ずそれぞれのグループから選ぶ（要求色に無ければ既定色で埋める）
  const male = types.find((t) => (MALE_TYPES as readonly string[]).includes(t)) ?? "くさ";
  const female = types.find((t) => (FEMALE_TYPES as readonly string[]).includes(t)) ?? "あく";
  const left = new Map(need);
  const dec = (t: string, n: number) => left.set(t, (left.get(t) ?? 0) - n);
  dec(male, 1);
  dec(female, 1);

  // 重み 1 の枠（○）2 つと、重み 2 の枠（□）2 つ
  const slots: Array<1 | 2> = [1, 1, 2, 2];
  const round: string[] = [];
  const square: string[] = [];
  const put = (t: string, weight: 1 | 2) => {
    const i = slots.indexOf(weight);
    if (i < 0) return false;
    slots.splice(i, 1);
    (weight === 1 ? round : square).push(t);
    dec(t, weight);
    return true;
  };

  // まず「まだ 1 面も無い色」に枠を確保する（多色デッキで色が落ちるのを防ぐ）
  const chips: string[] = [...round, ...square];
  const uncoveredTypes = types.filter((t) => !chips.includes(t) && t !== male && t !== female).sort((a, b) => (left.get(b) ?? 0) - (left.get(a) ?? 0));
  for (const t of uncoveredTypes) {
    const n = left.get(t) ?? 0;
    if (n <= 0) continue;
    if (n >= 2 && slots.includes(2)) put(t, 2);
    else if (slots.includes(1)) put(t, 1);
    else if (slots.includes(2)) put(t, 2);
  }
  // 残りは不足の多い色へ
  while (slots.length) {
    let best = male;
    let bestN = -1;
    for (const [t, n] of left) if (n > bestN) { best = t; bestN = n; }
    // 残っている枠の重みに合わせる（2 の枠が無いのに 2 を置こうとして止まらないように）
    const weight: 1 | 2 = slots.includes(2) && bestN >= 2 ? 2 : slots.includes(1) ? 1 : 2;
    if (!put(best, weight)) break;
  }

  return { male, female, round: [round[0] ?? male, round[1] ?? male], square: [square[0] ?? male, square[1] ?? male] };
}

/** 複数ワザ（デッキ 4 枚）に合わせた構成。単色が混ざるなら最多色を優先する。 */
export function dieForDeck(costs: string[][]): EnergyDie {
  const merged: string[] = [];
  costs.forEach((c) => merged.push(...c));
  if (!merged.length) return FULL_CUSTOM("くさ");
  const mono = new Set(merged.filter((t) => t !== "無色"));
  if (mono.size === 1) return FULL_CUSTOM([...mono][0]);
  return dieForCost(merged);
}

/** 1 個のダイの 6 面を、出るエネルギーの並び（□は 2 個に展開）で返す */
export function dieChunks(die: EnergyDie): string[][] {
  return [
    [die.male],
    [die.female],
    [die.round[0]],
    [die.round[1]],
    [die.square[0], die.square[0]],
    [die.square[1], die.square[1]],
  ];
}

/**
 * n 個振って cost を支払える確率。全列挙（6^n）。
 * ponytail: n<=5 前提の素朴な全列挙（最大 7776 通り）。増えるなら分布の畳み込みに変える。
 */
export function successProbability(cost: string[], die: EnergyDie, n: number): number {
  if (cost.length === 0) return 1;
  if (n <= 0) return 0;
  const chunks = dieChunks(die);
  let ok = 0;
  const rec = (i: number, energies: string[]) => {
    if (i === n) {
      if (payable(cost, energies)) ok++;
      return;
    }
    for (const c of chunks) rec(i + 1, [...energies, ...c]);
  };
  rec(0, []);
  return ok / Math.pow(chunks.length, n);
}
