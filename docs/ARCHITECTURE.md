# アーキテクチャ

このドキュメントでは、プロジェクトの技術的なアーキテクチャについて説明します。

## 技術スタック概要

| カテゴリ                | 技術                                             | 役割                                                                   |
| ----------------------- | ------------------------------------------------ | ---------------------------------------------------------------------- |
| フレームワーク          | Astro 7                                          | スタティックサイトジェネレーション                                     |
| スタイリング            | Tailwind CSS 4                                   | ユーティリティファースト CSS                                           |
| ビルドツール            | Vite 8                                           | 開発サーバー・バンドリング                                             |
| 言語                    | TypeScript                                       | 型安全な開発                                                           |
| パッケージマネージャー  | pnpm                                             | 高速・効率的な依存管理                                                 |
| リンター/フォーマッター | Oxlint / Oxfmt                                   | コード品質管理                                                         |
| テスティング            | Vitest + Playwright                              | ユニット・E2E テスト                                                   |
| CMS                     | git 上の MDX（`src/content/`）                   | ADR-0003。Astro の content collection と `@astrojs/mdx` でビルド時に描画 |
| デプロイ先              | Cloudflare Workers                               | エッジ配信 + Worker ロジック                                           |

## ディレクトリ構造

```text
/
├── .github/workflows/       # perf / playwright / infra
├── docs/                    # プロジェクトドキュメント
├── infra/                   # Alchemy による Cloudflare リソース
├── perf/                    # Lighthouse / CWV budgets
├── public/                  # 静的ファイル・media
├── src/
│   ├── components/          # UI / landing / blog / creative
│   ├── config/              # site.ts / navigation.ts
│   ├── content/             # MDX のコンテンツ（blog / works / links / talks / gadgets / tools / pages）
│   ├── lib/                 # content / talks / gadgets / slides / icons
│   ├── layouts/Layout.astro, SlideDeck.astro
│   ├── pages/               # ファイルベースルーティング
│   ├── slides/              # デッキ MDX / MDX プラグイン / プレイヤー
│   ├── styles/global.css
│   └── utils/               # schema / OG 生成など
├── worker/                  # Cloudflare Worker エントリ
├── astro.config.mjs
├── package.json
├── vitest.config.ts
├── playwright.config.ts
├── cloudflare.config.ts      # cf / Astro の Worker 設定
└── wrangler.jsonc            # 旧 Wrangler ワークフロー用（cf の出力には使わない）
```

## ルーティング

```text
src/pages/
├── index.astro              → /
├── about.astro              → /about
├── works.astro              → /works
├── blog/                    → /blog, /blog/:id
├── contact.astro            → /contact
├── links.astro              → /links
├── tools.astro              → /tools
├── talks.astro              → /talks
├── slides/                  → /slides, /slides/:slug, /slides/:slug/print
├── og/                      → 動的 OG 画像
├── rss.xml.ts               → /rss.xml
└── 404.astro
```

`/gallery` `/atelier` `/bookshelf` は公開コンテンツができるまで `/` へリダイレクトする（`src/middleware.ts` と `astro.config.mjs`）。`/sitemap.xml`・`/sitemap-index.xml`・`/sitemap_index.xml` はいずれも 200 で同じ sitemap index を返す（Search Console が `/sitemap.xml` の 301 を読めないため。`src/middleware.ts` と Worker）。`/works` は代表作ページ。

## データフロー

### ビルドプロセス

```text
開発時:  src/pages → Astro Compiler → Vite Dev Server → localhost:4321
本番:    src/ → astro build → ./dist → Cloudflare Workers (worker + assets)
```

### コンテンツ

ブログ（ADR-0003）:

1. 記事は `src/content/blog/<slug>.mdx` に置く。スキーマは `src/content.config.ts`（`title` / `excerpt` / `tags` / `date` / `updatedDate` / `published`、未知キーはビルド失敗）。`published: false` は開発時も含めて記事URL・一覧・OG画像・配信用データから除外する。`published: true` または省略で公開する。Scaffdog の `blog` テンプレートは `published: false` で作成する。
2. `/blog/` と `/blog/:slug/` はビルド時に描画する（SSG）。コードは Prism（クラスベース）
3. URL だけの段落は `remark-blog-embeds` が `<BlogEmbed />` に置き換え、ビルド時に X / YouTube / Spotify / リンクカードを取得して静的 HTML にする。X のポストは `<Tweet id|url />` でも書ける（スライドと共通。`docs/slides-authoring.md`）。ブログだけ `<Tweet id="..." live />` で、閲覧時に X の widgets.js を読み公式の埋め込みに差し替える（opt-in。`dnt: true`。CSP の script-src はその記事にだけ `https://platform.twitter.com` を足し、frame-src は全体で許可）
4. `/og/blog/:slug.png` と `/sitemap-blog.xml` はビルド時に生成する。`/rss.xml` は on-demand（Worker のサーバービルドを必ず出すため）
5. Worker の llms.txt / llms-full.txt / MCP / sitemap index は、ビルド時に出す `/blog.json` を ASSETS から読む
6. 画像は公開 R2 `me-images`（`images.ta93abe.com`）

その他のコンテンツ（TA-2152）:

1. 1 項目 1 ファイルの MDX。ファイル名が slug。スキーマは `src/lib/content/site-data.ts`（strict。未知キーはビルド失敗）

   | コレクション | 置き場 | 並び順 |
   | -- | -- | -- |
   | Works | `src/content/works/<slug>.mdx` | `order` |
   | Links | `src/content/links/<slug>.mdx` | `order` |
   | Talks | `src/content/talks/<slug>.mdx` | `date` の新しい順 |
   | Gadgets | `src/content/gadgets/<slug>.mdx` | `order` |
   | Tools | `src/content/tools/<category>.mdx`（カテゴリー 1 つで 1 ファイル） | `order` |
   | Pages | `src/content/pages/<page>.mdx`（`/tools` の導入文、About の末尾の文） | — |

   `order` の重複はビルド失敗。サイト名や tagline などのサイト設定は `src/config/site.ts` に残す
