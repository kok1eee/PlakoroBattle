// plakoro-dex.com のサーバー描画 HTML から、アプリ用データの下書きを作る。
// robots.txt: Allow: / , Disallow: /api/ → /api/ は呼ばない。1 秒 1 リクエスト。
// 出力: draft/dex-draft.json（まだ data/plakoro-data.json には入れない）

import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  inferEffect,
  parseCharacterCard,
  parseMoveCard,
  parseProduct,
  type DexMoveCard,
} from "./dex/parse";
import { load } from "../src/data";
import existing from "../data/plakoro-data.json";

const BASE = "https://plakoro-dex.com";
const CACHE = ".cache/dex";
const OUT = "draft";
const DELAY_MS = 1100;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastFetch = 0;
// sitemap は新しい商品を拾う入口なので、キャッシュを使わず毎回取り直す
async function getHtml(path: string, fresh = false): Promise<string> {
  const file = join(CACHE, path.replace(/^\//, "").replace(/\//g, "__") + ".html");
  if (!fresh && existsSync(file)) return Bun.file(file).text();
  const wait = lastFetch + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetch = Date.now();
  const res = await fetch(BASE + path, { headers: { "user-agent": "plakoro-battle-data-draft/1.0 (personal use)" } });
  if (!res.ok) throw new Error(`${res.status} ${path}`);
  const html = await res.text();
  await mkdir(CACHE, { recursive: true });
  await Bun.write(file, html);
  return html;
}

interface Draft {
  generatedAt: string;
  source: string;
  moveCards: Array<DexMoveCard & { effectGuess: Array<{ text: string; type: string | null; value: number | null }> }>;
  products: Array<{ slug: string; name: string; kind: string; moveCards: number; charaCards: number }>;
  characterCards: Array<{ slug: string; name: string; type: string | null; hp: number; weakness: string | null; weaknessDamage: number }>;
  unmatched: Array<{ where: string; text: string; reason: string }>;
}

const idByName = new Map(existing.waza.map((w) => [`${w.chara_name}|${w.waza_name}`, w.id]));

async function main() {
  const sitemap = await getHtml("/sitemap.xml", true);
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(BASE, ""));
  const moveUrls = locs.filter((p) => p.startsWith("/move-cards/"));
  const productUrls = locs.filter((p) => p.startsWith("/products/"));
  const charaUrls = locs.filter((p) => p.startsWith("/character-cards/"));
  console.log(`sitemap: moves=${moveUrls.length} products=${productUrls.length} characterCards=${charaUrls.length}`);

  const draft: Draft = {
    generatedAt: new Date().toISOString().slice(0, 10),
    source: `${BASE} (robots.txt 準拠。/api/ は使用しない)`,
    moveCards: [],
    products: [],
    characterCards: [],
    unmatched: [],
  };

  const failures: string[] = [];
  const fetchOrNull = async (url: string) => {
    try {
      return await getHtml(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      failures.push(url);
      draft.unmatched.push({ where: url, text: msg, reason: "取得失敗" });
      return null;
    }
  };

  for (const url of moveUrls) {
    const slug = url.replace("/move-cards/", "");
    const html = await fetchOrNull(url);
    if (!html) continue;
    const card = parseMoveCard(html, slug);
    if (!card.usableBy) draft.unmatched.push({ where: slug, text: card.name, reason: "使用可能が不明" });
    for (const t of card.unmappedTypes) draft.unmatched.push({ where: slug, text: t, reason: "未知のタイプ" });
    for (const ce of card.charaEffects) {
      for (const o of ce.unmappedOrientations) draft.unmatched.push({ where: slug, text: o, reason: "未知の向き" });
    }
    const ctx = {
      damage: card.damage,
      charaSpinCount: card.charaSpinCount ?? undefined,
      selfOrientations: card.charaEffects[0]?.orientations,
      resolveWazaId: (name: string) => {
        const hit = idByName.get(`${card.usableBy}|${name}`);
        return hit ?? null;
      },
    };
    const effectGuess = card.charaEffects.map((ce) => {
      const g = inferEffect(ce.text, ctx);
      if (!g) draft.unmatched.push({ where: slug, text: ce.text, reason: "キャラコロ効果の未対応文" });
      return { text: ce.text, type: g?.type ?? null, value: g?.value ?? null };
    });
    for (const text of card.effectTexts) {
      const g = inferEffect(text, ctx);
      if (!g) draft.unmatched.push({ where: slug, text, reason: "ワザ効果の未対応文" });
    }
    draft.moveCards.push({ ...card, effectGuess });
  }

  for (const url of productUrls) {
    const html = await fetchOrNull(url);
    if (!html) continue;
    const p = parseProduct(html, url.replace("/products/", ""));
    draft.products.push({ slug: p.slug, name: p.name, kind: p.kind, moveCards: p.moveCards.length, charaCards: p.charaCards.length });
  }

  for (const url of charaUrls) {
    const html = await fetchOrNull(url);
    if (!html) continue;
    const c = parseCharacterCard(html, url.replace("/character-cards/", ""));
    draft.characterCards.push({ slug: c.slug, name: c.name, type: c.type, hp: c.hp, weakness: c.weakness, weaknessDamage: c.weaknessDamage });
  }

  await mkdir(OUT, { recursive: true });
  await Bun.write(join(OUT, "dex-draft.json"), JSON.stringify(draft, null, 1) + "\n");

  // 既存データとの突き合わせ（正規化はアプリ本体と同じ load() を通す）
  const key = (name: string, move: string, type: string, dmg: number, cost: string[]) =>
    [name, move, type, dmg, [...cost].sort().join(",")].join("|");
  const existingMoves = Object.values(load(existing as never).MOVES);
  const have = new Set(existingMoves.map((m) => key(m.chara_name, m.name, m.type, m.baseDamage, m.cost)));
  const missing = draft.moveCards.filter(
    (c) => c.usableBy && !have.has(key(c.usableBy, c.name, c.type ?? "", c.damage, c.cost)),
  );

  console.log(`moveCards=${draft.moveCards.length} products=${draft.products.length} characterCards=${draft.characterCards.length}`);
  console.log(`existing=${existing.waza.length} 図鑑にあって既存に無い候補=${missing.length} 未判定=${draft.unmatched.length}`);
  for (const m of missing) console.log(`  + ${m.usableBy} / ${m.name} / ${m.type} / ${m.damage} / [${m.cost.join(",")}] / ${m.slug}`);
  const byReason = new Map<string, number>();
  for (const u of draft.unmatched) byReason.set(u.reason, (byReason.get(u.reason) ?? 0) + 1);
  for (const [r, n] of byReason) console.log(`  未判定 ${r}: ${n}`);
  if (failures.length) {
    console.error(`取得に失敗: ${failures.length} 件（draft は残りの結果で書き出した）`);
    process.exitCode = 1;
  }
}

await main();
