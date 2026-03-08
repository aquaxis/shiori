// @file New Modifiers テストファイル
// @license MIT

// @module New Modifiers Test
// @brief 新規修飾子のテストモジュール
// @version 1.0.0
// @author Test
module new_modifiers_test #(
    parameter ADDR_WIDTH = 8  // @param アドレス幅
)(
    input  logic       clk,       // @clock 100MHz
    input  logic       rst_n,     // @reset active_low, async

    // @group SENSOR_IF
    // @interface sensor-bus master
    // @offset 0x1000
    // @protocol SPI
    input  logic       spi_miso,  // @port MISO入力
    output logic       spi_mosi,  // @port MOSI出力
    // @endgroup

    /// @port 割り込み出力
    /// @interrupt edge_triggered タイマー割り込み
    output logic       irq_out,

    /// @port CDC入力データ
    /// @domain clk_fast
    /// @cdc async_fifo
    input  logic [7:0] cdc_data_in
);

    /// @signal CDC同期信号
    /// @domain clk
    /// @cdc double_ff
    logic [7:0] cdc_sync;

    // @memory Instruction Memory
    // @address 0x0000
    // @size 4096
    // @depth 1024
    // @access RO
    // @endian little
    logic [31:0] imem [0:1023];

    // @memory Data Memory
    // @address 0x1000
    // @size 8192
    // @depth 2048
    // @access RW
    // @endian big
    logic [31:0] dmem [0:2047];

    // @function タイマー処理
    // @behavior 1msごとにカウントアップ
    // @reset_domain rst_n
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) begin
            // reset
        end
    end

    // @register TIMER_CTRL
    // @address 0x00
    // @field [0] ENABLE RW タイマー有効化
    logic [31:0] timer_ctrl;

endmodule
