# 栞（Shiori） AI向けリファレンス

> このドキュメントはAI（LLM）が栞アノテーション体系を効率的に理解するためのリファレンスです。

## 1. 概要

**栞（Shiori）** は、HDL/RTLソースコードのコメント内に`@修飾子`形式のアノテーションを記述し、以下を自動化するツール体系です:

- **ドキュメント生成** — アノテーションからMarkdown仕様書を生成
- **妥当性確認** — アノテーションとソースコードの整合性チェック
- **テストベンチ生成** — SystemVerilogテストベンチの雛形を自動生成
- **ソースコード生成** — アノテーションからHDLソースコード雛形を生成

**対応言語:**

| 言語 | コメント記法 |
|------|-------------|
| SystemVerilog | `// @修飾子`, `/* @修飾子 */` |
| IRIS | `/// @修飾子`（要素向け）, `//! @修飾子`（ファイル向け） |

## 2. 基本構文

```
@修飾子名 引数
```

- `@`で始まる修飾子名は `[a-zA-Z_]+` パターン
- 基本は1行に1つの修飾子を記述（1行複数修飾子にも対応、後述）
- 全修飾子は省略可能（省略時は `null`）
- 未知の修飾子は警告を出力し処理を継続

### 記述位置

| 方式 | 説明 | 例 |
|------|------|-----|
| プレフィックス | コード行の直前に記述 | `// @port 入力データ` → 次の行に適用 |
| インライン | コード行末に記述 | `input logic clk, // @clock 100MHz` |
| ブロック | 連続コメント行 | `// @register` → `// @address 0x00` → `// @field ...` |

### 1行複数修飾子

1行のコメント内にスペース区切りで複数の修飾子を記述可能。既知修飾子名（KNOWN_MODIFIERS）がバウンダリとして認識され自動分割される。

```
// @port CDC入力データ @domain clk_fast @cdc async_fifo
```

- ` @既知修飾子名` パターンのみ分割対象
- 未知の `@xxx` は分割されない（前の引数の一部）
- 部分一致では分割しない（`@portable` ≠ `@port`）

## 3. 全52修飾子一覧

### 3.1 モジュール・ファイル記述（7種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@module` | テキスト | module/mod宣言前 | モジュールの説明 |
| `@brief` | テキスト | module/file | 簡潔な説明 |
| `@detail` | 複数行テキスト | module/file | 詳細説明（空行で終了） |
| `@version` | `MAJOR.MINOR.PATCH` | module | バージョン |
| `@author` | テキスト | module | 作成者 |
| `@file` | テキスト | ファイル先頭 | ファイルの説明 |
| `@license` | テキスト | ファイル先頭 | ライセンス情報 |

### 3.2 ポート・信号記述（8種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@port` | テキスト | input/output/inout | ポートの説明 |
| `@signal` | テキスト | 内部信号 | 信号の説明 |
| `@clock` | `<周波数><単位> [説明]` | クロックポート | クロック指定（例: `100MHz`） |
| `@reset` | `<極性>, <同期>` | リセットポート | リセット指定（例: `active_low, async`） |
| `@param` | テキスト | parameter/localparam | パラメータの説明 |
| `@width` | 整数 | port/signal/memory | ビット幅の明示（メモリブロックの場合はデータバス幅） |
| `@range` | `<min>..<max>` | port/signal | 値の有効範囲 |
| `@default` | 値 | port/signal | デフォルト値 |

### 3.3 型定義（3種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@enum` | テキスト | typedef enum | 列挙型の説明 |
| `@struct` | テキスト | typedef struct | 構造体の説明 |
| `@member` | テキスト | enum値/structフィールド | メンバーの説明 |

### 3.4 機能・動作記述（9種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@function` | テキスト | always_ff/always_comb | 機能ブロックの説明 |
| `@behavior` | テキスト | @function後 | 動作の説明 |
| `@timing` | `<type>: <value><unit>` | @function後 | タイミング制約 |
| `@latency` | `<数値> <単位>` | @function後 | レイテンシ（例: `1 cycles`） |
| `@throughput` | テキスト | @function後 | スループット |
| `@domain` | 識別子 | port/signal/block/memory | クロックドメイン（メモリブロックのクロックドメイン指定を含む） |
| `@protocol` | テキスト | module/group | 準拠プロトコル（例: `AXI4-Lite`） |
| `@fsm` | `states: S1,S2,...; init: S1` | FSM定義 | ステートマシン定義 |
| `@scenario` | テキスト | 動作シーケンス | シナリオ記述 |