2. ページとコンポーネントは `src/lib/content/site-collections.ts`（`getWorks` / `getLinks` / `getProfileUrls` / `getTalks` / `getTalk` / `getGadgets` / `getGadget` / `getToolCategories` / `getPageCopy`）から読む。JSON-LD の `sameAs` は Links の URL。Talk の `slideSlug` とデッキの `talkSlug` の食い違いはユニットテストで落とす（`src/lib/talks/slide-crosslinks.ts`）
3. Worker は、ビルド時に出す `/site.json` を ASSETS から読む（`worker/content/site-manifest.ts`）。llms-full.txt の代表作と SNS、Gadget 詳細に Markdown alternate を出すかどうか（`indexableGadgetSlugs`）
4. sitemap（`src/utils/sitemap-lastmod.ts`）は `astro:content` を読めないので、Talk の `date` と Gadget の `indexable: true` を MDX から正規表現で読む。各ページの lastmod は、テンプレートと読んでいる `src/content/` の git log の新しいほう

旧経路（pubme → Content API → 非公開 R2 → Queue `content-events`）は外した（TA-1899）。非公開 R2 `me-content` はスライド PDF の置き場としてだけ使う。

## 主要な設計パターン

### 1. ファイルベースルーティング

`src/pages/` の構造が URL に対応する。

### 2. レイアウトシステム

`src/layouts/Layout.astro` が HTML 骨格・SEO meta・Header/Footer を提供する。

### 3. スタイリング戦略

- Tailwind CSS ユーティリティ
- `src/styles/global.css` のデザイントークン（CSS 変数）
- 記事・MDX 本文の `.prose`（`@tailwindcss/typography` 含む）は `src/styles/prose.css`。ブログ記事と Gadget 詳細だけが読む
- `build.inlineStylesheets: "always"`。webfont の `@font-face` だけ Layout / SlideDeck が `?url` で外部 CSS のまま読む（日本語サブセットと SHA-256 CSP）
- コンポーネントスコープの `<style>`
- `/` の見た目とモーションは [ADR-0001](https://linear.app/ta93abe/document/adr-0001-トップは紫基調のスクロール物語にする-5f56f22268fc)（紫基調のスクロール物語。正は Linear）。配色は全ページで共通で、`src/styles/global.css` の `:root` に置く

### 4. Worker 拡張

`worker/index.ts` が静的アセット配信に加え、Agent discovery（`/.well-known/*`、`/agent/auth` など）とスライド PDF（`/slides/<slug>.pdf`）を担当する。`run_worker_first: true`。

`/mcp` は MCP Streamable HTTP（2025-06-18）。server-card の `transport.type` は `streamable-http`。POST の JSON-RPC は `Accept: text/event-stream` なら SSE（`event: message`）、それ以外は `application/json`。通知とクライアント応答は 202。初期化応答に `Mcp-Session-Id` を付けるが Worker はステートレスで検証しない。GET はスタンドアロン SSE を提供せず 405 + `Allow: POST`（`text/plain`）。OPTIONS は 204 と CORS（`Access-Control-Allow-Origin: *`）。GET/POST 応答にも同じ CORS を付ける。

デッキ MDX は Git `src/slides/decks/`（ADR-0002）。書き方は `docs/slides-authoring.md`、PDF は `docs/slides-pdf.md`。

## 依存関係の流れ

```text
pnpm install
    → Astro + Tailwind + TypeScript
    → pnpm build (astro build)
    → ./dist
    → pnpm exec cf deploy --prebuilt / Alchemy infra
    → Cloudflare Workers
```

## パフォーマンス

- ビルド時の静的生成・画像最適化・CSS tree-shaking
- 必要な島のみクライアント JS（React / Framer Motion）
- Cloudflare エッジ配信
- `perf/` + `.github/workflows/perf.yml` で Lighthouse（performance / accessibility / seo / agentic-browsing）と CWV を監視
- `perf/budgets.json` の `warn.audits` は既知の失敗を警告に落とす。修正後にエントリを外すと fail になる
  - TA-2621: `/` の `link-text`
  - TA-2622: `/about/` `/works/` の `label-content-name-mismatch`
  - preview の `ard-schema`: HTML が production 絶対 URL を advertise し、`connect-src 'self'` で localhost から読めない。スコア 0.9 かつ advertised fetch 失敗だけのとき warn。スキーマ違反やローカルマニフェスト欠落は fail。本番オリジンでは 100
  - `llms-txt` は 404 だと Lighthouse が notApplicable にするので、カテゴリスコアとは別に必須監査として fail にする

## セキュリティ

- TypeScript strict
- Astro CSP 設定
- HSTS: `public/_headers` と `worker/security-headers.ts`（手順は `docs/hsts-cloudflare.md`、TA-1133）
- Cloudflare HTTPS / DDoS 保護
- Worker サンドボックス

## 拡張ポイント

1. ブラウザから記事を編集する `/admin`（TA-1898）
2. Agent Readiness 残タスク（DNS-AID など）

## 参考資料

- [Astro Documentation](https://docs.astro.build)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)
- [Cloudflare Workers Documentation](https://developers.cloudflare.com/workers/)
- [Vite Documentation](https://vitejs.dev)
