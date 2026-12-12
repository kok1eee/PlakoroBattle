export type Orientation = "立" | "上" | "下" | "右" | "左" | "逆";

export interface RawChara {
  id: string;
  name: string;
  type: string;
  HP: number;
  weakness_type1: string | null;
  weakness_damage1: number | null;
  weakness_type2: string | null;
  weakness_damage2: number | null;
  image_URL: string | null;
  stage?: 1 | 2 | 3;
  evolves_to?: string | null;
  energy_dice?: number;
}

export type RawWaza = {
  id: string;
  chara_name: string;
  waza_name: string;
  waza_type: string;
  waza_damage: number | string | null;
  waza_effect: string | null;
  waza_effect_type: string | null;
  waza_effect_value: number | string | null;
  waza_energy: string | null;
} & { [K in `chara_${"die" | "effect" | "effect_type" | "effect_value"}${1 | 2 | 3}`]?: string | number | null };

export interface RawData {
  chara: RawChara[];
  waza: RawWaza[];
}

export interface CharaEffect {
  orientations: string[];
  text: string;
  type: string;
  value: number;
}

export interface Move {
  id: string;
  chara_name: string;
  name: string;
  type: string;
  cost: string[];
  baseDamage: number;
  effect: string;
  effectType: string;
  effectValue: number;
  chara: CharaEffect[];
}

export interface Character {
  id: string;
  name: string;
  type: string;
  weakness: string;
  weaknessDamage: number;
  hp: number;
  imageUrl: string;
  moves: string[];
  /** 収録パック（一覧の絞り込み用） */
  pack?: string;
  // 進化セット用。未設定なら従来どおり（進化しない・エネコロは 3 個）
  stage?: 1 | 2 | 3;
  evolvesTo?: string | null;
  energyDice?: number;
}

export interface FixCharaDice {
  value: number;
  orientations: string[];
}

export interface DiceBadge {
  name: string;
  type: string;
}

export interface Player {
  name: string;
  character: Character | null;
  moveIds: string[];
  locked: boolean;
  hp: number;
  maxHp: number;
  lastMoveId: string | null;
  incomingDamageMod: number;
  incomingDamageNullify: number | null;
  diceMod: number;
  diceModBadges: DiceBadge[];
  bannedMoveIds: string[];
  bannedMoveSourceName: string;
  committedBannedMoveIds: string[];
  committedBannedMoveSourceName: string;
  charaDiceBlocked: boolean;
  fixCharaDice: FixCharaDice | null;
  charaDiceBlockedDisplay?: boolean;
  fixCharaDiceDisplay?: FixCharaDice | null;
  lastMoveFailed: boolean;
  committedLastMoveId: string | null;
  committedLastMoveFailed: boolean;
  /** 振れるエネコロの数（進化で増える） */
  energyDice: number;
  /** 次の自分のワザで、この向きがキャラコロで出たら失敗する */
  nextMoveFailFaces: string[];
  /** 次の相手の番、この値以下のダメージは受けない */
  incomingDamageNullifyMax: number | null;
  /** 次の相手の番、この向きがキャラコロで出たらダメージを受けない */
  nextDamageNullifyFaces: string[];
  /** キャラコロを振り直せる回数 */
  rerollChara: number;
  /** 前の相手の番にワザのダメージを受けたか */
  tookDamageLastOpponentTurn: boolean;
}

export type DamageMode = "normal" | "weak" | "up" | "down";

export interface DamageInfo {
  /** 相手に入る見込みのダメージ（弱点・相手側の増減込み） */
  display: number;
  /** ワザそのもののダメージ（弱点・相手側の増減を入れる前） */
  raw: number;
  orig: number;
  mode: DamageMode;
  weak: boolean;
}

export interface EffectCtx {
  moverKey: string;
  mover: Player;
  oppKey: string;
  opp: Player;
  mv: Move;
  dmgToOpp: number;
  dmgToSelf: number;
  repeatValue?: number;
  isMiss?: boolean;
  /** この番をもう一度行う（進化チャンス！のキャラコロ効果） */
  extraTurn?: boolean;
}

export interface Effect {
  type: string;
  value: number;
}
