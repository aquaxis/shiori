# 栞（Shiori） ユーザガイド

栞（Shiori）は、HDL/RTLソースコードに「道標（アノテーション）」を埋め込むことで、ドキュメント生成・妥当性確認・テストベンチ生成・ソースコード生成を自動化するツールです。

## コンセプト

ソースコードの中に、AIと人間のための「道標（アノテーション）」を挟み込むことで、迷いのない開発・検証フローを実現します。

- **人が読める** — Markdownベースの自然な記法
- **AIが読める** — `@修飾子`による構造化された構文
- **必要最低限** — 既存のコメントに数行追加するだけ

## 対応言語

| 言語 | コメント記法 | 備考 |
|------|-------------|------|
| SystemVerilog | `//`, `/* */` | IEEE 1800-2023準拠 |
| IRIS | `//`, `/* */`, `///`, `//!` | Immutable RTL Implementation Standard |

## 目次

1. [クイックスタート](doc/01-quickstart.md) — インストールから初回実行まで
2. [修飾子リファレンス](doc/02-annotation-reference.md) — 全50修飾子の構文・用途・記述例
3. [SystemVerilogガイド](doc/03-systemverilog-guide.md) — SystemVerilogでの記述方法と完全な例
4. [IRISガイド](doc/04-iris-guide.md) — IRISでの記述方法と完全な例
5. [CLIリファレンス](doc/05-cli-reference.md) — 全コマンド・オプションの説明
6. [ベストプラクティス](doc/06-best-practices.md) — 効果的なアノテーションの書き方
7. [FAQ](doc/07-faq.md) — よくある質問と回答

## Appendix

- [AI向けリファレンス（日本語）](spec/A1-ai-reference-ja.md) — AIが栞を理解するための簡潔なリファレンス
- [AI Reference (English)](spec/A1-ai-reference-en.md) — Concise reference for AI to understand Shiori

## 機能一覧

| 機能 | CLI コマンド | 説明 |
|------|------------|------|
| ドキュメント生成 | `shiori gen-doc` | アノテーションからMarkdown仕様書を生成 |
| 妥当性確認 | `shiori check` | アノテーションとソースコードの整合性チェック |
| テストベンチ生成 | `shiori gen-tb` | アノテーションからSystemVerilogテストベンチを生成 |
| ソースコード生成 | `shiori gen-src` | アノテーションからHDLソースコード雛形を生成 |

## ライセンス

MIT
