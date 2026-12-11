// plakoro-dex.com のサーバー描画 HTML から、アプリ用データの下書きを作る。
// robots.txt: Allow: / , Disallow: /api/ → /api/ は呼ばない。1 秒 1 リクエスト。
// 出力: draft/dex-draft.json（まだ data/plakoro-data.json には入れない）

import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { parseCharacterCard, parseMoveCard, parseProduct, type DexMoveCard } from "./dex/parse";
import { collectIssues, diffMoves, guessEffects } from "./dex/diff";
import { load } from "../src/data";
import existing from "../data/plakoro-data.json";

const BASE = "https://plakoro-dex.com";
const CACHE = ".cache/dex";
const OUT = "draft";
const DELAY_MS = 1100;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastFetch = 0;
// sitemap は新しい商品を拾う入口なので、キャッシュを使わず毎回取り直す
// 429/5xx は 1 回だけ待って再試行する。応答が止まっても全体がぶら下がらないよう timeout を付ける。
async function request(path: string): Promise<Response> {
  const init = {
    headers: { "user-agent": "plakoro-battle-data-draft/1.0 (personal use)" },
    signal: AbortSignal.timeout(20_000),
  };
  const first = await fetch(BASE + path, init);
  if (first.ok) return first;
  if (first.status === 429 || first.status >= 500) {
    await sleep(5_000);
    const second = await fetch(BASE + path, init);
    if (second.ok) return second;
    throw new Error(`${second.status} ${path}`);
  }
  throw new Error(`${first.status} ${path}`);
}

async function getHtml(path: string, fresh = false): Promise<string> {
  const file = join(CACHE, path.replace(/^\//, "").replace(/\//g, "__") + ".html");
  if (!fresh && existsSync(file)) return Bun.file(file).text();
  const wait = lastFetch + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastFetch = Date.now();
  const res = await request(path);
  const html = await res.text();
  // 空 body をキャッシュすると壊れたページが固定されるので書かない
  if (!html.trim()) throw new Error(`空のレスポンス ${path}`);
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
  if (moveUrls.length === 0) throw new Error("sitemap にワザカードが 1 件も無い（サイト構造の変更か取得失敗）");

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
    draft.unmatched.push(...collectIssues(card, idByName));
    const { guesses, issues } = guessEffects(card, idByName);
    draft.unmatched.push(...issues);
    draft.moveCards.push({ ...card, effectGuess: guesses });
  }

  for (const url of productUrls) {
    const html = await fetchOrNull(url);
    if (!html) continue;
    const p = parseProduct(html, url.replace("/products/", ""));
    // 書籍・キャラコロ単品はカードを持たないのが正常。カード入り商品だけ欠けを異常とする
    const hasCards = ["STARTER_SET", "EXPLORATION_SET", "CARD_PACK", "CHARACTER_DIE_SET"].includes(p.kind);
    if (hasCards && !p.moveCards.length && !p.charaCards.length) {
      draft.unmatched.push({ where: p.slug, text: p.name, reason: "商品の収録カードが取れない" });
    }
    draft.products.push({ slug: p.slug, name: p.name, kind: p.kind, moveCards: p.moveCards.length, charaCards: p.charaCards.length });
  }

  for (const url of charaUrls) {
    const html = await fetchOrNull(url);
    if (!html) continue;
    const c = parseCharacterCard(html, url.replace("/character-cards/", ""));
    if (!c.type || !c.hp || !c.weakness) {
      draft.unmatched.push({ where: c.slug, text: c.name, reason: "キャラカードの項目が取れない" });
    }
    draft.characterCards.push({ slug: c.slug, name: c.name, type: c.type, hp: c.hp, weakness: c.weakness, weaknessDamage: c.weaknessDamage });
  }

  await mkdir(OUT, { recursive: true });
  await Bun.write(join(OUT, "dex-draft.json"), JSON.stringify(draft, null, 1) + "\n");

  // 既存データとの突き合わせ（正規化はアプリ本体と同じ load() を通す）
  const existingMoves = Object.values(load(existing as never).MOVES);
  const missing = diffMoves(draft.moveCards, existingMoves);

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
