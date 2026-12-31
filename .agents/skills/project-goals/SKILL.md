---
name: project-goals
description: ta93abe/me のゴールと非ゴール。詳細表は docs/goals.md。毎回読み直す。
---

# ゴール

詳細・領域表・未決事項は `docs/goals.md`。ここでは判断に使う要約だけを置く。

## 目的

1. 人が読むポートフォリオ（About / Works / Blog / Contact / Links / Tools / Gadgets / Talks / Slides）を一つのオリジンで出す。
2. エージェントが読める状態を維持する（Markdown 交渉、`llms.txt`、MCP / well-known）。
3. 公開本文の正は git の MDX。ブラウザ用 CMS を正にしない。
4. 配信は Cloudflare Workers。見た目は ADR-0001。

## 完了の測り方

変更が done なのは、影響するテストが緑で、型が通り、本番相当の `pnpm build` が通ったとき。UI なら Playwright smoke か該当 spec。再現は秘密なしでローカル起動できること。

優先は (1) 公開サイトが正しい (2) 品質ゲートが機械的 (3) エージェント可読性 (4) パフォーマンス予算。デザインシステム全体適用と `/admin` は Takumi の確認待ちであり、今サイクルの必須ではない。

## 非ゴール

GitHub Issues をチケットにしない。Graphite を正にしない。ADR 本文を git に置かない。`README.md` に Linear・デプロイ変数・エージェント手順を書かない。他リポジトリへ横断デプロイするコーディネータをこのリポの成果物にしない。
