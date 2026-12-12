import { describe, expect, it } from "vitest";
import { inferEffect, parseCharacterCard, parseMoveCard, parseProduct } from "../scripts/dex/parse";
import { collectIssues, diffMoves, guessEffects, moveKey } from "../scripts/dex/diff";

const hero = (type: string, name: string, cost: string, damage: number, usable: string) => `
<section class="detail-hero" data-astro-cid="x"><div>
<span class="type LIGHTNING">${type}</span><h1>${name}</h1>
<p>要求エネルギー <span class="energy-requirements" aria-label="雷3">${cost}</span></p>
<p>使用可能: ${usable}</p></div>
<div class="stat"><span>基本</span><strong>${damage}</strong><small>ダメージ</small></div></section>`;

const movePage = `
${hero("雷", "10まんボルト", '<span class="type LIGHTNING"><span>雷</span><span class="quantity">×3</span></span>', 30, "ピカチュウ")}
<section class="section"><h2>ワザ効果</h2><div class="card data-list"><p>ワザ効果はありません。</p></div></section>
<section class="section"><h2>キャラコロ効果</h2><div class="data-list">
<article class="card effect-entry"><p>30ダメージ追加。</p><div class="orientation-box"><strong>効果が適用される向き</strong>
<div class="meta"><span class="badge orientation">立ち</span><span class="badge orientation">横向き</span></div></div></article>
<article class="card effect-entry"><p>次の自分の番、自分のエネコロを2個少なくする。</p><div class="orientation-box">
<div class="meta"><span class="badge orientation">逆立ち</span><span class="badge orientation">仰向け</span><span class="badge orientation">うつぶせ</span></div></div></article>
</div></section>
<a class="card" href="/products/plakoro-start-pikachu-04">x</a>
<a class="card" href="/products/plakoro-experience-move-card-pack-vol-0-1">y</a>`;

describe("parseMoveCard", () => {
  const card = parseMoveCard(movePage, "thunderbolt-starter-pikachu-04");

  it("ヒーローの基本情報を取る", () => {
    expect(card).toMatchObject({ name: "10まんボルト", type: "かみなり", damage: 30, usableBy: "ピカチュウ" });
    expect(card.cost).toEqual(["かみなり", "かみなり", "かみなり"]);
  });
  it("「ワザ効果はありません」は効果として扱わない", () => expect(card.effectTexts).toEqual([]));
  it("向きを 6 面に展開する", () => {
    expect(card.charaEffects[0]).toMatchObject({ text: "30ダメージ追加。", orientations: ["立", "右", "左"] });
    expect(card.charaEffects[1].orientations).toEqual(["逆", "上", "下"]);
  });
  it("入手商品を重複なく取る", () => expect(card.products).toHaveLength(2));
});

describe("parseProduct / parseCharacterCard", () => {
  it("商品のワザカードとキャラカードを数える", () => {
    const p = parseProduct(
      `<p class="eyebrow">CARD_PACK</p><h1>体験会</h1><a href="/move-cards/a">a</a><a href="/move-cards/b">b</a><a href="/character-cards/c">c</a>`,
      "x",
    );
    expect(p).toMatchObject({ name: "体験会", kind: "CARD_PACK", moveCards: ["a", "b"], charaCards: ["c"] });
  });
  it("キャラカードの HP と弱点を取る", () => {
    const c = parseCharacterCard(
      `<section class="detail-hero"><span class="type LIGHTNING">雷</span><h1>ピカチュウ</h1>
<p>弱点 <span class="weaknesses"><span class="weakness"><span class="type FIGHTING">闘</span><strong class="modifier">+20</strong></span></span></p>
<div class="stat"><span>HP</span><strong>120</strong></div></section>`,
      "starter-pikachu-04",
    );
    expect(c).toMatchObject({ name: "ピカチュウ", type: "かみなり", hp: 120, weakness: "かくとう", weaknessDamage: 20 });
  });
});

