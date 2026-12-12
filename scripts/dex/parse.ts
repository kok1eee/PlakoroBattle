// plakoro-dex.com の詳細ページ（サーバー描画 HTML）を読む。純関数のみ。
// /api/ は robots.txt で Disallow なので呼ばない。

import type { Orientation } from "../../src/types";

export type { Orientation };

// 図鑑の 5 区分を 6 面に展開する。既存データで照合済み:
//   10まんボルト 立,左,右 = 立ち,横向き / かじる 立,上 = 立ち,仰向け / みずでっぽう 立,下 = 立ち,うつぶせ
export const ORIENTATION_MAP: Record<string, Orientation[]> = {
  立ち: ["立"],
  横向き: ["右", "左"],
  逆立ち: ["逆"],
  仰向け: ["上"],
  うつぶせ: ["下"],
};

export const TYPE_MAP: Record<string, string> = {
  草: "くさ",
  炎: "ほのお",
  水: "みず",
  雷: "かみなり",
  超: "ちょう",
  闘: "かくとう",
  悪: "あく",
  鋼: "はがね",
  空: "ひこう",
  無: "無色",
};

const strip = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export interface DexCharaEffect {
  text: string;
  orientations: Orientation[];
  unmappedOrientations: string[];
}

export interface DexMoveCard {
  slug: string;
  name: string;
  type: string | null;
  damage: number;
  cost: string[];
  usableBy: string | null;
  effectTexts: string[];
  charaEffects: DexCharaEffect[];
  products: string[];
  unmappedTypes: string[];
  charaSpinCount: number | null;
}

function orientationsOf(block: string): { orientations: Orientation[]; unmapped: string[] } {
  const names = [...block.matchAll(/class="badge orientation"[^>]*>([^<]+)</g)].map((m) => m[1].trim());
  const orientations: Orientation[] = [];
  const unmapped: string[] = [];
  for (const n of names) {
    const mapped = ORIENTATION_MAP[n];
    if (mapped) orientations.push(...mapped);
    else unmapped.push(n);
  }
  return { orientations, unmapped };
}

