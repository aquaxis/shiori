# IRIS ガイド

IRIS（Immutable RTL Implementation Standard）での栞アノテーションの記述方法を解説します。

## コメント記法

IRISには4種類のコメント記法があり、栞アノテーションでは以下のように使い分けます。

| 記法 | 用途 |
|------|------|
| `///` | ドキュメンテーションコメント（モジュール・ポート・信号に対するアノテーション） |
| `//!` | ファイル/モジュール全体に対するアノテーション（`@file`, `@license`） |
| `//` | 通常のコメント（アノテーションも記述可能） |
| `/* */` | ブロックコメント |

### 推奨される使い分け

```
//! @file ファイル説明        ← ファイル全体に適用
//! @license MIT

/// @module モジュール説明     ← モジュール/要素に適用
/// @brief 簡潔な説明

mod my_module(
    in clk: clock,            /// @clock 100MHz  ← インラインで要素に適用
)
```

## SystemVerilogとの記法の違い

| 項目 | SystemVerilog | IRIS |
|------|--------------|------|
| モジュール宣言 | `module name` | `mod name` |
| ポート方向 | `input`/`output`/`inout` | `in`/`out`/`inout` |
| ビット型 | `logic` | `bit` |
| ビット幅 | `logic [7:0]` | `bit<8>` |
| パラメータ | `parameter NAME = val` | `NAME: type = val` |
| クロック型 | `logic` + `@clock` | `clock` |
| リセット型 | `logic` + `@reset` | `reset` |
| 組み合わせ回路 | `always_comb` | `comb {}` |
| 順序回路 | `always_ff @(posedge clk)` | `sync(clk) {}` |
| 文書コメント | `//` | `///` |
| ファイルコメント | `//` | `//!` |

## 完全な記述例: AXI-Lite Slave Controller

```
//! @file AXI-Lite Slave Controller実装ファイル
//! @license MIT

/// @module AXI-Lite Slave Controller
/// @brief AXI-Liteバスのスレーブ側を実装するモジュール
/// @version 1.0.0
/// @author Shiori Team
/// @detail
/// このモジュールはAXI-Liteプロトコルに準拠した
/// スレーブインターフェースを提供する。
/// 4つのレジスタ（CTRL, STATUS, DATA, IRQ）を持つ。
/// @protocol AXI4-Lite
mod axi_lite_slave #(
    ADDR_WIDTH: u32 = 8,  /// @param アドレスバス幅
    DATA_WIDTH: u32 = 32, /// @param データバス幅
)(
    in  clk:     clock,              /// @clock 100MHz システムクロック
    in  rst_n:   reset,              /// @reset active_low, async

    /// @group AXI_Write_Address_Channel
    in  awvalid: bit,                /// @port 書き込みアドレス有効
    out awready: bit,                /// @port 書き込みアドレス受付可能
    in  awaddr:  bit<ADDR_WIDTH>,    /// @port 書き込みアドレス
    /// @endgroup

    /// @group AXI_Write_Data_Channel
    in  wvalid:  bit,                /// @port 書き込みデータ有効
    out wready:  bit,                /// @port 書き込みデータ受付可能
    in  wdata:   bit<DATA_WIDTH>,    /// @port 書き込みデータ
    in  wstrb:   bit<DATA_WIDTH/8>,  /// @port 書き込みストローブ
    /// @endgroup

    /// @group AXI_Write_Response_Channel
    out bvalid:  bit,                /// @port 書き込み応答有効
    in  bready:  bit,                /// @port 書き込み応答受付可能
    out bresp:   bit<2>,             /// @port 書き込み応答ステータス
    /// @endgroup

    /// @group AXI_Read_Address_Channel
    in  arvalid: bit,                /// @port 読み出しアドレス有効
    out arready: bit,                /// @port 読み出しアドレス受付可能
    in  araddr:  bit<ADDR_WIDTH>,    /// @port 読み出しアドレス
    /// @endgroup

    /// @group AXI_Read_Data_Channel
    out rvalid:  bit,                /// @port 読み出しデータ有効
    in  rready:  bit,                /// @port 読み出しデータ受付可能
    out rdata:   bit<DATA_WIDTH>,    /// @port 読み出しデータ
    out rresp:   bit<2>,             /// @port 読み出し応答ステータス
    /// @endgroup
) {
    /// @enum ステートマシンの状態定義
    enum state_t: bit<3> {
        S_IDLE  = 3'b000, /// @member アイドル状態
        S_WADDR = 3'b001, /// @member 書き込みアドレス受付
        S_WDATA = 3'b010, /// @member 書き込みデータ受付
        S_WRESP = 3'b011, /// @member 書き込み応答
        S_RADDR = 3'b100, /// @member 読み出しアドレス受付
        S_RDATA = 3'b101, /// @member 読み出しデータ応答
    }

    /// @fsm states: S_IDLE, S_WADDR, S_WDATA, S_WRESP, S_RADDR, S_RDATA; init: S_IDLE
    /// @signal ステートマシンの現在状態
    let current_state: state_t;
    /// @signal ステートマシンの次状態
    let next_state: state_t;

    /// @register CTRL_REG
    /// @address 0x00
    /// @field [0]   ENABLE   RW  モジュール有効化
    /// @field [1]   IRQ_EN   RW  割り込み有効化
    /// @field [31:2] RESERVED RO  予約（常に0）
    let ctrl_reg: bit<DATA_WIDTH>;

    /// @register STATUS_REG
    /// @address 0x04
    /// @field [0] BUSY    RO  処理中フラグ
    /// @field [1] ERROR   RO  エラーフラグ
    /// @field [2] DONE    RO  完了フラグ
    let status_reg: bit<DATA_WIDTH>;

    /// @register DATA_REG
    /// @address 0x08
    /// @field [31:0] DATA RW  データレジスタ
    let data_reg: bit<DATA_WIDTH>;

    /// @register IRQ_REG
    /// @address 0x0C
    /// @field [0] IRQ_STATUS W1C 割り込みステータス
    let irq_reg: bit<DATA_WIDTH>;

    /// @function アドレスデコード処理
    /// @behavior 書き込みアドレスからレジスタを選択
    /// @latency 0 cycles
    comb {
        // アドレスデコードロジック
    }

    /// @function レジスタ書き込み処理
    /// @behavior clk立ち上がりでデータをレジスタに書き込む
    /// @timing setup: 2ns, hold: 1ns
    /// @domain clk
    sync(clk) {
        if !rst_n {
            ctrl_reg = 0;
            data_reg = 0;
            irq_reg  = 0;
        } else {
            // レジスタ書き込みロジック
        }
    }

    /// @function レジスタ読み出し処理
    /// @behavior アドレスに応じたレジスタ値をrdata出力に反映
    /// @latency 1 cycles
    sync(clk) {
        if !rst_n {
            rdata = 0;
        } else {
            // レジスタ読み出しロジック
        }
    }

    /// @scenario 書き込みシーケンス
    /// REQ: awvalid=1 -> ACK: awready=1 -> wvalid=1 -> wready=1 -> bvalid=1 -> bready=1

    /// @testbench クロック周期: 10ns
    /// @expect ctrl_reg == 0x00 after reset
    /// @assert awvalid && awready |-> ##1 wready
    /// @coverage state transitions
    /// @constraint awaddr inside {[0:0x0F]}

    /// @todo エラーハンドリングの追加
    /// @see docs/axi_lite_spec.md
    /// @ref axi_lite_slave.STATUS_REG
}
```

