# tsumugi

日常的に使うアプリを自作で置き換えていくプロジェクトのフェーズ1です。英語学習に特化した Chromium ベースブラウザへ進む前段として、まずは **読む体験を壊さない英語学習** を Chrome 拡張とローカル常駐サーバーで検証します。

## コンセプト

既存の Web 英語学習ツールは、だいたい次のどちらかに寄ります。

- 翻訳系: 意味が分かった瞬間に終わり、定着のループが残らない
- 学習特化系: 別アプリへのインポート、色分け、手動の単語保存、別画面の復習ノルマで、読む体験が分断される

tsumugi の目的は、**読む体験と学習する体験の切り替えコストをゼロにすること**です。単語帳を開かせず、復習画面へも逃がさず、次の読書の中で再会させます。

## 絶対に守る UX 原則

1. **読書中に学習操作を求めない**  
   単語保存、フラッシュカード作成、習熟度評価はユーザーにさせません。閲覧本文、滞在、翻訳した語句、前後文脈だけを裏側で記録します。
2. **翻訳は常時表示しない**  
   常時対訳は避け、選択・ホバー・ショートカットなど、詰まった瞬間だけ控えめに出します。原文を残したまま訳を並べる読み方は、`Alt+P` か `Alt+B` を押したときだけ入ります。
3. **ページをハイライトだらけにしない**  
   未習得かつ重要な語句と、過去に引いた語句の再登場だけに極薄のヒントを添えます。
4. **復習を別アプリに逃がさない**  
   ノルマ復習は課しません。過去に引いた語句が別の記事で再登場したとき、控えめな再会サインを出して文脈反復させます。

## アーキテクチャ

フェーズ1はルートAです。Chromium フォークには進まず、Chrome 拡張（Manifest V3）と `127.0.0.1` だけで待ち受けるローカルサーバーで UX を検証します。

将来 Electron / CEF や独自 Chromium シェルへ移せるよう、本文抽出・語彙状態・再登場マッチング・教材変換は `core` に分離しています。フェーズ3の最初の載せ替え先は Electron の Chromium シェルです。

```
tsumugi/
  packages/core         共有型、正規化、本文抽出、再登場マッチング、教材エクスポート
  packages/server       ローカル HTTP + SQLite（クラウド非依存）
  packages/extension    MV3 拡張（翻訳ポップオーバー、自動記録、極薄ヒント、最小ポップアップ）
  packages/shell        Electron の Chromium シェル
```

### core

- 英単語 / フレーズの正規化
- HTML からの本文抽出（ナビやサイドバーを除き、本文らしい領域を選ぶ）
- 既知語の再登場マッチングとヒント選定
- 翻訳ログからの教材パック生成（同一語句を1枚にまとめ、頻度と初出文脈を残す。例文は保存本文から単語単位で組み立て直す）

### server

- 既定の bind 先はループバックのみ
- 記事本文、翻訳ログ、語彙状態を SQLite に保存
- ページ本文を受け取り、再登場ヒントを返す
- 教材用 JSON を `/v1/export` で出力（lemma 単位のカード、出現回数、初出文脈、記事本文から整えた例文）
- 同じ教材パックを `/export` で人が読める HTML として表示
- ADC があるときは `POST /v1/translate` で Cloud Translation を呼ぶ。資格情報はサーバーだけが持つ
- `TSUMUGI_PHONE_TRANSLATE=1` のときだけ、翻訳専用の待ち受けを足す。記事保存と教材 export は出さない。翻訳には共有トークンが要る

既定の待ち受けは `http://127.0.0.1:17321`、DB は `~/.tsumugi/tsumugi.sqlite` です。電話向け翻訳の待ち受けは既定で起きません。

### extension

