# 0001. 文書を種類別に分け、経過は PR に、残作業は Issue に置く

- 状態：採用
- 日付：2026-12-15
- 決めた人：ユーザー

## 背景

分野ごとの `PLAN.md` に、計画・仕様・決定・作業記録・調査が同居していた。画面UIの計画は約23,000字で、その大半が再設計前の記録だった。今の仕様を読み分けにくく、実在しないファイルへの言及や、新旧で食い違う指示が残った。`docs/presentation/AGENTS.md` は、`src/` のコードを触っても Claude にも Codex にも自動では読まれない場所にあった。

## 決定

- `AGENTS.md` を唯一の指示の本体にし、`CLAUDE.md` はそれを取り込む1行だけにする。分野ごとに守ることは仕様の冒頭に書き、`AGENTS.md` の対応表で案内する。
- 文書を `specs/`・`plans/`・`decisions/`・`research/` に分ける。読み手は AI が主で、ユーザーは索引・仕様の要点・決定を読む。
- 終わった計画と古い記録は、要点を移して削除する。
- 残作業は GitHub Issues。AI は不具合と未検証の項目を起票してよく、新機能と方針は先にユーザーに確認する。大きな作業の詳しい計画は `docs/plans/` に置く。
- 作業の経過は PR とコミットに書く。大きい変更だけ PR にする。
- 文書の検査をテストに加え、GitHub Actions で動かす。文書は日本語で書く。

## 却下した案

- 分野別のフォルダを保ち、中だけを分ける：移動は少ないが、種類ごとの更新の決まりが見えにくい。
- 仕様駆動のツール（OpenSpec など）：変更ごとの文書が増え、確認の手間が大きい。
- 古い記録を `archive/` に残す：検索に掛かり、古い情報を拾う事故が続く。
- 作業ごとの記録ファイル：増え続ける。
- 残作業を `docs/ROADMAP.md` に置く（提案時の推奨）：ユーザーは Issues を選んだ。

## 影響

仕様を変える変更では、同じ変更の中で `specs/` を書き換える必要がある。Issues を読むには `gh` とネット接続が要る。
参考にした資料：[OpenAI の docs 構成](https://openai.com/index/harness-engineering/)、[Claude Code の指示ファイル](https://code.claude.com/docs/en/memory)、[Codex の AGENTS.md](https://developers.openai.com/codex/guides/agents-md)、[指示ファイルの効果の実験](https://arxiv.org/abs/2602.11988)、[ADR](https://www.martinfowler.com/bliki/ArchitectureDecisionRecord.html)、[Google の文書の指針](https://github.com/google/styleguide/blob/gh-pages/docguide/best_practices.md)、[仕様駆動ツールの比較](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)。
