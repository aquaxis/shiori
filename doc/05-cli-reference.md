# CLI リファレンス

栞CLIは `shiori` コマンドとして提供され、すべての機能に統一的にアクセスできます。

## インストールと実行

```bash
# ビルド後、npxで実行
npx shiori <command> [options]

# または直接実行
node dist/cli.js <command> [options]
```

## 共通オプション

```
--version   バージョンを表示
--help      ヘルプを表示
```

## コマンド一覧

### `shiori check` — 妥当性確認

アノテーションとソースコードの整合性をチェックします。

```bash
shiori check <file> [options]
```

**引数:**

| 引数 | 説明 |
|------|------|
| `<file>` | 対象ファイル（`.sv`, `.v`, `.svh`, `.iris`） |

**オプション:**

| オプション | 説明 |
|-----------|------|
| `--json` | 結果をJSON形式で出力 |
| `--strict` | 警告をエラーとして扱い、警告がある場合にexit code 1を返す |

**使用例:**

```bash
# 基本的なチェック
shiori check my_module.sv

# JSON出力（CI/CD向け）
shiori check my_module.sv --json

# 厳格モード（警告もエラー扱い）
shiori check my_module.sv --strict

# IRISファイルのチェック
shiori check my_module.iris
```

**チェック項目:**

| チェック | 説明 |
|---------|------|
| width-mismatch | `@width`とポート/信号のビット幅の不一致 |
| range-exceeds-width | `@range`の範囲がビット幅を超過 |
| malformed-range | `@range`の形式不正 |
| port-direction | ポート方向の不一致 |
| address-overlap | レジスタアドレスの重複 |
| field-overlap | レジスタフィールドのビット範囲重複 |
| malformed-field | `@field`の形式不正 |
| address-alignment | アドレスのアライメント不正 |
| missing-annotation | アノテーションなしの要素（警告レベル） |

**出力例（テキスト）:**

```
=== 栞（Shiori）検証レポート ===
対象: axi_lite_slave.sv

--- エラー (0件) ---
（なし）

--- 警告 (1件) ---
[WARN] missing-annotation: ポート 'debug_out' にアノテーションがありません

--- 情報 (1件) ---
[INFO] アノテーション付き要素: 15 / 16

検証完了: エラー 0件、警告 1件
```

**出力例（JSON）:**

```json
{
  "errors": [],
  "warnings": [
    {
      "code": "missing-annotation",
      "message": "ポート 'debug_out' にアノテーションがありません",
      "severity": "warning"
    }
  ],
  "info": [
    {
      "code": "annotation-coverage",
      "message": "アノテーション付き要素: 15 / 16",
      "severity": "info"
    }
  ]
}
```

**Exit Code:**

| コード | 条件 |
|--------|------|
| 0 | エラーなし（`--strict`なしの場合、警告のみでも0） |
| 1 | エラーあり、または `--strict` で警告あり |

### `shiori gen-doc` — ドキュメント生成

アノテーションからMarkdown形式の仕様書を生成します。

```bash
shiori gen-doc <file> [options]
```

**オプション:**

| オプション | 説明 |
|-----------|------|
| `-o, --output <path>` | 出力先ファイルパス（省略時は標準出力） |

**使用例:**

```bash
# 標準出力に表示
shiori gen-doc my_module.sv

# ファイルに出力
shiori gen-doc my_module.sv -o docs/my_module_spec.md

# IRISから生成
shiori gen-doc my_module.iris -o docs/spec.md
```

**生成される内容:**

- モジュール概要（`@module`, `@brief`, `@detail`, `@version`, `@author`）
- パラメータ一覧（`@param`）
- ポート一覧（`@port`, `@clock`, `@reset`, `@group`）
- 内部信号一覧（`@signal`）
- 型定義（`@enum`, `@struct`, `@member`）
- レジスタマップ（`@register`, `@address`, `@field`）
- 機能ブロック（`@function`, `@behavior`, `@timing`, `@latency`）
- FSM状態遷移図（`@fsm` → Mermaid形式）
- シナリオ（`@scenario`）
- 検証情報（`@expect`, `@assert`, `@coverage`）
- 参照・TODO（`@ref`, `@see`, `@todo`）

### `shiori gen-tb` — テストベンチ生成

アノテーションからSystemVerilogテストベンチを生成します。

```bash
shiori gen-tb <file> [options]
```

**オプション:**

| オプション | 説明 |
|-----------|------|
| `-o, --output <path>` | 出力先ファイルパス（省略時は標準出力） |
| `-m, --module <index>` | 対象モジュールのインデックス（デフォルト: 0） |

**使用例:**

```bash
# テストベンチを生成
shiori gen-tb my_module.sv -o my_module_tb.sv

# IRISから生成
shiori gen-tb design.iris -o design_tb.sv

# 2番目のモジュールを対象
shiori gen-tb multi_module.sv -m 1
```

**生成される内容:**

- `timescale` ディレクティブ
- テストベンチモジュール宣言（`<モジュール名>_tb`）
- 信号宣言（DUTのポートに対応）
- DUTインスタンシエーション
- クロック生成（`@clock`の周波数から半周期を自動計算）
- リセットシーケンス（`@reset`の極性・同期方式に対応）
- レジスタアクセスタスク（`@register` + `@field`のアクセス属性別テスト）
- 期待値チェック（`@expect`）
- SVAアサーション（`@assert`）
- カバレッジグループ（`@coverage`）
- ウォッチドッグタイマー

### `shiori gen-src` — ソースコード生成

アノテーションからHDLソースコードの雛形を生成します。

```bash
shiori gen-src <file> [options]
```

**オプション:**

| オプション | 説明 |
|-----------|------|
| `-o, --output <path>` | 出力先ファイルパス（省略時は標準出力） |
| `-f, --format <format>` | 出力形式: `sv`（デフォルト）または `iris` |
| `-m, --module <index>` | 対象モジュールのインデックス（デフォルト: 0） |

**使用例:**

```bash
# IRIS → SystemVerilog雛形
shiori gen-src design.iris -f sv -o design.sv

# IRIS → IRIS再生成
shiori gen-src design.iris -f iris -o design_clean.iris

# SV → SV再生成（アノテーション正規化）
shiori gen-src existing.sv -f sv -o normalized.sv
```

**生成される内容（SV）:**

- ファイル/モジュールアノテーション
- モジュール宣言（パラメータ、ポート）
- enum/struct 型定義
- 内部信号宣言
- レジスタ宣言（アノテーション付き）
- FSM骨格（typedef enum, always_ff, always_comb）
- 機能ブロック骨格（always_ff/always_comb + TODOコメント）
- 検証情報（@expect, @assert, @coverage）
- TODOコメント

**生成される内容（IRIS）:**

- ファイル/モジュールアノテーション（`//!`, `///`）
- モジュール宣言（IRIS構文: `mod`, `in`/`out`, `bit<N>`）
- enum/struct定義
- 信号宣言（`let`）
- レジスタ宣言
- FSM骨格（`sync(clk) {}`, `case`）
- 機能ブロック骨格（`comb {}`/`sync(clk) {}`）

## 対応ファイル拡張子

| 拡張子 | 言語 |
|--------|------|
| `.sv` | SystemVerilog |
| `.v` | SystemVerilog（Verilog互換） |
| `.svh` | SystemVerilog（ヘッダ） |
| `.iris` | IRIS |
