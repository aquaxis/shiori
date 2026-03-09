/**
 * 栞（Shiori）ソースコード生成エンジン テスト
 */

import { describe, it, expect } from "vitest";
import { generateSource } from "../src/engine/src-gen.js";
import { parseSV } from "../src/parser/sv-parser.js";
import { parseIRIS } from "../src/parser/iris-parser.js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module } from "../src/ir/types.js";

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
// 基本機能テスト
// ============================================================

describe("src-gen: 基本機能", () => {
  it("空のIRでは空文字列を返す", () => {
    const ir = createMinimalIR();
    expect(generateSource(ir, "sv")).toBe("");
    expect(generateSource(ir, "iris")).toBe("");
  });

  it("範囲外のmoduleIndexでは空文字列を返す", () => {
    const ir = createMinimalIR([createEmptyModule("test")]);
    expect(generateSource(ir, "sv", 5)).toBe("");
  });

  it("最小モジュールからSVソースを生成できる", () => {
    const mod = createEmptyModule("minimal");
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");
    expect(src).toContain("module minimal");
    expect(src).toContain("endmodule");
  });

  it("最小モジュールからIRISソースを生成できる", () => {
    const mod = createEmptyModule("minimal");
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "iris");
    expect(src).toContain("mod minimal");
    expect(src).toMatch(/\}\s*$/);
  });
});

// ============================================================
// アノテーション挿入テスト (SV)
// ============================================================

