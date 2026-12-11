# プラコロバトル（メンテナンスフォーク）

プラコロ（ポケモンのコロ玩具）の対戦を判定するブラウザツールです。
元リポジトリの更新が止まっていたため、データ更新を続けられる形にして維持しています。

- 元リポジトリ: [beymetchannel/PlakoroBattle](https://github.com/beymetchannel/PlakoroBattle)
- 公開ページ: https://tazawa-masayoshi.github.io/PlakoroBattle/

## 元リポジトリからの変更点

- Supabase への依存を廃止し、マスターデータを `data/plakoro-data.js` に同梱
  （作者のDBが停止・削除されても動く）
- データ追加・修正用の `data-editor.html` を追加
- 弱点ダメージの参照ミス（`weakness_damage` → `weakness_damage1`）を修正

## 使い方

公開ページを開くだけです。スマホの縦画面にも対応しています。

## データ更新（新商品が出たとき）

1. `data-editor.html` を開く（公開ページの `/data-editor.html`、またはローカル）
2. 「キャラクター」「ワザ」タブで **＋ 新規追加** または一覧から既存項目を選択
3. 内容を入力して **保存**
4. **plakoro-data.js を書き出す** を押してダウンロード
5. ダウンロードしたファイルで `data/plakoro-data.js` を上書き
6. commit して push すると GitHub Pages に自動反映

編集内容はブラウザの localStorage に自動保存されます。
「元のデータに戻す」で破棄できます。このページは外部にデータを送信しません。

### 入力フィールドの意味

| フィールド | 意味 |
| --- | --- |
| `id` | データの一意ID（半角英数字とハイフン） |
| `chara_die1`〜`3` | コロの出目。`立,上,下,右,左,逆` のカンマ区切り |
| `waza_energy` | 必要なエネルギーの並び（例: `かみなり,かみなり,かみなり,かみなり`） |
| `*_effect_type` | アプリ側の処理を決めるキー。既存の値を候補から選ぶ |
| `chara_effect_value1`〜`3` | コロ効果の数値 |

## ローカルで動かす

```sh
python3 -m http.server 8000
# http://localhost:8000/
```

`index.html` を直接 `file://` で開いても動きます（データは `<script>` で読み込むため）。

## 構成

```
index.html            アプリ本体
data-editor.html      データ編集ページ（noindex）
data/plakoro-data.js  マスターデータ（キャラ15件・ワザ126件）
image/                カード画像・アイコン
851Gkktt_005.ttf      フォント
Corporate-Logo-Bold-ver3.otf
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
