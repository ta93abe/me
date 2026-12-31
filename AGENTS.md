# Personal Portfolio Website

個人ポートフォリオ/ランディングページプロジェクト。Astro + Tailwind CSS + TypeScriptで構築され、Cloudflare Workersにデプロイされます。

## ドキュメントの読者

- `README.md` は GitHub の外部読者向け。サイトの紹介とローカル起動を書く。Linear、デプロイ変数、エージェント向け手順は書かない。
- このファイルは、このリポジトリで作業するエージェント向け。
- 内部設計は `docs/`。決定（ADR）は Linear の me プロジェクト文書に書く。git に ADR 本文は置かない。一覧: https://linear.app/ta93abe/document/adr-一覧-07b836fe1a33

## 判断スキル（毎回読み直す）

手続きは型・テスト・CI に置く。判断は短いスキルを毎回読む。セットアップの段階移行は `docs/agent-setup.md`。

- `.agents/skills/design-principles/SKILL.md`
- `.agents/skills/project-goals/SKILL.md`
- `.agents/skills/review-bar/SKILL.md`
- `.agents/skills/skill-eval/SKILL.md`

## プロジェクト概要

このプロジェクトは、モダンなスタティックサイトジェネレータ(Astro)を使用した個人ウェブサイトです。高速なページロード、優れた開発体験、そしてCloudflareエッジネットワークでのグローバル配信を実現しています。

### 技術スタック

| カテゴリ | 技術 | バージョン |
|---------|------|-----------|
| フレームワーク | Astro | ^7.1.1 |
| スタイリング | Tailwind CSS | ^4.3.2 |
| ビルドツール | Vite | (Astroに内包) |
| パッケージマネージャー | pnpm | Latest |
| リンター/フォーマッター | Oxlint / Oxfmt | - |
| デプロイ | Cloudflare Workers | Cloudflare CLI (`cf`) |
| 言語 | TypeScript | (Astro strict設定) |
| Issue管理 | Linear | ta93abe team / me project |
| PR管理 | GitHub | git + gh CLI |

## プロジェクト構造

```
/
├── .agents/skills/            # 判断スキル（原則 / ゴール / レビュー合格線 / 評価）
├── .github/workflows/         # CI (perf / playwright / infra / shadow agent-setup)
├── docs/                      # アーキテクチャ・スライド・agent-setup などの設計ノート
├── infra/                     # Alchemy による Cloudflare インフラ
├── perf/                      # Lighthouse / CWV budgets
├── public/                    # favicon, media
├── src/
│   ├── components/            # UI / landing / blog コンポーネント
│   ├── config/                # site / navigation
│   ├── content/               # MDX のコンテンツ（blog / works / links / talks / gadgets / tools / pages）
│   ├── lib/                   # コレクションの読み出し・スキーマ・ヘルパー
│   ├── layouts/Layout.astro
│   ├── pages/                 # ファイルベースルーティング
│   ├── styles/global.css
│   └── utils/                 # schema / OG 生成など
├── worker/                    # Cloudflare Worker (静的配信 + agent endpoints)
├── astro.config.mjs
├── package.json
├── cloudflare.config.ts       # cf / Astro の Worker 設定
└── wrangler.jsonc             # 移行期間の Wrangler フォールバック
```

### 主要ファイルの説明

#### エントリーポイント

- **`src/pages/index.astro`** - ホームページ（Hero）
- **`src/layouts/Layout.astro`** - HTML骨格、SEO meta、グローバルスタイル
- **`astro.config.mjs`** - Astro設定（Tailwind、CSP、redirects など）
- **`worker/index.ts`** - Workers ランタイム（アセット配信・Agent discovery）

#### 設定ファイル

- **`package.json`** - プロジェクトメタデータ、依存関係、npm scripts
- **`.oxlintrc.json` / `.oxfmtrc.json`** - コード品質設定
  - インデント: タブ
  - クォート: ダブルクォート
  - Git統合有効（.gitignoreを尊重）
  - インポート自動整理（Oxfmt の `sortImports`）
- **`cloudflare.config.ts`** - Cloudflare Workers のエントリーポイント・バインディング・トリガー
  - ワーカー名: "me"
  - アセットディレクトリ: "./dist"
  - 互換性日付: 2026-01-01
- **`tsconfig.json`** - Astroのstrictなデフォルト設定を継承
- **`pnpm-workspace.yaml`** - モノレポ設定(現在は単一パッケージ)

