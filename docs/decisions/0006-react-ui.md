# 0006. 画面UIは React＋shadcn/ui

- 状態：採用
- 日付：2026-12-15
- 決めた人：ユーザー

## 背景

台の外側の画面（データ・設定・台を選ぶ）は、`main.ts` が DOM を直接書いていた。操作と数字が台を隠し、設定を「適用」すると台が消える分かりにくさもあった。

## 決定

React＋shadcn/ui（土台は Radix、Tailwind v4、アイコンは lucide）にする。React は画面UIだけを描き、筐体と描画ループは `main.ts` に残す。「台を選ぶ」と「設定」を分け、設定はすぐ反映する。開発者向けの項目は設定の一番下に畳む。

## 却下した案

- Basecoat＋Tailwind（計画の推奨）：DOM を直接書く形を保て、依存と配布サイズが小さい。ユーザーは React を選んだ。
- Web Awesome、Zag.js＋自前の CSS。比較は [research/ui](../research/ui.md)。

## 影響

配布サイズが増えた（最初の組み込みで gzip +120 kB）。JSX は Node で直接実行できないので、`.tsx` は `src/ui/` に閉じ込め、`tools/` から読まない。