describe("inferEffect", () => {
  it("数字を値に写す", () => {
    expect(inferEffect("30ダメージ追加。")).toEqual({ type: "DAMAGE_EXTRA", value: 30 });
    expect(inferEffect("このポケモンにも30ダメージ。")).toEqual({ type: "DAMAGE_SELF", value: 30 });
    expect(inferEffect("このポケモンのHPを30回復する。")).toEqual({ type: "DAMAGE_SELF", value: -30 });
  });
  it("軽減は負の値", () => {
    expect(inferEffect("次の相手の番、このポケモンが受けるダメージを-20する。")).toEqual({ type: "MOD_REDUCE_TAKEN", value: -20 });
  });
  it("HP しきい値を型名に埋める", () => {
    expect(inferEffect("このポケモンの残りHPが40以下なら、50ダメージ追加。")).toEqual({ type: "DAMAGE_EXTRA_40HP_LOW", value: 50 });
  });
  it("向きを型名に埋める", () => {
    expect(inferEffect("相手のキャラコロを振って、[逆立ち][うつぶせ]が出たなら、60ダメージ追加。")).toEqual({
      type: "DAMAGE_EXTRA_CHARADICE_ENEMY_逆,下",
      value: 60,
    });
  });
  it("全角数字も読む", () => expect(inferEffect("４０ダメージ追加。")).toEqual({ type: "DAMAGE_EXTRA", value: 40 }));
  it("知らない文は null（未判定として報告される）", () => expect(inferEffect("このポケモンはとてもつよい。")).toBeNull());
  it("文脈なしでは推定できない文が既知の 7 件だけ（増えたら規則の退行）", async () => {
    const data = (await import("../data/plakoro-data.json")).default as unknown as { waza: Array<Record<string, unknown>> };
    const texts = new Set<string>();
    for (const w of data.waza) {
      for (const k of ["waza_effect", "chara_effect1", "chara_effect2", "chara_effect3"]) {
        if (typeof w[k] === "string" && w[k]) texts.add(w[k] as string);
      }
    }
    // これらはカード固有の情報（合計振り回数・同キャラのワザ ID・向き）が無いと決まらない
    const known = [
      "このワザでキャラコロが成功するたび、30ダメージ追加",
      "このワザでキャラコロが成功するたび、20ダメージ追加。",
      "前の自分の番、「どくガス」のエネコロが成功していたなら、このポケモンのHPを30回復する。",
      "前の自分の番、「どくガス」のエネコロが成功していたなら、30ダメージ追加。",
      "次の自分の番、自分が振るキャラコロの向きをこのワザで出たキャラコロの向きにする。",
      "このワザでキャラコロが成功するたび、50ダメージ追加。",
      "このワザでキャラコロが成功するたび、40ダメージ追加。",
    ];
    expect([...texts].filter((t) => !inferEffect(t)).sort()).toEqual([...known].sort());
  });
  it("文脈を渡すと推定できる", () => {
    expect(inferEffect("このワザでキャラコロが成功するたび、30ダメージ追加", { charaSpinCount: 3 })).toEqual({
      type: "DAMAGE_EXTRA_3CHARADICE",
      value: 30,
    });
    expect(inferEffect("前の自分の番、「どくガス」のエネコロが成功していたなら、30ダメージ追加。", { resolveWazaId: () => "EBW01-051" })).toEqual({
      type: "DAMAGE_EXTRA_DICE_SUCCESS_SELF_EBW01-051",
      value: 30,
    });
    expect(
      inferEffect("次の自分の番、自分が振るキャラコロの向きをこのワザで出たキャラコロの向きにする。", {
        selfOrientations: ["立", "上", "右", "左"],
      }),
    ).toEqual({ type: "FIX_CHARADICE_SELECT_SELF_立,上,右,左", value: 1 });
  });
});

describe("未判定の出力（黙って落とさない）", () => {
  const card = parseMoveCard(movePage, "thunderbolt-starter-pikachu-04");

  it("未知の効果文は必ず issue になる", () => {
    const weird = { ...card, charaEffects: [{ text: "このポケモンはとてもつよい。", orientations: ["立"] as ("立" | "上" | "下" | "右" | "左" | "逆")[], unmappedOrientations: [] }] };
    const { guesses, issues } = guessEffects(weird, new Map());
    expect(guesses[0].type).toBeNull();
    expect(issues).toEqual([{ where: card.slug, text: "このポケモンはとてもつよい。", reason: "キャラコロ効果の未対応文" }]);
  });
  it("使い方が分からないカードは issue になる", () => {
    expect(collectIssues({ ...card, usableBy: null }, new Map())).toEqual([
      { where: card.slug, text: card.name, reason: "使用可能が不明" },
    ]);
  });
  it("未知の向き・未知のタイプも issue になる", () => {
    const issues = collectIssues({ ...card, unmappedTypes: ["ドラゴン"], charaEffects: [{ text: "x", orientations: [], unmappedOrientations: ["よこ"] }] }, new Map());
    expect(issues.map((i) => i.reason)).toEqual(["未知のタイプ", "適用される向きが取れない", "未知の向き"]);
  });
});

