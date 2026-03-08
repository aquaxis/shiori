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
    output logic [1:0]              bresp,    // @port 書き込み応答ステータス
    // @endgroup

    // @group AXI_Read_Address_Channel
    input  logic                    arvalid,  // @port 読み出しアドレス有効
    output logic                    arready,  // @port 読み出しアドレス受付可能
    input  logic [ADDR_WIDTH-1:0]   araddr,   // @port 読み出しアドレス
    // @endgroup

    // @group AXI_Read_Data_Channel
    output logic                    rvalid,   // @port 読み出しデータ有効
    input  logic                    rready,   // @port 読み出しデータ受付可能
    output logic [DATA_WIDTH-1:0]   rdata,    // @port 読み出しデータ
    output logic [1:0]              rresp     // @port 読み出し応答ステータス
    // @endgroup
);

    // @enum ステートマシンの状態定義
    typedef enum logic [2:0] {
        S_IDLE  = 3'b000, // @member アイドル状態
        S_WADDR = 3'b001, // @member 書き込みアドレス受付
        S_WDATA = 3'b010, // @member 書き込みデータ受付
        S_WRESP = 3'b011, // @member 書き込み応答
        S_RADDR = 3'b100, // @member 読み出しアドレス受付
        S_RDATA = 3'b101  // @member 読み出しデータ応答
    } state_t;

    // @fsm states: S_IDLE, S_WADDR, S_WDATA, S_WRESP, S_RADDR, S_RDATA; init: S_IDLE
    // @signal ステートマシンの現在状態
    state_t current_state;
    // @signal ステートマシンの次状態
    state_t next_state;

    // @register CTRL_REG
    // @address 0x00
    // @field [0]   ENABLE   RW  モジュール有効化
    // @field [1]   IRQ_EN   RW  割り込み有効化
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

    // @function アドレスデコード処理
    // @behavior 書き込みアドレスからレジスタを選択
    // @latency 0 cycles
    always_comb begin
        case (awaddr[3:2])
            2'b00: ; // CTRL_REG
            2'b01: ; // STATUS_REG
            2'b10: ; // DATA_REG
            2'b11: ; // IRQ_REG
            default: ;
        endcase
    end

    // @function レジスタ書き込み処理
    // @behavior clk立ち上がりでデータをレジスタに書き込む
    // @timing setup: 2ns, hold: 1ns
    // @domain clk
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            ctrl_reg   <= '0;
            data_reg   <= '0;
            irq_reg    <= '0;
        end else begin
            // register write logic
        end
    end

    // @function レジスタ読み出し処理
    // @behavior アドレスに応じたレジスタ値をrdata出力に反映
    // @latency 1 cycles
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            rdata <= '0;
        end else begin
            // register read logic
        end
    end

    // @scenario 書き込みシーケンス
    // REQ: awvalid=1 -> ACK: awready=1 -> wvalid=1 -> wready=1 -> bvalid=1 -> bready=1

    // @testbench クロック周期: 10ns
    // @expect ctrl_reg == 0x00 after reset
    // @assert awvalid && awready |-> ##1 wready
    // @coverage state transitions
    // @constraint awaddr inside {[0:0x0F]}

    // @todo エラーハンドリングの追加
    // @see docs/axi_lite_spec.md
    // @ref axi_lite_slave.STATUS_REG

endmodule
