# データの出典

`data/plakoro-data.json` の各カードがどこから来たかの一覧。
「図鑑 draft に無い」と言われたときに、出典を辿るためのもの。

## 取り込み元

| 出典 | URL | 使い方 |
| --- | --- | --- |
| プラコロ wiki | https://w.atwiki.jp/purakoro/ | カード・ルール・確率の一次情報 |
| ポケモンずかん（公式） | https://zukan.pokemon.co.jp/ | キャラ画像の URL |
| plakoro-dex | https://plakoro-dex.com/ | `scripts/fetch-dex.ts` の取得元（差分確認） |

## セット別

| セット | キャラ | ワザ | 出典 |
| --- | --- | --- | --- |
| スタートセット 01〜09 | STC01〜STC09 | STW01〜STW09 | wiki（各ポケモンのページ） |
| たんけんボックス 01 | EBC01-001〜006 | EBW01 | wiki |
| プロモ / 体験会パック | — | PRW01 | wiki |
| 進化セット 01〜03 | STC01-002/003, STC02-002/003, STC03-002/003 | EVW01-001〜039 | wiki pages/215〜217 |
| スタートセット 10・11 | STC10-001, STC11-001 | STW10, STW11 | wiki pages/204, 205 |
| たんけんボックス 02 | TBC02-001〜006 | TBW02 | wiki pages/206〜211 |

## 注意

- plakoro-dex の draft（127 枚）は、進化セット以降を収録していない。
  そのため `tests/dex.test.ts` の照合は「draft にあるカード」だけが対象。
  図鑑に無いセットは、この表の wiki ページを出典とする。
- 数値・効果文は wiki の表を写している。判断が分かれる裁定は `docs/rules.md` にまとめる。
- 画像は公式ずかんの URL を参照するだけで、リポジトリには同梱しない。
