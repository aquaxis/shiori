/**
 * 栞（Shiori）テストベンチ生成エンジン テスト
 */

import { describe, it, expect } from "vitest";
import { generateTestbench, parseFrequencyToHalfPeriod, parseResetString } from "../src/engine/tb-gen.js";
import { parseSV } from "../src/parser/sv-parser.js";
import { parseIRIS } from "../src/parser/iris-parser.js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module, Verification } from "../src/ir/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============================================================
// ヘルパー
// ============================================================

function createMinimalIR(modules: Module[] = []): ShioriIR {
  return {
    $schema: "shiori-ir-v1",
    source: { file: "test.sv", language: "systemverilog", shiori_version: "0.1.0" },
    file_annotations: { file: null, license: null },
    modules,
  };
}

function createEmptyModule(name: string): Module {
  return {
    name,
    annotations: { module: null, brief: null, detail: null, version: null, author: null },
    parameters: [],
    ports: [],
    signals: [],
    registers: [],
    memories: [],
    functions: [],
    enums: [],
    structs: [],
    fsms: [],
    scenarios: [],
    verification: { testbench: null, expects: [], asserts: [], coverages: [], constraints: [] },
    instantiations: [],
    groups: [],
    references: [],
    todos: [],
  };
}

// ============================================================
// ユーティリティ関数テスト
// ============================================================

describe("tb-gen: parseFrequencyToHalfPeriod", () => {
  it("100MHzの半周期は5ns", () => {
    expect(parseFrequencyToHalfPeriod("100MHz")).toBe(5);
  });

  it("50MHzの半周期は10ns", () => {
    expect(parseFrequencyToHalfPeriod("50MHz")).toBe(10);
  });

  it("1GHzの半周期は0.5ns", () => {
    expect(parseFrequencyToHalfPeriod("1GHz")).toBe(0.5);
  });

  it("10kHzの半周期は50000ns", () => {
    expect(parseFrequencyToHalfPeriod("10kHz")).toBe(50000);
  });

  it("数値のみ（単位なし）はMHz扱い", () => {
    expect(parseFrequencyToHalfPeriod("200")).toBe(2.5);
  });

  it("不正な文字列はデフォルト5ns", () => {
    expect(parseFrequencyToHalfPeriod("fast")).toBe(5);
  });

  it("周波数の前にテキストがある場合も対応", () => {
    expect(parseFrequencyToHalfPeriod("100MHz システムクロック")).toBe(5);
  });
});

describe("tb-gen: parseResetString", () => {
  it("active_low, async", () => {
    const result = parseResetString("active_low, async");
    expect(result.activeLevel).toBe("low");
    expect(result.isAsync).toBe(true);
  });

  it("active_high, sync", () => {
    const result = parseResetString("active_high, sync");
    expect(result.activeLevel).toBe("high");
    expect(result.isAsync).toBe(false);
  });

  it("active_low (asyncなし → sync)", () => {
    const result = parseResetString("active_low");
    expect(result.activeLevel).toBe("low");
    expect(result.isAsync).toBe(false);
  });
});

// ============================================================
// 基本機能テスト
// ============================================================

describe("tb-gen: 基本機能", () => {
  it("空のIRでは空文字列を返す", () => {
    const ir = createMinimalIR();
    const tb = generateTestbench(ir);
    expect(tb).toBe("");
  });

  it("範囲外のmoduleIndexでは空文字列を返す", () => {
    const ir = createMinimalIR([createEmptyModule("test")]);
    const tb = generateTestbench(ir, 5);
    expect(tb).toBe("");
  });

  it("最小モジュールからテストベンチを生成できる", () => {
    const mod = createEmptyModule("minimal");
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("module minimal_tb");
    expect(tb).toContain("endmodule");
    expect(tb).toContain("`timescale");
    expect(tb).toContain("$finish");
  });
});

// ============================================================
// クロック生成テスト
// ============================================================