describe("src-gen SV: アノテーション挿入", () => {
  it("モジュールアノテーションを出力する", () => {
    const mod = createEmptyModule("annotated");
    mod.annotations = {
      module: "テストモジュール",
      brief: "簡潔な説明",
      detail: null,
      version: "1.0.0",
      author: "Test",
    };
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("// @module テストモジュール");
    expect(src).toContain("// @brief 簡潔な説明");
    expect(src).toContain("// @version 1.0.0");
    expect(src).toContain("// @author Test");
  });

  it("ファイルアノテーションを出力する", () => {
    const mod = createEmptyModule("test");
    const ir = createMinimalIR([mod]);
    ir.file_annotations = { file: "テストファイル", license: "MIT" };
    const src = generateSource(ir, "sv");

    expect(src).toContain("// @file テストファイル");
    expect(src).toContain("// @license MIT");
  });

  it("ポートアノテーション（@port, @clock, @reset）を出力する", () => {
    const mod = createEmptyModule("port_test");
    mod.ports = [
      {
        name: "clk", direction: "input", type: "logic",
        width: null, width_expr: null, group: null,
        annotations: { port: null, clock: "100MHz", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
      {
        name: "rst_n", direction: "input", type: "logic",
        width: null, width_expr: null, group: null,
        annotations: { port: null, clock: null, reset: "active_low, async", domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
      {
        name: "data_in", direction: "input", type: "logic",
        width: "8", width_expr: "[7:0]", group: null,
        annotations: { port: "入力データ", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 3, column: 0 },
      },
    ];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("@clock 100MHz");
    expect(src).toContain("@reset active_low, async");
    expect(src).toContain("@port 入力データ");
  });
});

// ============================================================
// パラメータとポート (SV)
// ============================================================

describe("src-gen SV: パラメータとポート", () => {
  it("パラメータ付きモジュールを生成する", () => {
    const mod = createEmptyModule("param_mod");
    mod.parameters = [{
      name: "WIDTH", kind: "parameter", type: "integer",
      default_value: "8", annotations: { param: "ビット幅" },
      location: { line: 1, column: 0 },
    }];
    mod.ports = [{
      name: "data", direction: "input", type: "logic",
      width: "8", width_expr: "[7:0]", group: null,
      annotations: { port: "データ", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
      location: { line: 2, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("parameter WIDTH = 8");
    expect(src).toContain("@param ビット幅");
    expect(src).toContain("input  logic [7:0] data");
  });
});

// ============================================================
// レジスタ (SV)
// ============================================================

describe("src-gen SV: レジスタ", () => {
  it("レジスタ定義とフィールドを出力する", () => {
    const mod = createEmptyModule("reg_mod");
    mod.registers = [{
      name: "CTRL_REG",
      annotations: { register: "CTRL_REG", address: "0x00" },
      fields: [
        { range: "[0]", name: "ENABLE", access: "RW", description: "有効化", values: [] },
        { range: "[1]", name: "IRQ_EN", access: "RW", description: "割り込み有効化", values: [] },
      ],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("// @register CTRL_REG");
    expect(src).toContain("// @address 0x00");
    expect(src).toContain("// @field [0] ENABLE RW 有効化");
    expect(src).toContain("ctrl_reg");
  });
});

// ============================================================
// FSM (SV)
// ============================================================

describe("src-gen SV: FSM", () => {
  it("FSMの状態定義とalways_ffを生成する", () => {
    const mod = createEmptyModule("fsm_mod");
    mod.fsms = [{
      name: "main",
      states: ["IDLE", "ACTIVE", "DONE"],
      initial_state: "IDLE",
      annotations: { fsm: "メインFSM" },
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("@fsm states: IDLE, ACTIVE, DONE; init: IDLE");
    expect(src).toContain("typedef enum");
    expect(src).toContain("IDLE");
    expect(src).toContain("ACTIVE");
    expect(src).toContain("DONE");
    expect(src).toContain("always_ff");
    expect(src).toContain("always_comb");
    expect(src).toContain("case (main_state)");
  });
});

// ============================================================
// 検証情報 (SV)
// ============================================================

describe("src-gen SV: 検証情報", () => {
  it("@expect, @assert, @coverageを出力する", () => {
    const mod = createEmptyModule("verify_mod");
    mod.verification.expects = ["ctrl_reg == 0x00 after reset"];
    mod.verification.asserts = ["valid |-> ##1 ready"];
    mod.verification.coverages = ["state transitions"];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("// @expect ctrl_reg == 0x00 after reset");
    expect(src).toContain("// @assert valid |-> ##1 ready");
    expect(src).toContain("// @coverage state transitions");
  });

  it("@todoを出力する", () => {
    const mod = createEmptyModule("todo_mod");
    mod.todos = ["エラーハンドリングを追加"];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "sv");

    expect(src).toContain("// @todo エラーハンドリングを追加");
  });
});

// ============================================================
// IRIS出力テスト
// ============================================================

describe("src-gen IRIS: 基本出力", () => {
  it("モジュールアノテーションを///で出力する", () => {
    const mod = createEmptyModule("iris_mod");
    mod.annotations = {
      module: "IRISモジュール",
      brief: "説明",
      detail: null,
      version: "1.0.0",
      author: null,
    };
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "iris");

    expect(src).toContain("/// @module IRISモジュール");
    expect(src).toContain("/// @brief 説明");
    expect(src).toContain("/// @version 1.0.0");
  });

  it("ファイルアノテーションを//!で出力する", () => {
    const mod = createEmptyModule("iris_mod");
    const ir = createMinimalIR([mod]);
    ir.file_annotations = { file: "IRISファイル", license: "MIT" };
    const src = generateSource(ir, "iris");

    expect(src).toContain("//! @file IRISファイル");
    expect(src).toContain("//! @license MIT");
  });

  it("ポートをIRIS構文で出力する", () => {
    const mod = createEmptyModule("iris_port");
    mod.ports = [
      {
        name: "clk", direction: "input", type: "logic",
        width: null, width_expr: null, group: null,
        annotations: { port: null, clock: "100MHz", reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
      {
        name: "data", direction: "input", type: "logic",
        width: "8", width_expr: "[7:0]", group: null,
        annotations: { port: "データ", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
      {
        name: "result", direction: "output", type: "logic",
        width: null, width_expr: null, group: null,
        annotations: { port: "結果", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 3, column: 0 },
      },
    ];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "iris");

    expect(src).toContain("in  clk: clock");
    expect(src).toContain("in  data: bit<8>");
    expect(src).toContain("out result: bit");
    expect(src).toContain("/// @clock 100MHz");
    expect(src).toContain("/// @port データ");
  });

  it("レジスタ定義を///で出力する", () => {
    const mod = createEmptyModule("iris_reg");
    mod.registers = [{
      name: "CTRL_REG",
      annotations: { register: "CTRL_REG", address: "0x00" },
      fields: [{ range: "[0]", name: "ENABLE", access: "RW", description: "有効化", values: [] }],
      bound_signal: null,
      location: { line: 1, column: 0 },
    }];
    const ir = createMinimalIR([mod]);
    const src = generateSource(ir, "iris");

    expect(src).toContain("/// @register CTRL_REG");
    expect(src).toContain("/// @address 0x00");
  });
});

// ============================================================
// 統合テスト: IRIS → SV生成
// ============================================================

describe("src-gen 統合テスト", () => {
  it("IRISサンプルからSVコード雛形を生成できる", () => {
    const irisPath = resolve(__dirname, "samples/axi_lite_slave.iris");
    const source = readFileSync(irisPath, "utf-8");
    const ir = parseIRIS(source, "tests/samples/axi_lite_slave.iris");
    const sv = generateSource(ir, "sv");

    expect(sv).toContain("module axi_lite_slave");
    expect(sv).toContain("endmodule");
    expect(sv).toContain("@module");
    expect(sv).toContain("CTRL_REG");
  });

  it("IRISサンプルからIRISコード雛形を生成できる", () => {
    const irisPath = resolve(__dirname, "samples/axi_lite_slave.iris");
    const source = readFileSync(irisPath, "utf-8");
    const ir = parseIRIS(source, "tests/samples/axi_lite_slave.iris");
    const iris = generateSource(ir, "iris");

    expect(iris).toContain("mod axi_lite_slave");
    expect(iris).toContain("/// @module");
    expect(iris).toContain("CTRL_REG");
  });

  it("SVサンプルからSVコード雛形を生成できる", async () => {
    const svPath = resolve(__dirname, "samples/axi_lite_slave.sv");
    const source = readFileSync(svPath, "utf-8");
    const ir = await parseSV(source, "tests/samples/axi_lite_slave.sv");
    const sv = generateSource(ir, "sv");

    expect(sv).toContain("module axi_lite_slave");
    expect(sv).toContain("endmodule");
    expect(sv).toContain("CTRL_REG");
  });
});
