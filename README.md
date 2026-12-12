# プラコロバトル（メンテナンスフォーク）

プラコロ（ポケモンのコロ玩具）の対戦を判定するブラウザツールです。
元リポジトリの更新が止まっていたため、データ更新を続けられる形にして維持しています。

- 元リポジトリ: [beymetchannel/PlakoroBattle](https://github.com/beymetchannel/PlakoroBattle)
- 公開ページ: https://plakoro-battle.plakoro-battle.workers.dev/
- ホスティング: Cloudflare Workers（静的アセット）。`bun run build && bun run deploy` で反映

## 元リポジトリからの変更点

- Supabase への依存を廃止し、マスターデータを `data/plakoro-data.js` に同梱
  （作者のDBが停止・削除されても動く）
- データ追加・修正用の `data-editor.html` を追加
- 弱点ダメージの参照ミス（`weakness_damage` → `weakness_damage1`）を修正

## 使い方

公開ページを開くだけです。スマホの縦画面にも対応しています。

## データ更新（新商品が出たとき）

1. `bun run dev` で起動し、`/data-editor.html` を開く（公開ページの `/data-editor.html` でも可）
2. 「キャラクター」「ワザ」タブで **＋ 新規追加** または一覧から既存項目を選択
3. 内容を入力して **保存**
4. **plakoro-data.json を書き出す** を押してダウンロード
5. ダウンロードしたファイルで `data/plakoro-data.json` を上書き
6. commit して push すると GitHub Actions が typecheck / test / build して Pages に反映

編集内容はブラウザの localStorage に自動保存されます。「元のデータに戻す」で破棄できます。

## 図鑑から下書きを作る

新商品が出たら、plakoro-dex.com のサーバー描画 HTML からワザカードの下書きを作れます
（`robots.txt` 準拠。`/api/` は使わない。1 秒 1 リクエスト）。

```sh
bun run fetch:dex
```

- `.cache/dex/` に HTML をキャッシュ（個別ページは再取得しない。sitemap は新しい商品を拾うため毎回取得）
- `draft/dex-draft.json` に正規化済みの下書き
- 標準出力に「図鑑にあって `data/plakoro-data.json` に無いカード」と「未判定」（未対応の効果文・未知の向き/タイプ・取得失敗・使用可能が不明）が出る

効果タイプは自動推定しますが、**未判定は必ず一覧に出るので、そのままデータへ入れずに確認**してください。

## エネコロの構成

キャラ選択画面の「エネコロ: ○○ N面（設定）」から、実物どおりに組めます。

- オス（凸）: 草・炎・水・雷・鋼
- メス（凹）: 超・闘・悪・空・無色
- ○ 2 枠（各 1 エネ）、□ 2 枠（各 2 エネ）
- 同じタイプはオス・メスに置けないので、1 タイプは最大 5 面

構成はブラウザ（localStorage）に保存されます。ダイス画面にも「このエネコロ: くさ5面 / あく1面」と出ます。

## 開発

```sh
bun install
bun run dev        # 開発サーバー
bun run typecheck  # 型チェック
bun run test       # ルールのテスト（Vitest）
bun run build      # dist/ に出力
```

## 構成

```
index.html / data-editor.html   Vite の入口
data/plakoro-data.json          マスターデータ（唯一の正・キャラ21件・ワザ166件）
src/data.ts                     JSON → ワザ/キャラへの正規化
src/rules/                      DOM 非依存のルール（damage / dice / effects）
src/app.ts                      UI と状態（元コードの移設）
src/editor.ts                   編集ページ
tests/                          ルールのテスト
public/image/                   カード画像・アイコン
```

## 元リポジトリの変更を取り込む

```sh
git fetch upstream
git merge upstream/main
```

## 権利・ライセンス

- 元リポジトリに LICENSE がありません。コードの著作権は原作者に帰属します。
  このリポジトリは GitHub の fork の範囲で維持しており、改変版の再配布・公開に
  ついて心配がある場合は原作者に確認してください。
- ポケモンの画像・名称などの権利は株式会社ポケモン／任天堂／クリーチャーズに
  帰属します。非公式のファンメイドツールです。
- フォント（851Gkktt / Corporate-Logo-Bold）は各配布元のライセンスに従います。