## セットアップ

### 前提条件

- Node.js 22.12 以上
- pnpm

### インストール

```bash
pnpm install
```

## 開発

### 開発サーバーの起動

```bash
pnpm dev
```

ローカル開発サーバーが `http://localhost:4321` で起動します。

### 利用可能なコマンド

| コマンド | 説明 |
|---------|------|
| `pnpm dev` | 開発サーバーを起動 (localhost:4321) |
| `pnpm build` | 本番ビルドを ./dist/ に生成 |
| `pnpm preview` | ビルド済みサイトをローカルでプレビュー |
| `pnpm astro` | Astro CLIコマンドを直接実行 |
| `pnpm lint` | Oxlint を自動修正付きで実行 (src/) |
| `pnpm format` | Oxfmt でコード整形 (src/) |
| `pnpm format:check` | フォーマット差分チェック |
| `pnpm check` | Astro / TypeScript 型チェック |
| `pnpm test:run` | Vitest ユニットテスト |

## ビルド

本番用ビルドを作成:

```bash
pnpm build
```

ビルド出力は `./dist/` ディレクトリに生成されます。

ビルドをローカルでプレビュー:

```bash
pnpm preview
```

## デプロイ

このプロジェクトはCloudflare Workersへのデプロイ用に設定されています。

### Cloudflare Workersへのデプロイ

Cloudflare CLI で事前ビルドを検証・デプロイする:

```bash
pnpm build
pnpm exec cf deploy --prebuilt --dry-run
# 本番へのデプロイが必要な場合のみ
pnpm deploy
```

`cloudflare.config.ts` は Worker `me` を定義する。Astro は `.cloudflare/output/v1/` に Build Output を生成する。Worker 型は `pnpm types:workers` で生成する。

Cloudflare Workers Builds は `cloudflare.config.ts` があるブランチでは本番に `pnpm exec cf deploy --prebuilt`、非本番に `pnpm exec cf workers versions create --prebuilt` を使う。設定がない旧ブランチだけ Wrangler を使う。`wrangler.jsonc` はドキュメントにあるリモート描画などの旧ワークフロー用で、`cf` のビルド出力をデプロイするフォールバックではない。

### 環境変数

PostHog 用。`PUBLIC_` 接頭辞の変数は Astro がビルド時に静的 HTML へインライン展開する（実行時の値ではない）。

| 変数 | 用途 |
| :--- | :--- |
| `PUBLIC_POSTHOG_PROJECT_TOKEN` | PostHog プロジェクトトークン（`phc_` で始まる publishable key） |
| `PUBLIC_POSTHOG_HOST` | PostHog ホスト（例: `https://us.i.posthog.com`） |

- ローカル: `.env`（`.env.example` 参照）。`pnpm dev` には不要。`import.meta.env.PROD` が false のため計測しない。
- 本番: 同じ変数を Cloudflare Workers Builds の Build variables に登録する。未登録だとビルド時に空値になり、計測スニペットは出ない（`src/components/posthog.astro` は本番ビルドかつトークンがあるときだけ出力する）。

## コード品質

### Oxlint / Oxfmt

プロジェクトは Oxlint（リンター）と Oxfmt（フォーマッター）を使用してコード品質を管理しています。

**設定内容**:
- タブインデント
- ダブルクォート
- correctness ルールはエラー、suspicious ルールは警告
- Git統合有効 (.gitignoreを尊重)
- インポート自動整理（`sortImports`）

**使用方法**:

```bash
# リンティング（自動修正付き）
pnpm lint

# フォーマット
pnpm format
```

## CI/CD

### Quality ゲート

`.github/workflows/quality.yml` - PR / main で lint・format・unit test・`astro check` を実行

### パフォーマンス

`.github/workflows/perf.yml` - Lighthouse（preview）と Browser Run CWV（本番）

### Claude Code GitHub連携

`.github/workflows/claude.yml` - @claudeメンション時にClaude Codeを実行
- Issue/PRコメントで@claudeをメンションすると自動実行
- GitHub ActionsからClaude Codeを呼び出し

### 自動コードレビュー

`.github/workflows/claude-code-review.yml` - PR作成・更新時に自動レビュー
- PRが作成またはsynchronizeされた時に起動
- Claude Codeがコード品質、バグ、パフォーマンス、セキュリティを確認
- 日本語でレビューコメントを投稿

