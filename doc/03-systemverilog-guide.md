# SystemVerilog ガイド

SystemVerilogでの栞アノテーションの記述方法を、完全な例を交えて解説します。

## コメント記法

SystemVerilogでは、以下のコメント内にアノテーションを記述します。

```systemverilog
// @修飾子名 引数          ← 行コメント
/* @修飾子名 引数 */       ← ブロックコメント
```

## 記述位置のパターン

### プレフィックス（直前行）

コード行の直前にコメントとして記述すると、次のコード要素に適用されます。

```systemverilog
// @signal ステートマシンの現在状態
logic [2:0] current_state;
```

### インライン（行末）

コード行の末尾に記述すると、その行のコード要素に適用されます。

```systemverilog
input logic clk,      // @clock 100MHz
input logic rst_n,    // @reset active_low, async
input logic [7:0] din // @port 入力データ
```

### ブロック（連続行）

連続するコメント行は、まとまって次のコード要素に適用されます。

```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0]   ENABLE   RW  モジュール有効化
// @field [1]   IRQ_EN   RW  割り込み有効化
// @field [31:2] RESERVED RO  予約
logic [DATA_WIDTH-1:0] ctrl_reg;
```

## 完全な記述例: AXI-Lite Slave Controller

以下は、AXI-Liteスレーブコントローラの完全な記述例です。

```systemverilog
// @file AXI-Lite Slave Controller実装ファイル
// @license MIT

// @module AXI-Lite Slave Controller
// @brief AXI-Liteバスのスレーブ側を実装するモジュール
// @version 1.0.0
// @author Shiori Team
// @detail
// このモジュールはAXI-Liteプロトコルに準拠した
// スレーブインターフェースを提供する。
// 4つのレジスタ（CTRL, STATUS, DATA, IRQ）を持つ。
// @protocol AXI4-Lite
module axi_lite_slave #(
    parameter ADDR_WIDTH = 8,  // @param アドレスバス幅
    parameter DATA_WIDTH = 32  // @param データバス幅
)(
    input  logic                    clk,      // @clock 100MHz システムクロック
    input  logic                    rst_n,    // @reset active_low, async

    // @group AXI_Write_Address_Channel
    input  logic                    awvalid,  // @port 書き込みアドレス有効
    output logic                    awready,  // @port 書き込みアドレス受付可能
    input  logic [ADDR_WIDTH-1:0]   awaddr,   // @port 書き込みアドレス
    // @endgroup

    // @group AXI_Write_Data_Channel
    input  logic                    wvalid,   // @port 書き込みデータ有効
    output logic                    wready,   // @port 書き込みデータ受付可能
    input  logic [DATA_WIDTH-1:0]   wdata,    // @port 書き込みデータ
    input  logic [DATA_WIDTH/8-1:0] wstrb,    // @port 書き込みストローブ
    // @endgroup

    // @group AXI_Write_Response_Channel
    output logic                    bvalid,   // @port 書き込み応答有効
    input  logic                    bready,   // @port 書き込み応答受付可能
    output logic [1:0]              bresp     // @port 書き込み応答ステータス
    // @endgroup
);

    // --- 型定義 ---

    // @enum ステートマシンの状態定義
    typedef enum logic [2:0] {
        S_IDLE  = 3'b000, // @member アイドル状態
        S_WADDR = 3'b001, // @member 書き込みアドレス受付
        S_WDATA = 3'b010, // @member 書き込みデータ受付
        S_WRESP = 3'b011, // @member 書き込み応答
        S_RADDR = 3'b100, // @member 読み出しアドレス受付
        S_RDATA = 3'b101  // @member 読み出しデータ応答
    } state_t;

    // --- FSM ---

    // @fsm states: S_IDLE, S_WADDR, S_WDATA, S_WRESP, S_RADDR, S_RDATA; init: S_IDLE
    // @signal ステートマシンの現在状態
    state_t current_state;
    // @signal ステートマシンの次状態
    state_t next_state;

    // --- レジスタマップ ---

    // @register CTRL_REG
    // @address 0x00
    // @field [0]    ENABLE   RW  モジュール有効化
    // @field [1]    IRQ_EN   RW  割り込み有効化
    // @field [31:2] RESERVED RO  予約（常に0）
    logic [DATA_WIDTH-1:0] ctrl_reg;

    // @register STATUS_REG
    // @address 0x04
    // @field [0] BUSY    RO  処理中フラグ
    // @field [1] ERROR   RO  エラーフラグ
    // @field [2] DONE    RO  完了フラグ
    logic [DATA_WIDTH-1:0] status_reg;

    // @register DATA_REG
    // @address 0x08
    // @field [31:0] DATA RW  データレジスタ
    logic [DATA_WIDTH-1:0] data_reg;

    // @register IRQ_REG
    // @address 0x0C
    // @field [0] IRQ_STATUS W1C 割り込みステータス
    logic [DATA_WIDTH-1:0] irq_reg;

    // --- 機能ブロック ---

    // @function アドレスデコード処理
    // @behavior 書き込みアドレスからレジスタを選択
    // @latency 0 cycles
    always_comb begin
        // アドレスデコードロジック
    end

    // @function レジスタ書き込み処理
    // @behavior clk立ち上がりでデータをレジスタに書き込む
    // @timing setup: 2ns, hold: 1ns
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            ctrl_reg <= '0;
            data_reg <= '0;
            irq_reg  <= '0;
        end else begin
            // レジスタ書き込みロジック
        end
    end

    // --- 検証情報 ---

    // @scenario 書き込みシーケンス
    // REQ: awvalid=1 -> ACK: awready=1 -> wvalid=1 -> wready=1

    // @testbench クロック周期: 10ns
    // @expect ctrl_reg == 0x00 after reset
    // @assert awvalid && awready |-> ##1 wready
    // @coverage state transitions
    // @constraint awaddr inside {[0:0x0F]}

    // @todo エラーハンドリングの追加
    // @see docs/axi_lite_spec.md
    // @ref axi_lite_slave.STATUS_REG

endmodule
```

