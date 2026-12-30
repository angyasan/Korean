# 韓国語単語帳

ハングルが1文字も読めないところから始める、個人用の韓国語の勉強アプリです。
`main` の内容が GitHub Pages で公開されます：https://angyasan.github.io/Korean/

## 中身

| ファイル | 内容 |
|---|---|
| `index.html` | アプリ本体と全単語（1つのファイルに全部入っている） |
| `sw.js` | オフライン用 |
| `scripts/check.js` | 単語データの点検 |
| `scripts/generate-audio.js` | 音声づくり（GitHub Actions が自動で動かす） |
| `audio/` | 自動で作られる音声。手で追加・削除・改名しない |
| `AGENTS.md` / `CLAUDE.md` | AI への手順のメモ |
| `icons/` | ホーム画面用のアイコン（`icon.svg` が元の絵。変えたら png も作り直し、`index.html` の `?v=` の番号も上げる） |

## 単語の足し方

単語は `index.html` の `originalData` の中にあり、**1語を1行**で書きます。

```js
    { jp: "友達", ko: "친구", example: ["제 친구예요."], exampleJp: ["私の友達です。"], basic: true },
    { jp: "行く", ko: "가다", yo: "가요", example: ["내일 학교에 가요."], exampleJp: ["明日、学校に行きます。"] },
```

入れる場所：`talk`（会話）、`verbs`（動詞）、`nouns`（名詞）、`adjectives`（形容詞）、`adverbs`（副詞）、`numbers`（数･時間）、`particles`（助詞）、`pronouns`（代名詞）、`travel`（旅行）、`drama`（ドラマ）、`conjunctions`（接続詞）

- `jp`：日本語訳 ／ `ko`：韓国語。同じ品詞の中で `ko` は重ならないようにする
- `yo`：動詞と形容詞だけ。「〜요」の形。過去・否定・「〜したい」の形は、ここから自動で作る
- `example` / `exampleJp`：例文とその訳
- 書かなくてもよいもの：`note`（ひとこと説明）、`basic: true`（「基本の単語」に入れる）、`say`（読み上げる文字が違うとき）、`neg` / `want`（否定・「〜したい」が規則どおりでないとき。`""` なら出さない）
- **カタカナの読みは書かなくてよい**。発音の変化も含めて `toKana` が自動で作る。規則どおりに読まない言葉は `PRON_FIX` に足すか、その単語に `kana` を書く

足したら点検します。

```sh
node scripts/check.js
node scripts/check.js 친구예요   # カタカナの読みを確かめる
```

## 音声

音は、Google のAIの声で前もって作ったファイル（`audio/`）を鳴らします。前後の無音を切り、音量をそろえてあります。ないものは、端末の読み上げの声で鳴ります。

`index.html` を変えて GitHub に送ると、まだない音声だけが自動で作られます。リポジトリの設定（Settings → Secrets and variables → Actions）に `GOOGLE_TTS_API_KEY` が必要です。

声を変えて作り直すときは、`scripts/generate-audio.js` の声の名前を変え、`audio/` を空にして、`sw.js` の `AUDIO_CACHE` の番号を上げます。

## 気をつけること

- API キーやトークンを、ファイルやコミットに書かない。このリポジトリは誰でも見られる
- 端末に保存する名前には、必ず `ko:` を付ける（`store` を使えば自動で付く）。英語の単語帳と保存場所が同じなので、付けないと英語の学習記録を壊す
- アプリの見た目や動きを変えたら、`index.html` の `appVersion` の番号を上げる。単語を足すだけなら上げない
- 単語の `ko` を変えると、その単語の「苦手」と復習の記録は最初からになる