## 1行複数修飾子

1行のコメント内に複数の修飾子をスペース区切りで記述できます。

```
/// @port CDC入力データ @domain clk_fast @cdc async_fifo
in cdc_data_in: bit<8>,

/// @clock 100MHz @domain sys_clk
in clk: clock,
```

既知の修飾子名のみが分割バウンダリとなります。未知の `@xxx` は前の修飾子の引数の一部として扱われます。

## IRIS固有の注意点

### クロック・リセットの型

IRISではクロックとリセットに専用の型（`clock`, `reset`）があります。栞の `@clock`/`@reset` アノテーションと組み合わせて使用します。

```
in clk:   clock,  /// @clock 100MHz
in rst_n: reset,  /// @reset active_low, async
```

### ファイルアノテーション

ファイル全体に対するアノテーション（`@file`, `@license`）は `//!` コメントを使用します。

```
//! @file ファイルの説明
//! @license MIT
```

### let による信号宣言

IRISでは内部信号を `let` で宣言します。

```
/// @signal カウント値
let count: bit<8>;
```

### 値の意味記述

`@value` を使うと、ポート・信号・レジスタフィールドの特定の値に意味を付与できます。`@enum` + `@member` による型定義が不要な場合に便利です。

```
/// @port ステータス出力
/// @value 0x00 正常
/// @value 0x01 ビジー
/// @value 0xFF エラー
out status: bit<8>,
```

### パラメータ構文

IRISのパラメータは `名前: 型 = 値` の形式です。

```
mod my_module #(
    WIDTH: u32 = 8,   /// @param データ幅
    DEPTH: u32 = 256, /// @param FIFO深さ
)(
```

### メモリブロック

IRISでもメモリブロックを `@memory` で定義できます。`@width`でデータバス幅、`@addr_unit`でアドレッシング粒度、`@domain`でクロックドメインを指定できます。

```
/// @memory BUFFER_RAM
/// @address 0x4000
/// @size 16KB
/// @depth 4096
/// @width 32
/// @addr_unit 8bit
/// @access RW
/// @domain clk_sys
/// @detail 内部データの一時保存用SRAMエリア
let ram_data: bit<32>[4096];
```

### インターフェース定義

`@group` と `@interface` でバスインターフェースの役割を明示します。

```
/// @group AXI_Write_Channel
/// @interface AXI4-Lite slave
in  awvalid: bit,      /// @port 書き込みアドレス有効
out awready: bit,      /// @port 書き込みアドレス受付可能
in  awaddr:  bit<8>,   /// @port 書き込みアドレス
/// @endgroup
```

### CDC（クロックドメイン交差）

異なるクロックドメイン間の信号には `@cdc` で同期方式を明記します。

```
/// @signal ステータス転送（非同期）
/// @cdc sync_2ff clk_core -> clk_sys
/// @domain clk_sys
let status_sync: bit;
```

### 割り込み信号

割り込みポートには `@interrupt` でトリガ種別を指定します。

```
/// @port 異常検知通知
/// @interrupt edge_pos
out err_irq: bit,
```