## 1行複数修飾子

1行のコメント内に複数の修飾子をスペース区切りで記述できます。関連する修飾子をまとめて書くことで、記述を簡潔にできます。

```systemverilog
// @port CDC入力データ @domain clk_fast @cdc async_fifo
input logic [7:0] cdc_data_in;

// @clock 100MHz @domain sys_clk
input logic clk;

// @port データ出力 @endgroup
output logic [7:0] data_out;
```

既知の修飾子名のみが分割バウンダリとなります。未知の `@xxx` は前の修飾子の引数の一部として扱われます。

## アノテーション配置のルール

### モジュール宣言

`@module`、`@brief`、`@detail`、`@version`、`@author` は `module` キーワードの直前にまとめて記述します。

```systemverilog
// @module モジュール名
// @brief 簡潔な説明
// @version 1.0.0
module my_module(
```

### パラメータ

パラメータにはインラインで `@param` を付与します。

```systemverilog
module my_module #(
    parameter WIDTH = 8,   // @param データ幅
    parameter DEPTH = 256  // @param FIFO深さ
)(
```

### ポート

ポートにはインラインで `@port`、`@clock`、`@reset` を付与します。`@group`/`@endgroup` でグループ化が可能です。

```systemverilog
    // @group Control_Signals
    input  logic       enable,  // @port 動作有効化
    input  logic [1:0] mode,    // @port 動作モード選択
    // @endgroup
```

### レジスタ

`@register` → `@address` → `@field`（複数可）の順序でブロック記述します。

```systemverilog
// @register STATUS_REG
// @address 0x04
// @field [0] BUSY  RO 処理中
// @field [1] ERROR RO エラー
// @field [2] DONE  RO 完了
logic [31:0] status_reg;
```

### 値の意味記述

`@value` を使うと、ポート・信号・レジスタフィールドの特定の値に意味を付与できます。`@enum` + `@member` による型定義が不要な場合に便利です。

```systemverilog
// @port ステータス出力
// @value 0x00 正常
// @value 0x01 ビジー
// @value 0xFF エラー
output logic [7:0] status;

// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW タイマー有効化
// @value 0 タイマー停止
// @value 1 タイマー動作中
logic [31:0] ctrl_reg;
```

### メモリブロック

`@memory` → `@address` → `@size`/`@depth` の順序で記述します。RAM, ROM, FIFO等のまとまったメモリ空間を定義します。`@width`でデータバス幅、`@addr_unit`でアドレッシング粒度、`@domain`でクロックドメインを指定できます。

```systemverilog
// @memory BUFFER_RAM
// @address 0x4000
// @size 16KB
// @depth 4096
// @width 32
// @addr_unit 8bit
// @access RW
// @domain clk_sys
// @detail 内部データの一時保存用SRAMエリア
logic [31:0] ram_data [0:4095];
```

`@offset` を使うと、グループ内のレジスタにベースオフセットを設定できます。

```systemverilog
// @group DMA_Registers
// @offset 0x1000
// @register DMA_CTRL
// @address 0x00
// @field [0] ENABLE RW DMA有効化
logic [31:0] dma_ctrl;
// @endgroup
```

### インターフェース定義

`@group` と `@interface` を組み合わせて、バスインターフェースの役割を明示します。

```systemverilog
// @group AXI_Write_Channel
// @interface AXI4-Lite slave
input  logic        awvalid,  // @port 書き込みアドレス有効
output logic        awready,  // @port 書き込みアドレス受付可能
input  logic [7:0]  awaddr,   // @port 書き込みアドレス
// @endgroup
```

### CDC（クロックドメイン交差）

異なるクロックドメイン間の信号には `@cdc` で同期方式を明記します。

```systemverilog
// @signal ステータス転送（非同期）
// @cdc sync_2ff clk_core -> clk_sys
// @domain clk_sys
logic status_sync;
```

### 割り込み信号

割り込みポートには `@interrupt` でトリガ種別を指定します。

```systemverilog
// @port 異常検知通知
// @interrupt edge_pos
output logic err_irq;
```

### 機能ブロック

`always_ff`/`always_comb` ブロックの直前に `@function` を記述し、必要に応じて `@behavior`、`@timing`、`@latency`、`@reset_domain` を補足します。

```systemverilog
// @function データパス処理
// @behavior 入力データにマスクを適用して出力
// @latency 1 cycles
// @reset_domain rst_n
always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)
        data_out <= '0;
    else
        data_out <= data_in & mask;
end
```
