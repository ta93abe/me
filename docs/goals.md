# ゴール（下書き）

短い判断版は [`.agents/skills/project-goals/SKILL.md`](../.agents/skills/project-goals/SKILL.md)。エージェントは毎回そちらを読む。段階移行は [`docs/agent-setup.md`](./agent-setup.md)。

Takumi Abe（ta93abe）の個人サイト [ta93abe.com](https://ta93abe.com) のソース（GitHub: `ta93abe/me`）。データ基盤と CI を書くソフトウェアエンジニアで、絵と音楽も置く、という自己紹介の正本を、静的サイトとして公開する。

この文書は判断用の下書きである。決定の正は Linear の me プロジェクト（[P-TA-2](https://linear.app/ta93abe/project/me-4331fb8d3cef)）と [ADR 一覧](https://linear.app/ta93abe/document/adr-一覧-07b836fe1a33)。git に ADR 本文は置かない。

## 全体の目的

1. 人が読むポートフォリオとして、About / Works / Blog / Contact / Links / Tools / Gadgets / Talks / Slides を一つのオリジンで出す。
2. エージェントが読むサイトとして、Markdown 交渉・`llms.txt`・MCP / well-known を維持する。
3. 公開本文の正は git 上の MDX（ブログ ADR-0003、その他 TA-2152）。ブラウザ用の別 CMS を正にしない。
4. 配信は Cloudflare Workers。見た目は ADR-0001 の紫基調スクロール物語（トップ）と、他ページの紙白。

## 領域ごとのゴール

| 領域                                         | ゴール                                                                     | 完了の測り方                                                     |
| -------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| サイト（`src/pages` / `src/components`）     | 公開ページが壊れず、ナビとリダイレクトが契約どおり                         | Vitest（ナビ・redirect・schema）、Playwright smoke、`pnpm build` |
| コンテンツ（`src/content/`）                 | 1 項目 1 MDX。未知キーと `order` 重複はビルド失敗                          | content collection スキーマ、`published-entries` テスト          |
| スライド（`src/slides/` / `worker/slides/`） | デッキは git MDX。型と演出は許可リスト。Talk との相互リンクが食い違わない  | デッキ契約テスト、crosslink テスト、`docs/slides-authoring.md`   |
| Worker（`worker/`）                          | 静的配信 + Agent discovery + スライド PDF。Hono をサイトの HTTP 層にしない | Worker ユニットテスト、agent-ready スキャン                      |
| 品質（lint / 型 / テスト）                   | 手続きは CI とスクリプトに置く。散文チェックリストに頼らない               | `quality.yml`（lint / format / test / `astro check`）            |
| パフォーマンス                               | エッジ配信の静的サイトとして速い                                           | `perf/budgets.json` + `perf.yml`（Lighthouse / CWV）             |
| セキュリティ                                 | 秘密をコミットしない。依存の high 以上を放置しない                         | `security.yml`（audit + gitleaks）                               |

## 優先順位

1. 公開サイトが正しい（ビルド・リンク・コンテンツ契約・E2E smoke）。
2. 品質ゲートが機械的に回る（既に blocking の Quality / E2E / Security / lockfile）。
3. エージェント可読性を落とさない（agent-ready の回帰。DNS-AID などは残タスク）。
4. パフォーマンス予算を守る（既知の warn は `perf/budgets.json`。直したらエントリを外す）。
5. **要確認**: デザインシステム（Linear P-TA-154）をサイト全体へ適用するタイミング。現状の正は ADR-0001。
6. **要確認**: `/admin`（TA-1898）を今サイクルのゴールにするか。アーキテクチャ上の拡張点であり、運用中の必須ではない。

## 成功 / done の定義

変更が done なのは、次を満たしたときである。

- 影響するユニットテストが緑（`pnpm test:run`）。UI なら Playwright smoke、または該当 spec。
- 型が通る（`pnpm check` / `astro check`）。Worker 型は `pnpm types:workers`。
- 本番相当の静的ビルドが通る（`pnpm build` → `./dist`）。Quality CI はまだ build を回していない。
- コンテンツ変更なら、該当 MDX のスキーマと一覧/詳細の表示契約をテストまたはプレビューで確認する。
- パフォーマンスに触れる変更なら、該当 URL の Lighthouse 予算。既知失敗は warn エントリで明示する。
- 再現手順は PR に書く。秘密や本番専用トークン無しでローカル `pnpm dev` が起動すること。

## 非ゴール

- GitHub Issues をチケットにする（Linear の me プロジェクトを使う）。
- Graphite（`gt`）をブランチ/PR の正にする。
- ADR 本文を git に置く。
- `README.md` に Linear・デプロイ変数・エージェント手順を書く（外部読者向けの紹介とローカル起動だけ）。
- `/gallery` `/atelier` `/bookshelf` を、公開コンテンツが無い状態でページとして出す（現状は `/` へリダイレクト）。
- サイトの HTTP 層を Hono にする（スライド文書の非目標。既存は Astro + Worker）。
- 汎用 CMS / SaaS、ログイン必須のプロダクト、複数著者の編集ワークフロー。
- このリポジトリから他リポジトリ（とくに mosa-q/nest）へ横断デプロイするコーディネータ。判断スキルの運用先は別であり、本リポの成果物ではない。

## 既知の食い違い（要確認）

- Node 下限: README / AGENTS.md は 22.12、`package.json` engines は `>=22.23.4`、CONTRIBUTING の e2e 注記は 22.22.3。正は engines か、ドキュメントの「22.12 以上」か。
- CONTRIBUTING はかつて存在しない npm script（assist）と GitHub Issues 案内を書いていた。機械検査の対象にし、案内は Contact に寄せた。
- Quality CI に `pnpm build` が無い。本パイロットでは advisory の build ジョブだけ足し、blocking 化はしない。