export function parseMoveCard(html: string, slug: string): DexMoveCard {
  const name = /<h1[^>]*>([^<]+)<\/h1>/.exec(html)?.[1]?.trim() ?? slug;
  const hero = /<section class="detail-hero"([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
  const rawType = /<span class="type [A-Z]+"[^>]*>([^<]+)<\/span>/.exec(hero)?.[1]?.trim() ?? "";
  const unmappedTypes: string[] = [];
  const type = TYPE_MAP[rawType] ?? null;
  if (rawType && !type) unmappedTypes.push(rawType);

  const damage = parseInt(/<div class="stat"[^>]*>[\s\S]*?<strong[^>]*>(\d+)<\/strong>/.exec(hero)?.[1] ?? "0", 10) || 0;
  const usableBy = /使用可能:\s*([^<]+)</.exec(hero)?.[1]?.trim() ?? null;

  const reqBlock = /要求エネルギー([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? "";
  const cost: string[] = [];
  for (const m of reqBlock.matchAll(/<span class="type [A-Z]+"[^>]*><span[^>]*>([^<]+)<\/span>(?:<span class="quantity"[^>]*>×(\d+)<\/span>)?/g)) {
    const t = TYPE_MAP[m[1].trim()];
    if (!t) { unmappedTypes.push(m[1].trim()); continue; }
    for (let i = 0; i < (parseInt(m[2] ?? "1", 10) || 1); i++) cost.push(t);
  }

  const effectBlock = /<h2[^>]*>ワザ効果<\/h2>[\s\S]*?<div class="card data-list"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? "";
  const effectTexts = [...effectBlock.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
    .map((m) => strip(m[1]))
    .filter((t) => t && t !== "ワザ効果はありません。");

  const charaEffects: DexCharaEffect[] = [];
  for (const m of html.matchAll(/<article class="card effect-entry"[^>]*>([\s\S]*?)<\/article>/g)) {
    const block = m[1];
    const text = strip(block.split('<div class="orientation-box"')[0]);
    const { orientations, unmapped } = orientationsOf(block);
    charaEffects.push({ text, orientations, unmappedOrientations: unmapped });
  }

  const products = [...new Set([...html.matchAll(/href="\/products\/([^"#?]+)"/g)].map((m) => m[1]))];
  const spin = /キャラコロを合計(\d+)回振る/.exec(effectTexts.join(" "))?.[1];
  return {
    slug,
    name,
    type,
    damage,
    cost,
    usableBy,
    effectTexts,
    charaEffects,
    products,
    unmappedTypes,
    charaSpinCount: spin ? Number(spin) : null,
  };
}

export interface DexProduct {
  slug: string;
  name: string;
  kind: string;
  moveCards: string[];
  charaCards: string[];
}

export function parseProduct(html: string, slug: string): DexProduct {
  const name = /<h1[^>]*>([^<]+)<\/h1>/.exec(html)?.[1]?.trim() ?? slug;
  const kind = /<p class="eyebrow"[^>]*>([^<]+)<\/p>/.exec(html)?.[1]?.trim() ?? "";
  const moveCards = [...new Set([...html.matchAll(/href="\/move-cards\/([^"#?]+)"/g)].map((m) => m[1]))];
  const charaCards = [...new Set([...html.matchAll(/href="\/character-cards\/([^"#?]+)"/g)].map((m) => m[1]))];
  return { slug, name, kind, moveCards, charaCards };
}

export interface DexCharacterCard {
  slug: string;
  name: string;
  type: string | null;
  hp: number;
  weakness: string | null;
  weaknessDamage: number;
  products: string[];
}

export function parseCharacterCard(html: string, slug: string): DexCharacterCard {
  const hero = /<section class="detail-hero"([\s\S]*?)<\/section>/.exec(html)?.[1] ?? "";
  const name = /<h1[^>]*>([^<]+)<\/h1>/.exec(hero)?.[1]?.trim() ?? slug;
  const rawType = /<span class="type [A-Z]+"[^>]*>([^<]+)<\/span>/.exec(hero)?.[1]?.trim() ?? "";
  // 「弱点」の <p> に限定する（ヒーロー先頭のポケモン自身のタイプと取り違えない）
  const weakBlock = /<p>弱点([\s\S]*?)<\/p>/.exec(hero)?.[1] ?? "";
  const weakness = /class="type [A-Z]+"[^>]*>([^<]+)<\/span>[\s\S]*?class="modifier"[^>]*>([+-]\d+)</.exec(weakBlock);
  return {
    slug,
    name,
    type: TYPE_MAP[rawType] ?? null,
    hp: parseInt(/<div class="stat"[^>]*>[\s\S]*?<strong[^>]*>(\d+)<\/strong>/.exec(hero)?.[1] ?? "0", 10) || 0,
    weakness: weakness ? (TYPE_MAP[weakness[1].trim()] ?? null) : null,
    weaknessDamage: weakness ? Math.abs(parseInt(weakness[2], 10)) : 0,
    products: [...new Set([...html.matchAll(/href="\/products\/([^"#?]+)"/g)].map((m) => m[1]))],
  };
}

// ---- 効果文 → effect_type の推定 ----
// 句読点・空白・全角数字の揺れを潰して形だけで照合し、値は原文の数字を順に使う。
// カード固有の情報（基本ダメージ・合計振り回数・同キャラのワザ ID）は ctx で渡す。

export interface InferContext {
  damage?: number;
  charaSpinCount?: number;
  selfOrientations?: Orientation[];
  resolveWazaId?: (name: string) => string | null;
}

const asciiDigits = (text: string) =>
  text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const canon = (text: string) => asciiDigits(text).replace(/[、。，．\s\[\]（）()]/g, "").replace(/\d+/g, "N").trim();

const ORIENTATION_TOKENS = /(逆立ち|横向き|仰向け|うつぶせ|立ち)/g;

const FACE_TOKENS = /([立上下左右逆](?:[,、][立上下左右逆])+)/;
const WIKI_FACE_TOKENS = /([直仰俯右左逆]{2,})/;
const WIKI_ORI: Record<string, Orientation> = { 直: "立", 仰: "上", 俯: "下", 右: "右", 左: "左", 逆: "逆" };

const orientationsIn = (text: string): Orientation[] | null => {
  const out: Orientation[] = [];
  for (const m of text.matchAll(ORIENTATION_TOKENS)) out.push(...ORIENTATION_MAP[m[1]]);
  // アプリ側の表記（立,逆,左,右）も読む。単独の漢字は誤爆するのでカンマ区切りの並びだけ。
  if (!out.length) {
    const faces = FACE_TOKENS.exec(text)?.[1];
    if (faces) out.push(...(faces.split(/[,、]/) as Orientation[]));
  }
  if (!out.length) {
    const wiki = WIKI_FACE_TOKENS.exec(text)?.[1];
    if (wiki) out.push(...[...wiki].map((ch) => WIKI_ORI[ch]));
  }
  return out.length ? out : null;
};

export interface InferredEffect {
  type: string;
  value: number;
}

type Rule = {
  re: RegExp;
  to: (nums: number[], text: string, ctx: InferContext) => InferredEffect | null;
};

const RULES: Rule[] = [
  { re: /^Nダメージ追加$/, to: ([n]) => ({ type: "DAMAGE_EXTRA", value: n }) },
  { re: /^Nダメージを?与える$/, to: ([n]) => ({ type: "DAMAGE_EXTRA", value: n }) },
  { re: /^このポケモンにもNダメージ(追加)?$/, to: ([n]) => ({ type: "DAMAGE_SELF", value: n }) },
  { re: /^このポケモンのHPをN回復する$/, to: ([n]) => ({ type: "DAMAGE_SELF", value: -n }) },
  { re: /^さらにN回復する$/, to: ([n]) => ({ type: "DAMAGE_SELF", value: -n }) },
  // 既存データが -120 を「自分へのダメージを打ち消す」番兵にしているので合わせる
  { re: /^このワザの自分へのダメージをなくす$/, to: () => ({ type: "DAMAGE_SELF", value: -120 }) },
  { re: /^このワザは弱点を計算しない$/, to: () => ({ type: "SPECIAL_IGNORE_WEAKNESS", value: 0 }) },
  { re: /^このワザは失敗する$/, to: (_n, _t, ctx) => ({ type: "DAMAGE_EXTRA", value: -(ctx.damage ?? 0) }) },
  { re: /^次の相手の番このポケモンが受けるダメージを-Nする$/, to: ([n]) => ({ type: "MOD_REDUCE_TAKEN", value: -n }) },
  { re: /^受けるダメージをさらに-Nする$/, to: ([n]) => ({ type: "MOD_REDUCE_TAKEN", value: -n }) },
  { re: /^次の相手の番このポケモンはワザのダメージを受けない$/, to: () => ({ type: "MOD_NULLIFY_TAKEN", value: 0 }) },
  { re: /^次の相手の番相手はキャラコロを振れない$/, to: () => ({ type: "MOD_CHARADICE_ENEMY", value: -1 }) },
  {
    re: /^次の相手の番相手のエネコロをN個少なくするさらにキャラコロ(も触れない|も振れない|を振れない)$/,
    to: ([n]) => ({ type: "MOD_DICE-CHARADICE_ENEMY", value: -n }),
  },
  {
    re: /^次の相手の番相手のエネコロをN個少なくする次の自分の番自分のエネコロをN個多くする$/,
    to: ([n]) => ({ type: "MOD_DICE_STEAL", value: n }),
  },
  { re: /^次の相手の番相手の(振る)?エネコロをN個少なくする$/, to: ([n]) => ({ type: "MOD_DICE_ENEMY", value: -n }) },
  { re: /^次の自分の番自分のエネコロをN個多くする$/, to: ([n]) => ({ type: "MOD_DICE_SELF", value: n }) },
  { re: /^次の自分の番自分の(振る)?エネコロをN個少なくする$/, to: ([n]) => ({ type: "MOD_DICE_SELF", value: -n }) },
  { re: /^このワザで与えるダメージはN倍になる$/, to: ([n]) => ({ type: "DAMAGE_MULTIPLY", value: n }) },
  {
    re: /^エネコロで出た(炎|ほのお|雷|かみなり|水|みず|草|くさ|超|ちょう|闘|かくとう|悪|あく|鋼|はがね|空|ひこう|無|無色)エネルギーの数×Nダメージ追加$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_ENE", value: n }),
  },
  {
    re: /^前の相手の番相手のワザのエネコロが失敗していたならNダメージ追加$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_DICE_MISS_ENEMY", value: n }),
  },
  {
    re: /^前の自分の番自分のワザのエネコロが失敗していたならNダメージ追加$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_DICE_MISS_SELF", value: n }),
  },
  {
    re: /^前の自分の番「(.+?)」のエネコロが成功していたならNダメージ追加$/,
    to: ([n], text, ctx) => {
      const id = ctx.resolveWazaId?.(text.match(/「(.+?)」/)?.[1] ?? "");
      return id ? { type: `DAMAGE_EXTRA_DICE_SUCCESS_SELF_${id}`, value: n } : null;
    },
  },
  {
    re: /^前の自分の番「(.+?)」のエネコロが成功していたならこのポケモンのHPをN回復する$/,
    to: ([n], text, ctx) => {
      const id = ctx.resolveWazaId?.(text.match(/「(.+?)」/)?.[1] ?? "");
      return id ? { type: `DAMAGE_SELF_DICE_SUCCESS_SELF_${id}`, value: -n } : null;
    },
  },
  {
    re: /^次の相手の番相手が使うワザのキャラコロで.+が出たならそのワザは失敗する$/,
    to: (_n, text) => {
      const o = orientationsIn(text);
      return o ? { type: `SPECIAL_FAIL_ON_OPPONENT_CHARA_${o.join(",")}`, value: 0 } : null;
    },
  },
  {
    re: /^次の相手の番相手のキャラコロの向きを.+にする$/,
    to: (_n, text) => {
      const ch = /向きを([直仰俯右左逆])にする/.exec(text)?.[1];
      const o = orientationsIn(text) ?? (ch ? [WIKI_ORI[ch]] : null);
      return o ? { type: `FIX_CHARADICE_ENEMY_${o.join(",")}`, value: 1 } : null;
    },
  },
  {
    re: /^相手[のも]キャラコロを振って.+が出たならNダメージ追加$/,
    to: ([n], text) => {
      const o = orientationsIn(text);
      return o ? { type: `DAMAGE_EXTRA_CHARADICE_ENEMY_${o.join(",")}`, value: n } : null;
    },
  },
  {
    re: /^相手のワザをNつ選ぶ次の相手の番そのワザは使えない$/,
    to: ([n]) => ({ type: "SPECIAL_BIND_WAZA", value: n }),
  },
  {
    re: /^相手はエネコロをN個振る一番多く出たタイプのエネルギーの数×Nダメージ追加$/,
    to: (nums) => ({ type: "DAMAGE_BY_ENEMY_3DICE", value: nums[nums.length - 1] }),
  },
  {
    re: /^相手はキャラコロをN回振って.+が出るたびに?Nダメージ追加$/,
    to: (nums, text) => {
      const o = orientationsIn(text);
      return o ? { type: `DAMAGE_EXTRA_CHARADICE_${nums[0]}COMBO_ENEMY_${o.join(",")}`, value: nums[nums.length - 1] } : null;
    },
  },
  {
    re: /^このポケモンの残りHPがN以下ならNダメージ追加$/,
    to: (nums) => ({ type: `DAMAGE_EXTRA_${nums[0]}HP_LOW`, value: nums[1] }),
  },
  {
    re: /^このポケモンの残りHPがN以下なら次の相手の番このポケモンが受けるダメージを-Nする$/,
    to: (nums) => ({ type: `MOD_REDUCE_TAKEN_${nums[0]}HP_LOW`, value: -nums[1] }),
  },
  {
    re: /^もうN回「.+」を使う(失敗するまで(?:くり|繰り)返せる)?$/,
    to: ([n]) => ({ type: "SPECIAL_REPEAT", value: n }),
  },
  {
    re: /^Nダメージ追加もうN回キャラコロを振る(失敗するまで(?:くり|繰り)返せる)?$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_CHARADICE_REPEAT", value: n }),
  },
  {
    re: /^このワザでキャラコロが成功するたびNダメージ追加$/,
    to: ([n], _t, ctx) =>
      ctx.charaSpinCount ? { type: `DAMAGE_EXTRA_${ctx.charaSpinCount}CHARADICE`, value: n } : null,
  },
  {
    re: /^このワザは進化サイコロとキャラコロを同時に振り進が出たら進化/,
    to: (nums) => ({ type: "SPECIAL_EVOLUTION", value: nums[nums.length - 1] }),
  },
  {
    re: /^もうN回自分の番を行う(進化サイコロが失敗でも行う)?$/,
    to: () => ({ type: "SPECIAL_EXTRA_TURN", value: 1 }),
  },
  {
    re: /^エネコロで出た(草|くさ)エネルギーの数N個につきこのポケモンのHPをN回復する$/,
    to: (nums) => ({ type: "DAMAGE_SELF_BY_ENE_くさ", value: -nums[nums.length - 1] }),
  },
  {
    re: /^次の相手の番このポケモンが受けるダメージをこのワザのエネコロで出た(水|みず)エネルギーの数N個につき-Nする$/,
    to: (nums) => ({ type: "MOD_REDUCE_TAKEN_BY_ENE_みず", value: -nums[nums.length - 1] }),
  },
  {
    re: /^次の相手の番相手が使うワザのキャラコロで.+が出たならそのワザのダメージを受けない(ダメージ以外の効果は受ける)?$/,
    to: (_n, text) => {
      const o = orientationsIn(text);
      return o ? { type: `MOD_NULLIFY_DAMAGE_ON_FACE_${o.join(",")}`, value: 0 } : null;
    },
  },
  {
    re: /^相手が竜タイプならNダメージ追加$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_IF_TYPE_ドラゴン", value: n }),
  },
  {
    re: /^次の自分の番キャラコロをN回振りなおせる$/,
    to: ([n]) => ({ type: "SPECIAL_REROLL_CHARA", value: n }),
  },
  {
    re: /^N回ではなくN回振りなおせる$/,
    to: (nums) => ({ type: "SPECIAL_REROLL_CHARA", value: nums[nums.length - 1] }),
  },
  {
    re: /^このポケモンのHPをすべて回復する$/,
    to: () => ({ type: "DAMAGE_SELF_ALL", value: 0 }),
  },
  {
    re: /^自分のエネコロをN個選びカスタムチップを好きなだけつけ替える(自分の持っているカスタムチップを使う)?$/,
    to: () => ({ type: "SPECIAL_SWAP_CHIP", value: 0 }),
  },
  {
    re: /^次の相手のワザで振ったエネコロをN個選び振りなおさせる(振りなおすエネコロは自分が選ぶ)?$/,
    to: ([n]) => ({ type: "SPECIAL_REROLL_ENEMY_ENE", value: n }),
  },
  {
    re: /^次の相手の番相手が使うワザは自分が選ぶ$/,
    to: () => ({ type: "SPECIAL_CHOOSE_ENEMY_MOVE", value: 0 }),
  },
  {
    re: /^次の相手の番このポケモンが受けるダメージがN以下ならそのダメージを受けない$/,
    to: ([n]) => ({ type: `MOD_NULLIFY_TAKEN_MAX_${n}`, value: 0 }),
  },
  {
    re: /^前の相手の番このポケモンがワザのダメージを受けていないならNダメージ追加$/,
    to: ([n]) => ({ type: "DAMAGE_EXTRA_IF_NO_DAMAGE_LAST", value: n }),
  },
  {
    re: /^このワザはキャラコロを合計N回振る$/,
    // アプリに対応するハンドラが無い指示文（既存データも type なし）
    to: () => ({ type: "", value: 0 }),
  },
  {
    re: /^相手が最後に選んだワザに[か書]かれているダメージを相手に与える選んだワザのキャラコロの効果は無視する$/,
    to: () => ({ type: "DAMAGE_COPY_LAST", value: 1 }),
  },
  {
    re: /^次の自分の番自分が振るキャラコロの向きをこのワザで出たキャラコロの向きにする$/,
    to: (_n, _t, ctx) =>
      ctx.selfOrientations?.length
        ? { type: `FIX_CHARADICE_SELECT_SELF_${ctx.selfOrientations.join(",")}`, value: 1 }
        : null,
  },
];

/** 効果文を推定する。推定できなければ null（未判定として必ず報告する）。 */
export function inferEffect(text: string, ctx: InferContext = {}): InferredEffect | null {
  const normalized = canon(text);
  const nums = (asciiDigits(text).match(/\d+/g) ?? []).map(Number);
  for (const rule of RULES) {
    if (rule.re.test(normalized)) return rule.to(nums, normalized, ctx);
  }
  return null;
}