describe("図鑑と既存データの突き合わせ", () => {
  const existing = {
    chara_name: "ピカチュウ",
    name: "10まんボルト",
    type: "かみなり",
    baseDamage: 30,
    cost: ["かみなり", "かみなり", "かみなり"],
  };

  it("一致するカードは差分に出ない（順序が違っても同じ扱い）", () => {
    const card = parseMoveCard(movePage, "thunderbolt-starter-pikachu-04");
    expect(moveKey(existing)).toBe(moveKey({ ...existing, cost: [...existing.cost].reverse() }));
    expect(diffMoves([card], [existing])).toEqual([]);
  });
  it("値が違うカードは差分に出る", () => {
    const card = parseMoveCard(movePage, "thunderbolt-starter-pikachu-04");
    expect(diffMoves([card], [{ ...existing, baseDamage: 0 }])).toHaveLength(1);
  });
  it("実データで図鑑の全カードがデータに入っている（回帰）", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const draft = (await import("../draft/dex-draft.json")).default as unknown as { moveCards: ReturnType<typeof parseMoveCard>[]; products: unknown[]; characterCards: unknown[]; unmatched: unknown[] };
    const moves = Object.values(load(raw as never).MOVES);
    expect(draft.moveCards).toHaveLength(127);
    expect(draft.unmatched).toEqual([]);
    expect(diffMoves(draft.moveCards, moves)).toEqual([]);
  });
});

describe("効果の推定が既存データと全件一致する（回帰）", () => {
  it("275 個のキャラコロ効果すべてで type と value が一致", async () => {
    const data = (await import("../data/plakoro-data.json")).default as unknown as {
      waza: Array<Record<string, string | number | null>>;
    };
    const ascii = (t: string) => t.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
    const idByName = new Map(data.waza.map((w) => [`${w.chara_name}|${w.waza_name}`, String(w.id)]));
    const mismatches: string[] = [];
    let checked = 0;

    for (const w of data.waza) {
      const self = String(w.chara_die1 ?? "").split(",").filter(Boolean);
      const spin = /キャラコロを合計(\d+)回振る/.exec(ascii(String(w.waza_effect ?? "")))?.[1];
      const ctx = {
        damage: Number(w.waza_damage) || 0,
        charaSpinCount: spin ? Number(spin) : undefined,
        selfOrientations: self as ("立" | "上" | "下" | "右" | "左" | "逆")[],
        resolveWazaId: (name: string) => idByName.get(`${w.chara_name}|${name}`) ?? null,
      };
      for (const i of [1, 2, 3]) {
        const text = w[`chara_effect${i}`];
        const type = w[`chara_effect_type${i}`];
        if (typeof text !== "string" || typeof type !== "string") continue;
        checked++;
        const g = inferEffect(text, ctx);
        const faces = (t: string) => t.slice(t.lastIndexOf("_") + 1).split(",").sort().join(",");
        const sameType = g && g.type === type ? true : g ? g.type.slice(0, g.type.lastIndexOf("_")) === type.slice(0, type.lastIndexOf("_")) && faces(g.type) === faces(type) : false;
        if (!sameType || g?.value !== Number(w[`chara_effect_value${i}`])) {
          mismatches.push(`${String(w.id)} ${type} -> ${g ? `${g.type}:${g.value}` : "null"}`);
        }
      }
    }
    expect(checked).toBe(275);
    expect(mismatches).toEqual([]);
  });
});

describe("図鑑の向き展開が既存データと一致する（回帰）", () => {
  it("全カードで chara_die と向きが一致（順序は無視）", async () => {
    const { load } = await import("../src/data");
    const raw = (await import("../data/plakoro-data.json")).default;
    const draft = (await import("../draft/dex-draft.json")).default as unknown as { moveCards: ReturnType<typeof parseMoveCard>[] };
    const moves = Object.values(load(raw as never).MOVES);
    const byKey = new Map(moves.map((m) => [`${m.chara_name}|${m.name}|${m.type}|${m.baseDamage}`, m]));
    const sorted = (a: string[]) => [...a].sort().join(",");
    const mismatches: string[] = [];
    let checked = 0;

    for (const card of draft.moveCards) {
      if (!card.usableBy || !card.type) continue;
      const match = byKey.get(`${card.usableBy}|${card.name}|${card.type}|${card.damage}`);
      if (!match) continue;
      // 相手のキャラコロを見る効果は、図鑑の「適用される向き」バッジが本文と一致しない
      //（5 面ぶん並ぶ）ため、向きは型名（..._CHARADICE_ENEMY_...）側で検証する
      if (match.chara.some((e) => e.type.includes("CHARADICE_ENEMY") || e.type.startsWith("FIX_CHARADICE"))) continue;
      checked++;
      // 効果の並び順は図鑑とデータで違うことがあるので、カード内の向きの和集合で比べる
      const dex = [...new Set(card.charaEffects.flatMap((e) => e.orientations))];
      const ours = [...new Set(match.chara.flatMap((e) => e.orientations))];
      if (sorted(dex) !== sorted(ours)) mismatches.push(`${card.slug} 図鑑=[${sorted(dex)}] データ=[${sorted(ours)}]`);
    }
    expect(checked).toBeGreaterThan(110);
    expect(mismatches).toEqual([]);
  });
});