### 3.5 レジスタ記述（5種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@register` | 識別子 | レジスタ変数 | レジスタ定義 |
| `@address` | 16進数（`0x`形式） | register/memory | アドレスマッピング |
| `@field` | `[bit:bit] NAME ACCESS 説明` | @register後 | フィールド定義 |
| `@value` | `<値式> <説明>` | @port/@signal/@field後 | 値の意味記述（複数指定可）。`@enum`+`@member`と異なり型定義を伴わない |
| `@access` | `RW\|RO\|WO\|W1C\|W1S\|RC\|RS` | register/memory | アクセス属性 |

### 3.6 メモリマップ（6種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@memory` | 識別子 | メモリブロック | メモリブロック定義 |
| `@size` | `<数値><単位>` (B/KB/MB/GB) | @memory後 | サイズ |
| `@depth` | 整数 | @memory後 | 深さ（エントリ数） |
| `@addr_unit` | `<整数><bit\|byte>` | @memory後 | アドレッシング粒度（1アドレスあたりのデータサイズ）（例: `8bit`, `1byte`） |
| `@offset` | 16進数（`0x`形式） | @group後 | 相対アドレスオフセット |
| `@endian` | `little\|big` | memory/module | エンディアン |

### 3.7 検証関連（5種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@testbench` | テキスト | テストベンチヒント | テストベンチ生成指示 |
| `@expect` | 式/テキスト | 期待値 | 期待値指定 |
| `@assert` | SVA式 | アサーション | アサーション条件 |
| `@coverage` | テキスト | カバレッジ | カバレッジポイント |
| `@constraint` | 式 | 制約 | 制約条件 |

### 3.8 構造化（5種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@group` | 識別子 | 信号グループ開始 | グループ開始 |
| `@endgroup` | なし | 信号グループ終了 | グループ終了 |
| `@ref` | 修飾名（`module.signal`） | 参照 | 他要素への参照 |
| `@see` | テキスト/パス/URL | 関連情報 | 関連ドキュメント |
| `@todo` | テキスト | TODO | 未実装・要改善 |

### 3.9 システム統合（4種）

| 修飾子 | 引数 | 適用対象 | 説明 |
|--------|------|---------|------|
| `@interface` | `<protocol> <role>` | @group後 | インターフェース役割（例: `AXI4 master`） |
| `@cdc` | `<方式>` | port/signal | CDC同期方式（`sync_2ff`, `handshake`, `fifo`, `pulse`, `gray`） |
| `@interrupt` | `<属性> [説明]` | ポート | 割り込み属性（`level_high`, `level_low`, `edge_pos`, `edge_neg`） |
| `@reset_domain` | 識別子 | @function後 | リセットドメイン指定 |

## 4. 依存関係

### 必須の前提修飾子

| 修飾子 | 前提条件 |
|--------|---------|
| `@brief`, `@detail` | `@module` または `@file` |
| `@version`, `@author` | `@module` |
| `@license` | `@file` |
| `@width` | `@port` または `@signal` または `@memory` |
| `@range`, `@default` | `@port` または `@signal` |
| `@member` | `@enum` または `@struct` |
| `@behavior`, `@timing`, `@latency`, `@throughput`, `@reset_domain` | `@function` |
| `@address`, `@access` | `@register` または `@memory` |
| `@field` | `@register` |
| `@value` | `@port` または `@signal` または `@field` |
| `@size`, `@depth`, `@addr_unit` | `@memory` |
| `@endian` | `@memory` または `@module` |
| `@offset`, `@interface` | `@group` |
| `@cdc` | `@port` または `@signal` |
| `@interrupt` | `@port` |
| `@endgroup` | `@group` |

### 排他関係

| 修飾子A | 修飾子B | 理由 |
|---------|---------|------|
| `@module` | `@file` | 適用スコープが異なる |
| `@port` | `@signal` | 宣言種別が異なる |
| `@clock` | `@reset` | 信号種別が排他的 |
| `@enum` | `@struct` | 型種別が異なる |
| `@memory` | `@register` | ブロック種別が異なる |

## 5. 記述例

### SystemVerilog

