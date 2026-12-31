# Agent Setup（Your Setup への段階移行）

Lauren（[@poteto](https://x.com/poteto)）の 4 段セットアップを、`ta93abe/me` だけに、壊せる変更を入れずに寄せる。本番は `main` 到着で Cloudflare Workers Builds がデプロイする。**この文書のどの段階も、Takumi が repo / Cloudflare 設定を変えるまでデプロイ経路を変えない。** 新しい CI はすべて advisory（`continue-on-error: true`）。マージはしない。他リポジトリには触れない。

判断スキル（毎回読む）:

- [`.agents/skills/design-principles/SKILL.md`](../.agents/skills/design-principles/SKILL.md)
- [`.agents/skills/project-goals/SKILL.md`](../.agents/skills/project-goals/SKILL.md)
- [`.agents/skills/review-bar/SKILL.md`](../.agents/skills/review-bar/SKILL.md)
- [`.agents/skills/skill-eval/SKILL.md`](../.agents/skills/skill-eval/SKILL.md)

ゴールの表は [`docs/goals.md`](./goals.md)。

## 現状（調査）

| 面                     | 今あるもの                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| エージェント手順       | `AGENTS.md` が長い。判断と手続きが混在していた                                                                               |
| 品質                   | `quality.yml` が lint / format / unit / `astro check` を **blocking**                                                        |
| シフトレフト           | `shift-left.yml` が散文ルールと `pnpm build` を **advisory**                                                                 |
| セキュリティ           | `security.yml`（audit + gitleaks）                                                                                           |
| E2E / perf             | `e2e.yml` / `perf.yml`（ubuntu、Chromium）                                                                                   |
| Agent readiness        | `agent-ready.yml`（isitagentready + markdown 交渉）                                                                          |
| Entire Gates           | Entire.com の外部ゲート。PR 承認 + CI。このリポの workflow ではない                                                          |
| デプロイ               | `cloudflare.config.ts` があるブランチで Workers Builds。`main` は `pnpm exec cf deploy --prebuilt`。非本番は versions create |
| マージ設定（参照のみ） | squash / merge commit / rebase すべて許可。auto-merge オフ。GitHub Issues オフ                                               |
| 所有                   | 個人アカウント `ta93abe` の **public** リポジトリ                                                                            |

### GitHub merge queue は使えない

[GitHub Docs: Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) の対象は次だけである。

- organization 所有の **public** リポジトリ（プラン不問）
- GitHub Enterprise Cloud の organization 所有 **private** リポジトリ

**個人アカウント所有の public リポジトリには merge queue が無い。** このリポを org に移さない限り、GitHub 純正キューは選択肢にならない。加えて純正キューは **PR をキューに入れる** 仕組みであり、スライドの「no PRs」とは一致しない。

### 代わりの単一ライター

shadow のシリアライザ（`scripts/agent-setup/serializer.mjs` + `shadow-serializer.yml`）が目指す形:

1. エージェントは PR を必須にせず、将来は `queue/<id>` ブランチへ push する（いまは PR の head SHA をバッチとみなして計画するだけ）。
2. 小さなバッチ（既定 4）に切る。
3. 検査する SHA と陸揚げする SHA を一致させる（exact-SHA）。
4. バッチが落ちたら O(log N) で最初の悪いコミットを特定し、それ以降は載せない。
5. 成功分は squash か fast-forward。merge commit は作らない。
6. **shadow では main に絶対書かない。** `canWriteMain` は `mode=enforce` かつ `allowMainWrite=true` のときだけ真。CI はフラグを渡さない。`persist-credentials: false`。

Workers Builds は **main への到着** で本番を出す。シリアライザが main に書けばそのまま本番になる。だから fail-closed の切替は Takumi の承認後だけ。また `cloudflare.config.ts` がある非 main ブランチは versions create の対象になり得る。`queue/*` を使い始めたら、Cloudflare 側でそのブランチを本番・プレビューから外す作業が別途要る（こちらでは設定を変えない）。

## 目標デザイン（4 段）

1. **短いスキル** — `.agents/skills/` を毎回読む。原則・ゴール・レビュー合格線・評価。手続きは型とテスト。
2. **ビルドとレビューを分ける** — 別モデル。自己レビュー禁止。止めるのは再現できた問題だけ。最大 2 ラウンド。
3. **main を直列化** — ライターは一人（キュー）。PR はエージェントの正にしない。exact-SHA CI、失敗は bisect、merge commit なし。
4. **スキル編集を評価** — 実摩擦 → 編集候補 → 盲目 A/B。リフトゼロは削除。

## 段階

### Stage 0 — いま（shadow）

入っているもの:

- 判断スキル 4 本と `AGENTS.md` からのポインタ
- スキルの短さ / frontmatter / リンク切れを `pnpm check:skills` で検査
- 既存の `pnpm check:shift-left`（未知スクリプト、README 読者、ADR、Graphite）
- `Shadow review (advisory)` — ビルダー ≠ レビュアー、ラウンド上限、reproduced 以外は非 blocking
- `Shadow serializer (advisory)` — バッチ計画 + exact-SHA + bisect。main 不書き込みを検証
- `Shadow skill eval (advisory)` — フィクスチャの盲目 A/B。実モデルなし
- ユニットテストは `quality.yml` の `pnpm test:run` に乗る（ここだけ従来どおり blocking）

やっていない（意図的）:

- ブランチプロテクション / ruleset / merge queue / secrets / Cloudflare の変更
- main への自動陸揚げ
- 実モデルによる独立レビュー呼び出し（API キーも増やさない）
- 実モデルによるスキル A/B（課金が発生する）
- macOS / Windows runner
- Entire Gates の置き換え

**ロールバック:** この PR をマージしなければ何も変わらない。マージ後に戻すなら、`.agents/skills/`・`scripts/agent-setup/`・shadow workflow 3 本と `AGENTS.md` / `docs/agent-setup.md` の追加を revert する。`quality.yml` の必須チェックは触っていないので、revert 中も本番デプロイは従来どおり。

### Stage 1 — opt-in（Takumi が決めてから）

- エージェントは「この PR は独立レビュー済み」レポートを任意で付ける。
- シリアライザを `workflow_dispatch` で特定 SHA に対して人手実行する（まだ main に書かない）。
- スキル編集 PR だけ `pnpm agent-setup:eval` の結果を本文に貼る。

**ロールバック:** dispatch を使わなければ Stage 0 と同じ。workflow を disable してもよい（設定変更は Takumi）。

### Stage 2 — enforce の手前（repo 設定が必要）

Takumi が GitHub UI で行う。エージェントは触らない。

1. merge commit をオフ（squash か rebase のみ）。
2. 既存の Quality / Security / lockfile / E2E を required checks にするかどうか確認。
3. shadow ジョブの `continue-on-error` を外す **前に**、赤が本番由来でないことを見る（例: Security の既存 `ws` advisory）。
4. Entire Gates を「PR 必須」のままにするか、キュー陸揚げと両立するか決める。
5. Workers Builds が `queue/*` や一時ブランチで versions create しないよう、Cloudflare 側を確認する。

**ロールバック:** required checks を外し、merge commit を再許可する。`continue-on-error: true` を戻す。Cloudflare のブランチフィルタを戻す。main の中身は変わらない。

### Stage 3 — fail-closed 切替（本番経路に触れる。承認必須）

どれか一つ:

- **A. org へ移して GitHub merge queue**（まだ PR はある。スライドの no PRs には足りない）
- **B. カスタムシリアライザが squash/ff で main に書く**（GitHub App または `GH_TOKEN` の contents: write。最小権限。exact-SHA が緑のときだけ）
- **C. 当面 PR + squash + required checks のまま**（直列化は人手）

B を選ぶときだけ、シリアライザの `mode=enforce` と `allowMainWrite` を **別 PR で** 足す。その PR が main に入った瞬間からライターが本番を動かす。Workers Builds のコマンドは変えない（従来どおり main で `pnpm exec cf deploy --prebuilt`）。

**ロールバック:** App の権限を切る、または enforce ジョブを disable。最後に陸揚げした SHA が悪いなら git revert を main に載せる（これも本番デプロイを踏む）。bisect 済みなら悪いコミットは載っていない想定。

## Fail-closed 切替チェックリスト（Takumi）

こちらでは実行しない。

1. Security の既存 high（`ws` via `@astrojs/cloudflare`）を先に main で処理するか、ゲート対象外にするか決める。
2. required status checks に何を入れるか（Quality は既存。shadow を required にするのは Stage 2 以降）。
3. merge commit 禁止。
4. 誰が main に push できるか（Takumi のみ / App のみ）。
5. Cloudflare Workers Builds の対象ブランチが `main` の本番だけか。
6. Entire Gates をキュー方式と両立させるか外すか。
7. 独立レビュー用モデルと、必要なら API シークレット。
8. スキル評価の月次予算。

## コスト

| 項目                  | Stage 0（いま）                                                                               | 後段                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| GitHub Actions        | ubuntu-latest のみ。shadow 3 ジョブ + shift-left の skills 検査。各 1–2 分、pnpm install 込み | 同じ。macOS / Windows は使わない（e2e も ubuntu Chromium）                      |
| モデル（レビュー）    | 呼ばない。プロトコル検査だけ                                                                  | 1 PR あたりレビュー 1–2 ラウンド。ビルドは既存の Grok、レビューは別モデルを推奨 |
| モデル（スキル eval） | フィクスチャのみ。$0                                                                          | 推奨初期: タスク 10 × 2 バリアント × 1 採点。月にスキル編集が数本なら小さい     |
| Cloudflare            | 変更なし。追加デプロイなし                                                                    | enforce 後も「main のときだけ本番」。キューブランチの versions create に注意    |
| GitHub merge queue    | 個人 public では不可。org 移転が前提                                                          | org 移転の運用コスト vs カスタムシリアライザの App 保守                         |

## コマンド（ローカル）

```bash
pnpm check:skills
pnpm check:shift-left
pnpm agent-setup:review -- --report path/to/review.json
pnpm agent-setup:serialize -- --mode shadow --base origin/main --head HEAD
pnpm agent-setup:eval
pnpm test:run
```

## 機械側に移したもの

| ルール                                                | 置き場                                 |
| ----------------------------------------------------- | -------------------------------------- |
| 判断スキルが短い / frontmatter / AGENTS.md が指す     | `scripts/agent-setup/skills-check.mjs` |
| 自己レビュー禁止、ラウンド上限、再現以外は非 blocking | `scripts/agent-setup/review.mjs`       |
| バッチ、exact-SHA、bisect、main 不書き込み            | `scripts/agent-setup/serializer.mjs`   |
| 盲目ラベル、リフトゼロは削除                          | `scripts/agent-setup/eval.mjs`         |
| 未知 pnpm スクリプト、README 読者、ADR、Graphite      | `scripts/shift-left/`                  |
| コンテンツ未知キー、ナビ、redirect                    | 既存 Vitest / content schema           |

## エージェントの作業の仕方（目標。Stage 0 ではまだ PR を使う）

1. スキル 4 本を読む。
2. ブランチで実装する。自己レビューしない。
3. 将来: `queue/<topic>` へ push。人間向け説明が要るときだけ PR を開く。
4. シリアライザが exact-SHA CI → 成功なら squash/ff、失敗なら bisect して悪い SHA を外す。
5. スキルを触ったら eval ハーネス。リフトが無ければその編集を捨てる。