- 記事本文を自動送信
- 選択、ヒント語へのホバー、`Alt+T` で翻訳。iframe 内の本文でも同じ
- `Alt+P` で、通常の HTML 記事、iframe 内の本文、シェルの PDF 本文の原文を残したまま各段落の下に訳を並べる。記事らしい領域があるときはその中だけ。もう一度 `Alt+P` で消す
- `Alt+B` で、同じ範囲の原文を残したまま訳を原文の横に並べる。もう一度 `Alt+B` で消す
- ローカルサーバーが GCP 翻訳を使えるときは Cloud Translation を優先し、使えないときは Chrome 138+ の `Translator` API、さらに内蔵のローカル辞書へフォールバック
- 英語、中国語、韓国語、フランス語、ドイツ語、スペイン語は日本語へ、日本語は英語へ翻訳。言語は選択範囲と前後の文脈、ページ全体から判定
- 内蔵辞書は英日 / 日英のみ。ほかの言語でオンデバイス翻訳が使えないときは「翻訳できませんでした」と表示
- 英語学習のヒントと語彙記録は、英語と日本語のページで行う
- 再登場語と少数の未習重要語に極薄ヒント
- 画面右下の「下」「横」でも、原文の下または横に訳を並べる
- ポップアップで接続状態、翻訳エンジン、直近ログを確認。電話向けの住所とトークンもここに置く。値はページに出さない
- ローカルサーバーは `npm run setup:local` でログイン時起動と、拡張からの起動要求に対応

広告ブロックは、拡張フェーズでは既存ブロッカーとの併用を前提にします。シェルでは、既知の広告・計測リクエストをセッション側で止めます。

## ロードマップ

### フェーズ1（このリポジトリ）

Chrome 拡張 + ローカルサーバーで、ゼロフリクション読書の核を検証します。

### フェーズ2

- オンデバイス翻訳の安定化と対応言語の拡張
- 教材変換の質向上（例文カード、頻度、初出文脈）
- 本文抽出の精度向上
- 拡張だけでは届かない閲覧面への対応検討

### フェーズ3

- Electron の Chromium シェルで、拡張と同じ静かな読書体験を出す
- `http` / `https` に加え、`file://` の HTML でも語句を選ぶと小さな訳が出る
- PDF は文字を取り出して静かな本文として出し、語句を選ぶと小さな訳が出る
- iframe 内の HTML 記事でも、語句を選ぶと小さな訳が出る
- blob iframe 内の HTML 記事でも、語句を選ぶと小さな訳が出る
- srcdoc iframe 内の HTML 記事でも、語句を選ぶと小さな訳が出る
- about:blank iframe 内の HTML 記事でも、語句を選ぶと小さな訳が出る
- `view-source:` で開いた文書でも、語句を選ぶと小さな訳が出る
- canvas に描いた語句を指すと小さな訳が出る
- Google ドキュメントの `/edit` と `/preview` でも、本文の語句を指すと小さな訳が出る
- シェルのセッションで、既知の広告・計測リクエストを止める
- 独自 Chromium フォークは、この先の作業
- `core` と SQLite の意味はそのまま使う

## 必要環境

- Node.js 22.5 以降（組み込み `node:sqlite` を使います）
- Chrome 138 以降を推奨（`Translator` API）。未対応でも辞書フォールバックで動作します

## ビルド

```bash
cd ~/dev/tsumugi
npm install
npm run build
npm run typecheck
npm test
```

PR と `main` では、GitHub Actions が同じ順で `npm ci`、`npm run build`、`npm run typecheck`、`npm test` を回します。Node.js は 22 系です。

プライバシーポリシーの本文は `docs/index.html` です。GitHub Pages を `main` の `/docs` から出すと、公開 URL は `https://yusuke0627.github.io/tsumugi/` です。ページにトークン、資格情報、メールアドレス、Mac の住所は書いていません。

## 導入手順

1. 一度だけローカル常駐を入れます。ログイン時にサーバーが起き、拡張が使われたときにも起動を試みます。

```bash
npm run setup:local
```

`tsumugi local setup is ready.` と出れば、`http://127.0.0.1:17321` で待ち受けています。一時的に手で起動する場合は `npm run dev:server` でも同じです。

2. Chrome で `chrome://extensions` を開き、デベロッパーモードをオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」で `packages/extension/dist` を選びます。`setup:local` のあとは拡張の再読み込みが必要です。

Edge アドオンへ上げる zip は、公開せずに次で作れます。zip の根に `manifest.json` があり、提出用 manifest から `key` を外し、sourcemap は入れません。PC の unpacked 読み込み用 manifest には `key` が残ります。

```bash
npm run pack:edge
```