## ワークフローツール

### 重要: GitHub はデータベースとして扱う

このプロジェクトでは GitHub をコードリポジトリとしてのみ使用し、以下のツールでワークフローを管理します：

| 用途 | ツール | 備考 |
|------|--------|------|
| Issue管理 | **Linear** | ta93abe team / me project |
| PR管理 | **GitHub** | `git` + `gh` CLI |
| コード管理 | GitHub | データベースとして使用 |

### Linear (Issue管理)

- **チーム**: ta93abe
- **プロジェクト**: me
- Issue の作成・更新・クローズは Linear で行う
- GitHub Issues は使用しない

```bash
# Linear MCP経由で操作
# Claude Code から直接 Linear を操作可能
```

### PR管理（git + gh）

Graphite（`gt`）は使わない。ブランチとコミットは `git`、PR は `gh` で作る。

```bash
# main を最新にしてブランチを切る
git switch main && git pull
git switch -c feature/xxx

# コミットして push
git add <files>
git commit -m "feat: 新機能の追加"
git push -u origin feature/xxx

# PR を作成
gh pr create --base main --title "feat: 新機能の追加" --body "..."
```

## ブランチ戦略

### ワークフロー

1. **ブランチ作成**: main から `git switch -c <prefix>/<name>` でブランチを切る
2. **コミット**: `git commit`（Conventional Commits）
3. **push**: `git push -u origin <branch>`
4. **PR提出**: `gh pr create --base main` でPRを作成
5. **レビュー・マージ**: GitHub でレビューしてマージ
6. **同期**: `git switch main && git pull` で最新の main を取得し、マージ済みブランチを削除

### ブランチ命名規則

- `feature/*`: 新機能追加
- `fix/*`: バグ修正
- `docs/*`: ドキュメント更新
- `refactor/*`: リファクタリング
- `test/*`: テスト追加・修正

### コミットメッセージ

Conventional Commits に従う:
- `feat:` 新機能
- `fix:` バグ修正
- `docs:` ドキュメント
- `style:` フォーマット
- `refactor:` リファクタリング
- `test:` テスト
- `chore:` その他

## 開発ガイドライン

### Astroの基本

- **ファイルベースルーティング**: `src/pages/` 内のファイルがルートになります
- **コンポーネント**: 再利用可能なUIは `src/components/` に配置
- **レイアウト**: ページ共通のHTMLテンプレートは `src/layouts/` に配置
- **スタイリング**: Tailwind CSSを使用。グローバルスタイルは `src/styles/global.css`

### コーディング規約

- タブでインデント
- ダブルクォート使用
- コミット前に `pnpm lint && pnpm format` を実行
- TypeScript strict mode有効

### ブランチ戦略

- メインブランチ: `main`
- `git switch -c` でフィーチャーブランチを作成
- `gh pr create` でPRを作成
- main へのマージで Cloudflare Workers Builds がデプロイする

## 参考リンク

- [Astro Documentation](https://docs.astro.build)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)
- [Oxc Documentation](https://oxc.rs)
- [Cloudflare Workers Documentation](https://developers.cloudflare.com/workers/)

## プロジェクトステータス

ポートフォリオサイトとして運用中:
- Astro 7 + Tailwind CSS 4 + Cloudflare Workers
- ページ: About / Works / Blog / Contact / Links / Tools / Talks / Slides
- SEO（OG / JSON-LD / sitemap / robots）、PostHog、perf CI まで実装済み
- ブログ本文は `src/content/blog/<slug>.mdx`（ADR-0003）、スライドは `src/slides/decks/<slug>.mdx`（ADR-0002）。content collection でビルド時に描画
- Works / Links / Talks / Gadgets / Tools とページの文章も `src/content/` の MDX（TA-2152）。追加・修正は MDX を編集するだけ。スキーマは `src/lib/content/site-data.ts`、詳細は `docs/ARCHITECTURE.md`
- `/gallery` `/atelier` `/bookshelf` は公開コンテンツができるまで `/` へリダイレクト

## 次のステップ

1. Agent Readiness の残タスク（DNS-AID など）

<!-- entire-agent:begin -->
Read .entire/agent-guide.md for this repository's workflow, source inspection, and verification guidance.
@.entire/agent-guide.md
<!-- entire-agent:end -->