```systemverilog
// @file タイマーモジュール実装
// @license MIT

// @module Timer Controller
// @brief 汎用タイマーモジュール
// @version 1.0.0
// @author Design Team
// @detail
// プログラマブルなカウントダウンタイマー。
// 割り込み生成機能付き。
module timer_ctrl #(
    parameter DATA_WIDTH = 32  // @param データバス幅
)(
    input  logic                    clk,      // @clock 100MHz
    input  logic                    rst_n,    // @reset active_low, async

    // @group APB_IF
    // @interface APB slave
    // @protocol APB
    // @offset 0x0000
    input  logic [7:0]              paddr,    // @port アドレス
    input  logic                    pwrite,   // @port 書き込みイネーブル
    input  logic [DATA_WIDTH-1:0]   pwdata,   // @port 書き込みデータ
    output logic [DATA_WIDTH-1:0]   prdata,   // @port 読み出しデータ
    // @endgroup

    /// @port タイマー割り込み出力
    /// @interrupt level_high タイマー完了割り込み
    /// @domain clk
    output logic                    irq_out
);

    /// @signal カウンタ値
    /// @width 32
    /// @range 0..4294967295
    /// @default 0
    logic [31:0] counter;

    /// @signal CDC同期済みイネーブル
    /// @domain clk
    /// @cdc sync_2ff
    logic timer_en_sync;

    // @enum タイマーモード定義
    typedef enum logic [1:0] {
        MODE_ONESHOT  = 2'b00, // @member ワンショットモード
        MODE_REPEAT   = 2'b01, // @member リピートモード
        MODE_FREERUN  = 2'b10  // @member フリーランモード
    } timer_mode_t;

    // @struct タイマー設定構造体
    // typedef struct packed {
    //     logic [15:0] prescaler; // @member プリスケーラ値
    //     logic [15:0] threshold; // @member 閾値
    // } timer_config_t;

    // @fsm states: IDLE, RUNNING, PAUSED, DONE; init: IDLE
    // @signal ステートマシン状態
    timer_mode_t current_mode;

    // @register TIMER_CTRL
    // @address 0x00
    // @field [0]   ENABLE  RW  タイマー有効化
    // @field [1]   IRQ_EN  RW  割り込み有効化
    // @field [31:2] RSVD   RO  予約
    logic [31:0] ctrl_reg;

    // @register TIMER_COUNT
    // @address 0x04
    // @field [31:0] COUNT RW カウント値
    logic [31:0] count_reg;

    // @memory Configuration ROM
    // @address 0x1000
    // @size 4KB
    // @depth 1024
    // @access RO
    // @endian little
    logic [31:0] config_rom [0:1023];

    // @function カウントダウン処理
    // @behavior clk立ち上がりでカウンタをデクリメント
    // @timing setup: 2ns, hold: 1ns
    // @latency 1 cycles
    // @throughput 1 data/cycle
    // @reset_domain rst_n
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) counter <= '0;
        else if (counter > 0) counter <= counter - 1;
    end

    // @scenario カウントダウンシーケンス
    // ENABLE=1 -> カウント開始 -> カウント==0 -> IRQ発生

    // @testbench クロック周期: 10ns
    // @expect counter == 0 after timeout
    // @assert irq_out |-> ctrl_reg[1]
    // @coverage timer state transitions
    // @constraint count_reg inside {[1:1000]}

    // @todo ウォッチドッグ機能の追加
    // @see docs/timer_spec.md
    // @ref timer_ctrl.TIMER_CTRL

endmodule
```

### IRIS

```
//! @file タイマーモジュール実装
//! @license MIT

/// @module Timer Controller
/// @brief 汎用タイマーモジュール
/// @version 1.0.0
mod timer_ctrl #(
    DATA_WIDTH: int = 32  // @param データバス幅
)(
    in  clk: clock,       // @clock 100MHz
    in  rst_n: reset,     // @reset active_low, async

    // @group APB_IF
    // @interface APB slave
    // @protocol APB
    in  paddr: bit<8>,    // @port アドレス
    in  pwrite: bit,      // @port 書き込みイネーブル
    out prdata: bit<32>,  // @port 読み出しデータ
    // @endgroup

    /// @port タイマー割り込み
    /// @interrupt level_high
    out irq_out: bit
) {
    /// @signal カウンタ値
    /// @width 32
    let counter: bit<32>;

    // @register TIMER_CTRL
    // @address 0x00
    // @field [0] ENABLE RW タイマー有効化

    // @memory Configuration ROM
    // @address 0x1000
    // @size 4KB
    // @depth 1024
    // @access RO
    // @endian little

    // @function カウントダウン処理
    // @behavior カウンタをデクリメント
    // @reset_domain rst_n
}
```

## 6. CLIコマンド

```bash
# ドキュメント生成
shiori gen-doc <file> [-o output.md]

# 妥当性確認
shiori check <file> [--json] [--strict]

# テストベンチ生成
shiori gen-tb <file> [-o output.sv] [-m <module_index>]

# ソースコード生成
shiori gen-src <file> -f <sv|iris> [-o output] [-m <module_index>]
```

**対応拡張子:** `.sv`, `.v`, `.svh` → SystemVerilog / `.iris` → IRIS

## 7. 共通IR構造

栞は言語非依存の共通中間表現（IR）を使用します:

```
Source → Parser (SV/IRIS) → Common IR (JSON) → Engine (doc/check/tb/src)
```

IRの主要構造:
- `ShioriIR` → `source`, `file_annotations`, `modules[]`
- `Module` → `annotations`, `parameters[]`, `ports[]`, `signals[]`, `registers[]`, `memories[]`, `functions[]`, `enums[]`, `structs[]`, `fsms[]`, `scenarios[]`, `verification`, `instantiations[]`, `groups[]`, `references[]`, `todos[]`