出力は `packages/extension/edge-package/tsumugi-edge.zip` です。ストア掲載用の 300×300 ロゴは `packages/extension/store/logo-300.png` です。iPhone の Edge は、この zip を横から入れられません。
4. 英語の記事を開き、詰まった語句を選択します。翻訳が小さく出れば成功です。
5. ツールバーの tsumugi アイコンから、サーバー接続、翻訳エンジン、直近の翻訳ログを確認できます。

シェルで読む場合:

```bash
npm run dev:shell
```

アドレスバーに URL か HTML / PDF ファイルのパスを入れます。翻訳は、ローカルサーバーの GCP が使えるときはそれを使い、だめなら内蔵辞書です。保存ボタンは出ません。既知の広告リクエストはシェルが止めます。PDF は文字を取り出して読みます。iframe、blob iframe、srcdoc iframe、about:blank iframe の記事でも、選択した語句だけ小さく訳します。`view-source:` で開いた文書でも同じです。canvas に描いた語句は、その位置を指すと小さく訳します。Google ドキュメントの編集画面とプレビューでも同じです。通常の HTML 記事と PDF 本文では、`Alt+P` で原文を残したまま各段落の下に訳を並べます。`Alt+B` では同じ範囲の訳を原文の横に並べます。記事らしい領域があるときは、その中だけです。

環境変数:

| 変数 | 既定値 | 意味 |
| --- | --- | --- |
| `TSUMUGI_HOST` | `127.0.0.1` | ループバック以外は拒否します |
| `TSUMUGI_PORT` | `17321` | HTTP ポート |
| `TSUMUGI_DB_PATH` | `~/.tsumugi/tsumugi.sqlite` | SQLite ファイル |
| `TSUMUGI_GCP_PROJECT` | ADC の quota project | Cloud Translation のプロジェクト ID |
| `TSUMUGI_GCP_TRANSLATE` | （未設定なら有効） | `0` にすると GCP 翻訳を使わず、これまでの翻訳へ落ちます |
| `TSUMUGI_PHONE_TRANSLATE` | （未設定なら無効） | `1` にすると翻訳専用の待ち受けを足します |
| `TSUMUGI_PHONE_HOST` | `0.0.0.0` | 電話向け翻訳の bind 先。公開インターネットへは出さないでください |
| `TSUMUGI_PHONE_PORT` | `17322` | 電話向け翻訳の HTTP ポート |
| `TSUMUGI_TRANSLATE_TOKEN` | （未設定ならファイル） | 電話向け翻訳の共有トークン。16 文字以上 |
| `TSUMUGI_TRANSLATE_TOKEN_PATH` | `~/.tsumugi/phone-translate-token` | 共有トークンを置くファイル |

## 確認方法

```bash
# 単体テストと SQLite 結合テスト
npm test

# サーバー単体
curl -s http://127.0.0.1:17321/health

# 教材パック
curl -s http://127.0.0.1:17321/v1/export
```

ブラウザで `http://127.0.0.1:17321/export` を開くと、同じ教材パックをカードとして読めます。各カードに lemma、訳、例文、lookup 回数が出ます。

電話向け翻訳を同じ Mac で確かめる場合:

```bash
TSUMUGI_PHONE_TRANSLATE=1 TSUMUGI_PHONE_HOST=127.0.0.1 npm run dev:server
```

トークンは環境変数か `~/.tsumugi/phone-translate-token` にあります。値は表示せず、次だけ見ます。

```bash
curl -s http://127.0.0.1:17322/health
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:17322/v1/translate \
  -H "content-type: application/json" \
  -d '{"text":"catastrophic"}'
```

`/health` は `tsumugi-translate` を返し、トークン無しの翻訳は `401` です。正しい `Authorization: Bearer` を付けたときだけ訳が返ります。今の unpacked 拡張は iPhone では動きません。この待ち受けだけでは、章の原文の下に訳は出ません。

ブラウザでは、同じ語句を別記事でもう一度選択せずに再会できること、ページ全体が色分けされないこと、保存ボタンが出ないことを確認してください。ポップアップの翻訳エンジンが「Google Cloud」ならローカルサーバー経由の Cloud Translation、「オンデバイス」なら Chrome の Translator API、「内蔵辞書」ならフォールバックです。GCP の確認用ページは `file:///Users/arakaki/dev/tsumugi/packages/shell/fixtures/gcp-translate.html` です。`catastrophic` を選ぶと `壊滅的な` が出て、`ストロップ` にはなりません。