describe("tb-gen: クロック生成", () => {
  it("@clockポートからクロック生成コードを出力する", () => {
    const mod = createEmptyModule("clk_test");
    mod.ports = [{
      name: "clk",
      direction: "input",
      type: "logic",
      width: null,
      width_expr: null,
      group: null,
      annotations: { port: null, clock: "100MHz システムクロック", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("initial clk = 0");
    expect(tb).toContain("always #5 clk = ~clk");
    expect(tb).toContain("100MHz");
  });

  it("複数クロックに対応する", () => {
    const mod = createEmptyModule("multi_clk");
    mod.ports = [
      {
        name: "clk_fast",
        direction: "input",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: "200MHz", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
      {
        name: "clk_slow",
        direction: "input",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: "50MHz", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
    ];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("always #2.5 clk_fast = ~clk_fast");
    expect(tb).toContain("always #10 clk_slow = ~clk_slow");
  });
});

// ============================================================
// リセットシーケンステスト
// ============================================================

describe("tb-gen: リセットシーケンス", () => {
  it("active_low asyncリセットのシーケンスを生成する", () => {
    const mod = createEmptyModule("rst_test");
    mod.ports = [{
      name: "rst_n",
      direction: "input",
      type: "logic",
      width: null,
      width_expr: null,
      group: null,
      annotations: { port: null, clock: null, reset: "active_low, async", domain: null, cdc: null, interrupt: null, values: [] },
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("rst_n = 0");  // assert (active low)
    expect(tb).toContain("rst_n = 1");  // deassert
  });

  it("active_high syncリセットのシーケンスを生成する", () => {
    const mod = createEmptyModule("rst_test");
    mod.ports = [
      {
        name: "clk",
        direction: "input",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: "100MHz", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
      {
        name: "rst",
        direction: "input",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: null, reset: "active_high, sync", domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
    ];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("rst = 1");  // assert (active high)
    expect(tb).toContain("rst = 0");  // deassert
  });
});

// ============================================================
// レジスタテストシーケンス
// ============================================================

describe("tb-gen: レジスタテスト", () => {
  it("レジスタアクセスタスクを生成する", () => {
    const mod = createEmptyModule("reg_test");
    mod.registers = [{
      name: "CTRL_REG",
      annotations: { register: "CTRL_REG", address: "0x00" },
      fields: [
        { range: "[0]", name: "ENABLE", access: "RW", description: "有効化", values: [] },
      ],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("task automatic write_reg");
    expect(tb).toContain("task automatic read_reg");
    expect(tb).toContain("CTRL_REG");
    expect(tb).toContain("0x00");
  });

  it("レジスタがない場合はアクセスタスクを生成しない", () => {
    const mod = createEmptyModule("no_reg");
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).not.toContain("task automatic write_reg");
    expect(tb).not.toContain("task automatic read_reg");
  });

  it("RWフィールドにはwrite & read-back verifyコメントを出力する", () => {
    const mod = createEmptyModule("rw_test");
    mod.registers = [{
      name: "DATA_REG",
      annotations: { register: "DATA_REG", address: "0x08" },
      fields: [
        { range: "[31:0]", name: "DATA", access: "RW", description: "データ", values: [] },
      ],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("RW - write & read-back verify");
  });

  it("32ビット幅フィールドのテスト値が正しく生成される（BigInt対応）", () => {
    const mod = createEmptyModule("wide_test");
    mod.registers = [{
      name: "WIDE_REG",
      annotations: { register: "WIDE_REG", address: "0x10" },
      fields: [
        { range: "[31:0]", name: "FULL", access: "RW", description: "32ビット全幅", values: [] },
      ],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    // BigIntにより正しいマスク値 FFFFFFFF が生成される
    expect(tb).toContain("32'hFFFFFFFF");
    // {{dataWidth}} がリテラルとして残っていないこと
    expect(tb).not.toContain("{{dataWidth}}");
  });

  it("ROフィールドにはread onlyコメントを出力する", () => {
    const mod = createEmptyModule("ro_test");
    mod.registers = [{
      name: "STATUS_REG",
      annotations: { register: "STATUS_REG", address: "0x04" },
      fields: [
        { range: "[0]", name: "BUSY", access: "RO", description: "処理中", values: [] },
      ],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("RO - read only");
  });
});

// ============================================================
// DUTインスタンシエーション
// ============================================================

describe("tb-gen: DUTインスタンシエーション", () => {
  it("パラメータ付きモジュールのインスタンシエーション", () => {
    const mod = createEmptyModule("param_dut");
    mod.parameters = [
      {
        name: "WIDTH",
        kind: "parameter",
        type: "integer",
        default_value: "8",
        annotations: { param: "ビット幅" },
        location: { line: 1, column: 0 },
      },
    ];
    mod.ports = [
      {
        name: "data",
        direction: "input",
        type: "logic",
        width: "8",
        width_expr: "[7:0]",
        group: null,
        annotations: { port: "入力データ", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
    ];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("localparam WIDTH = 8");
    expect(tb).toContain("param_dut #(");
    expect(tb).toContain(".WIDTH(WIDTH)");
    expect(tb).toContain(") u_dut (");
    expect(tb).toContain(".data(data)");
  });
});

// ============================================================
// 検証情報
// ============================================================

describe("tb-gen: 検証情報", () => {
  it("@expectを出力する", () => {
    const mod = createEmptyModule("expect_test");
    mod.verification.expects = ["ctrl_reg == 0x00 after reset"];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("ctrl_reg == 0x00 after reset");
  });

  it("@assertをコメントとして出力する", () => {
    const mod = createEmptyModule("assert_test");
    mod.verification.asserts = ["valid |-> ##1 ready"];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("valid |-> ##1 ready");
    expect(tb).toContain("property p_assert_0");
  });

  it("@coverageをコメントとして出力する", () => {
    const mod = createEmptyModule("cov_test");
    mod.verification.coverages = ["state transitions"];
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("covergroup");
    expect(tb).toContain("state transitions");
  });
});

// ============================================================
// ウォッチドッグ
// ============================================================

describe("tb-gen: ウォッチドッグ", () => {
  it("ウォッチドッグタイマーを含む", () => {
    const mod = createEmptyModule("wd_test");
    const ir = createMinimalIR([mod]);
    const tb = generateTestbench(ir);

    expect(tb).toContain("ウォッチドッグタイムアウト");
    expect(tb).toContain("$finish");
  });
});

// ============================================================
// 統合テスト: SystemVerilog
// ============================================================

describe("tb-gen 統合テスト: SystemVerilog", () => {
  it("AXI-Lite SlaveサンプルからテストベンチSVを生成できる", async () => {
    const svPath = resolve(__dirname, "samples/axi_lite_slave.sv");
    const source = readFileSync(svPath, "utf-8");
    const ir = await parseSV(source, "tests/samples/axi_lite_slave.sv");
    const tb = generateTestbench(ir);

    // 基本構造
    expect(tb).toContain("module axi_lite_slave_tb");
    expect(tb).toContain("endmodule");
    expect(tb).toContain("`timescale");

    // DUTインスタンシエーション
    expect(tb).toContain("u_dut");
    expect(tb).toContain(".clk(clk)");

    // クロック生成（注: SVパーサは現在@clock/@resetインラインアノテーション未対応のため
    // クロック生成・リセットシーケンスは生成されない。ユニットテストで個別検証済み）

    // ポート名は信号宣言に含まれる
    expect(tb).toContain("clk");
    expect(tb).toContain("rst_n");

    // レジスタテスト
    expect(tb).toContain("CTRL_REG");
    expect(tb).toContain("STATUS_REG");
    expect(tb).toContain("write_reg");
    expect(tb).toContain("read_reg");

    // ウォッチドッグ
    expect(tb).toContain("ウォッチドッグ");
  });
});

// ============================================================
// 統合テスト: IRIS
// ============================================================

describe("tb-gen 統合テスト: IRIS", () => {
  it("AXI-Lite SlaveサンプルからIRIS版テストベンチを生成できる", () => {
    const irisPath = resolve(__dirname, "samples/axi_lite_slave.iris");
    const source = readFileSync(irisPath, "utf-8");
    const ir = parseIRIS(source, "tests/samples/axi_lite_slave.iris");
    const tb = generateTestbench(ir);

    expect(tb).toContain("_tb");
    expect(tb).toContain("endmodule");
    expect(tb).toContain("CTRL_REG");
  });
});
