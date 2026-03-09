/**
 * 栞（Shiori）妥当性確認エンジン テスト
 */

import { describe, it, expect } from "vitest";
import { validate, validateAnnotations, formatReport } from "../src/engine/validator.js";
import { parseSV } from "../src/parser/sv-parser.js";
import { parseIRIS } from "../src/parser/iris-parser.js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module, Signal, Port, Register, MemoryBlock, Verification } from "../src/ir/types.js";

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

function createSignal(name: string, width: string | null, annWidth: string | null, annRange: string | null = null): Signal {
  return {
    name,
    type: "logic",
    width,
    width_expr: width ? `[${parseInt(width) - 1}:0]` : null,
    annotations: { signal: name, width: annWidth, range: annRange, default: null, domain: null, cdc: null, values: [] },
    location: { line: 1, column: 0 },
  };
}

function createPort(name: string, direction: "input" | "output" | "inout", ann: Partial<Port["annotations"]> = {}): Port {
  return {
    name,
    direction,
    type: "logic",
    width: null,
    width_expr: null,
    group: null,
    annotations: { port: ann.port ?? null, clock: ann.clock ?? null, reset: ann.reset ?? null, domain: ann.domain ?? null, cdc: ann.cdc ?? null, interrupt: ann.interrupt ?? null, values: [] },
    location: { line: 1, column: 0 },
  };
}

function createRegister(name: string, address: string | null, fields: Register["fields"] = []): Register {
  return {
    name,
    annotations: { register: name, address },
    fields,
    bound_signal: null,
    location: { line: 1, column: 0 },
  };
}

function createMemory(name: string, address: string | null): MemoryBlock {
  return {
    name,
    annotations: { memory: name, address, size: null, depth: null, width: null, addr_unit: null, access: null, endian: null, domain: null },
    bound_signal: null,
    location: { line: 1, column: 0 },
  };
}

// ============================================================
// チェック1: ビット幅整合性
// ============================================================

describe("validator: width-mismatch", () => {
  it("@widthとパーサ幅が一致する場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("data", "8", "8")];
    const result = validate(createMinimalIR([mod]));
    const widthErrors = result.errors.filter((e) => e.rule === "width-mismatch");
    expect(widthErrors).toHaveLength(0);
  });

  it("@widthとパーサ幅が不一致の場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("data", "8", "16")];
    const result = validate(createMinimalIR([mod]));
    const widthErrors = result.errors.filter((e) => e.rule === "width-mismatch");
    expect(widthErrors).toHaveLength(1);
    expect(widthErrors[0].element).toBe("data");
    expect(widthErrors[0].message).toContain("16");
    expect(widthErrors[0].message).toContain("8");
  });

  it("@widthがない場合はスキップ", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("data", "8", null)];
    const result = validate(createMinimalIR([mod]));
    const widthErrors = result.errors.filter((e) => e.rule === "width-mismatch");
    expect(widthErrors).toHaveLength(0);
  });

  it("パーサ幅がnull（パラメータ式等）の場合はスキップ", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("data", null, "8")];
    const result = validate(createMinimalIR([mod]));
    const widthErrors = result.errors.filter((e) => e.rule === "width-mismatch");
    expect(widthErrors).toHaveLength(0);
  });
});

// ============================================================
// チェック2: 値範囲整合性
// ============================================================

describe("validator: range-exceeds-width", () => {
  it("@rangeがビット幅内の場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("cnt", "8", null, "0..255")];
    const result = validate(createMinimalIR([mod]));
    const rangeErrors = result.errors.filter((e) => e.rule === "range-exceeds-width");
    expect(rangeErrors).toHaveLength(0);
  });

  it("@range上限がビット幅を超える場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("cnt", "8", null, "0..256")];
    const result = validate(createMinimalIR([mod]));
    const rangeErrors = result.errors.filter((e) => e.rule === "range-exceeds-width");
    expect(rangeErrors).toHaveLength(1);
    expect(rangeErrors[0].message).toContain("256");
    expect(rangeErrors[0].message).toContain("255");
  });

  it("@range下限が負の場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("cnt", "8", null, "-1..100")];
    const result = validate(createMinimalIR([mod]));
    const rangeErrors = result.errors.filter((e) => e.rule === "range-exceeds-width");
    expect(rangeErrors).toHaveLength(1);
    expect(rangeErrors[0].message).toContain("-1");
  });

  it("ビット幅がnullの場合はスキップ", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("cnt", null, null, "0..255")];
    const result = validate(createMinimalIR([mod]));
    const rangeErrors = result.errors.filter((e) => e.rule === "range-exceeds-width");
    expect(rangeErrors).toHaveLength(0);
  });

  it("@rangeの形式が不正な場合はmalformed-rangeエラー", () => {
    const mod = createEmptyModule("test");
    mod.signals = [createSignal("cnt", "8", null, "0.255")];
    const result = validate(createMinimalIR([mod]));
    const malformed = result.errors.filter((e) => e.rule === "malformed-range");
    expect(malformed).toHaveLength(1);
    expect(malformed[0].message).toContain("0.255");
  });
});

// ============================================================
// チェック3: ポート方向整合性
// ============================================================

describe("validator: port-direction", () => {
  it("@clockポートがinputの場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.ports = [createPort("clk", "input", { clock: "100MHz" })];
    const result = validate(createMinimalIR([mod]));
    const dirErrors = result.errors.filter((e) => e.rule === "port-direction");
    expect(dirErrors).toHaveLength(0);
  });

  it("@clockポートがoutputの場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.ports = [createPort("clk_out", "output", { clock: "50MHz" })];
    const result = validate(createMinimalIR([mod]));
    const dirErrors = result.errors.filter((e) => e.rule === "port-direction");
    expect(dirErrors).toHaveLength(1);
    expect(dirErrors[0].element).toBe("clk_out");
  });

  it("@resetポートがinputの場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.ports = [createPort("rst_n", "input", { reset: "active_low, async" })];
    const result = validate(createMinimalIR([mod]));
    const dirErrors = result.errors.filter((e) => e.rule === "port-direction");
    expect(dirErrors).toHaveLength(0);
  });

  it("@resetポートがoutputの場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.ports = [createPort("rst_out", "output", { reset: "active_high, sync" })];
    const result = validate(createMinimalIR([mod]));
    const dirErrors = result.errors.filter((e) => e.rule === "port-direction");
    expect(dirErrors).toHaveLength(1);
    expect(dirErrors[0].element).toBe("rst_out");
  });
});

// ============================================================
// チェック4: レジスタアドレス重複
// ============================================================

describe("validator: address-overlap", () => {
  it("アドレスが重複しない場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", "0x00"),
      createRegister("REG_B", "0x04"),
      createRegister("REG_C", "0x08"),
    ];
    const result = validate(createMinimalIR([mod]));
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(0);
  });

  it("アドレスが重複する場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", "0x00"),
      createRegister("REG_B", "0x00"),
    ];
    const result = validate(createMinimalIR([mod]));
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(1);
    expect(addrErrors[0].message).toContain("REG_B");
    expect(addrErrors[0].message).toContain("REG_A");
  });

  it("10進数アドレスも重複を検出できる", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", "0"),
      createRegister("REG_B", "0x00"),
    ];
    const result = validate(createMinimalIR([mod]));
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(1);
  });

  it("アドレスがnullのレジスタはスキップ", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", null),
      createRegister("REG_B", "0x00"),
    ];
    const result = validate(createMinimalIR([mod]));
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(0);
  });
});

// ============================================================
// チェック5: レジスタフィールド重複
// ============================================================

describe("validator: field-overlap", () => {
  it("フィールドが重複しない場合はエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("CTRL", "0x00", [
        { range: "[0]", name: "EN", access: "RW", description: "有効化", values: [] },
        { range: "[1]", name: "IRQ", access: "RW", description: "割り込み", values: [] },
        { range: "[31:2]", name: "RESERVED", access: "RO", description: "予約", values: [] },
      ]),
    ];
    const result = validate(createMinimalIR([mod]));
    const fieldErrors = result.errors.filter((e) => e.rule === "field-overlap");
    expect(fieldErrors).toHaveLength(0);
  });

  it("フィールドが重複する場合はエラー", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("CTRL", "0x00", [
        { range: "[3:0]", name: "FIELD_A", access: "RW", description: "A", values: [] },
        { range: "[2:1]", name: "FIELD_B", access: "RW", description: "B", values: [] },
      ]),
    ];
    const result = validate(createMinimalIR([mod]));
    const fieldErrors = result.errors.filter((e) => e.rule === "field-overlap");
    expect(fieldErrors).toHaveLength(1);
    expect(fieldErrors[0].message).toContain("FIELD_A");
    expect(fieldErrors[0].message).toContain("FIELD_B");
  });

  it("単一ビットフィールド同士の重複を検出", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("CTRL", "0x00", [
        { range: "[0]", name: "EN", access: "RW", description: "有効化", values: [] },
        { range: "[0]", name: "START", access: "RW", description: "開始", values: [] },
      ]),
    ];
    const result = validate(createMinimalIR([mod]));
    const fieldErrors = result.errors.filter((e) => e.rule === "field-overlap");
    expect(fieldErrors).toHaveLength(1);
  });

  it("フィールド範囲の形式が不正な場合はmalformed-fieldエラー", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("CTRL", "0x00", [
        { range: "invalid", name: "BAD", access: "RW", description: "不正", values: [] },
      ]),
    ];
    const result = validate(createMinimalIR([mod]));
    const malformed = result.errors.filter((e) => e.rule === "malformed-field");
    expect(malformed).toHaveLength(1);
    expect(malformed[0].message).toContain("invalid");
  });
});

// ============================================================
// チェック6: アドレスアライメント
// ============================================================

describe("validator: address-alignment", () => {
  it("4バイト境界アドレスの場合は警告なし", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", "0x00"),
      createRegister("REG_B", "0x04"),
      createRegister("REG_C", "0x08"),
    ];
    const result = validate(createMinimalIR([mod]));
    const alignWarnings = result.warnings.filter((w) => w.rule === "address-alignment");
    expect(alignWarnings).toHaveLength(0);
  });

  it("非4バイト境界アドレスの場合は警告", () => {
    const mod = createEmptyModule("test");
    mod.registers = [
      createRegister("REG_A", "0x01"),
      createRegister("REG_B", "0x03"),
    ];
    const result = validate(createMinimalIR([mod]));
    const alignWarnings = result.warnings.filter((w) => w.rule === "address-alignment");
    expect(alignWarnings).toHaveLength(2);
  });
});

// ============================================================
// チェック7: 未記述信号検出
// ============================================================

describe("validator: missing-annotation", () => {
  it("全ポートにアノテーションがある場合は警告なし", () => {
    const mod = createEmptyModule("test");
    mod.ports = [
      createPort("clk", "input", { clock: "100MHz" }),
      createPort("data", "input", { port: "入力データ" }),
    ];
    const result = validate(createMinimalIR([mod]));
    const missingWarnings = result.warnings.filter((w) => w.rule === "missing-annotation");
    expect(missingWarnings).toHaveLength(0);
  });

  it("アノテーションのないポートを検出する", () => {
    const mod = createEmptyModule("test");
    mod.ports = [
      createPort("clk", "input", { clock: "100MHz" }),
      createPort("data", "input"), // アノテーションなし
    ];
    const result = validate(createMinimalIR([mod]));
    const missingWarnings = result.warnings.filter((w) => w.rule === "missing-annotation");
    expect(missingWarnings).toHaveLength(1);
    expect(missingWarnings[0].element).toBe("data");
  });

  it("アノテーションのない信号を検出する", () => {
    const mod = createEmptyModule("test");
    mod.signals = [{
      name: "temp",
      type: "logic",
      width: "8",
      width_expr: "[7:0]",
      annotations: { signal: null, width: null, range: null, default: null, domain: null, cdc: null, values: [] },
      location: { line: 10, column: 0 },
    }];
    const result = validate(createMinimalIR([mod]));
    const missingWarnings = result.warnings.filter((w) => w.rule === "missing-annotation");
    expect(missingWarnings).toHaveLength(1);
    expect(missingWarnings[0].element).toBe("temp");
  });
});

// ============================================================
// チェック8: 未知の修飾子
// ============================================================

describe("validator: unknown-annotation", () => {
  it("既知の修飾子の場合は警告なし", () => {
    const result = validateAnnotations([
      { modifier: "module", line: 1 },
      { modifier: "port", line: 2 },
      { modifier: "signal", line: 3 },
    ]);
    expect(result).toHaveLength(0);
  });

  it("未知の修飾子を検出する", () => {
    const result = validateAnnotations([
      { modifier: "module", line: 1 },
      { modifier: "unknownmod", line: 2 },
      { modifier: "typo_port", line: 3 },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0].rule).toBe("unknown-annotation");
    expect(result[0].message).toContain("unknownmod");
    expect(result[1].message).toContain("typo_port");
  });
});

// ============================================================
// レポート出力
// ============================================================

describe("validator: formatReport", () => {
  it("問題なしの場合のレポート", () => {
    const result = { errors: [], warnings: [], info: [] };
    const report = formatReport(result);
    expect(report).toContain("問題は検出されませんでした");
  });

  it("エラーと警告を含むレポート", () => {
    const result = {
      errors: [{
        rule: "width-mismatch",
        severity: "error" as const,
        message: "ビット幅不一致",
        module: "test_mod",
        element: "sig_a",
        location: { line: 10, column: 4 },
      }],
      warnings: [{
        rule: "missing-annotation",
        severity: "warning" as const,
        message: "アノテーションなし",
        module: "test_mod",
        element: "sig_b",
      }],
      info: [],
    };
    const report = formatReport(result);
    expect(report).toContain("1 エラー");
    expect(report).toContain("1 警告");
    expect(report).toContain("=== エラー ===");
    expect(report).toContain("=== 警告 ===");
    expect(report).toContain("width-mismatch");
    expect(report).toContain("[test_mod]");
    expect(report).toContain(":10:4");
  });
});

// ============================================================
// チェック8: CDC整合性
// ============================================================

describe("validator: cdc-missing-domain", () => {
  it("@cdcあり@domainありの場合は警告なし", () => {
    const mod = createEmptyModule("test");
    mod.ports.push(createPort("data_in", "input", { port: "データ", cdc: "double_ff", domain: "clk_a" }));
    const result = validate(createMinimalIR([mod]));
    const cdcWarnings = result.warnings.filter((w) => w.rule === "cdc-missing-domain");
    expect(cdcWarnings).toHaveLength(0);
  });

  it("ポートに@cdcあり@domainなしの場合は警告", () => {
    const mod = createEmptyModule("test");
    mod.ports.push(createPort("data_in", "input", { port: "データ", cdc: "double_ff" }));
    const result = validate(createMinimalIR([mod]));
    const cdcWarnings = result.warnings.filter((w) => w.rule === "cdc-missing-domain");
    expect(cdcWarnings).toHaveLength(1);
    expect(cdcWarnings[0].message).toContain("data_in");
  });

  it("信号に@cdcあり@domainなしの場合は警告", () => {
    const mod = createEmptyModule("test");
    const sig: Signal = {
      name: "sync_reg",
      type: "logic",
      width: "8",
      width_expr: "[7:0]",
      annotations: { signal: "同期レジスタ", width: null, range: null, default: null, domain: null, cdc: "double_ff", values: [] },
      location: { line: 10, column: 0 },
    };
    mod.signals.push(sig);
    const result = validate(createMinimalIR([mod]));
    const cdcWarnings = result.warnings.filter((w) => w.rule === "cdc-missing-domain");
    expect(cdcWarnings).toHaveLength(1);
    expect(cdcWarnings[0].message).toContain("sync_reg");
  });
});

// ============================================================
// チェック9: メモリアドレス重複
// ============================================================

describe("validator: memory-address-overlap", () => {
  it("異なるアドレスのメモリはエラーなし", () => {
    const mod = createEmptyModule("test");
    mod.memories.push(createMemory("IMEM", "0x0000"));
    mod.memories.push(createMemory("DMEM", "0x1000"));
    const result = validate(createMinimalIR([mod]));
    const errors = result.errors.filter((e) => e.rule === "memory-address-overlap");
    expect(errors).toHaveLength(0);
  });

  it("同じアドレスのメモリはエラー", () => {
    const mod = createEmptyModule("test");
    mod.memories.push(createMemory("IMEM", "0x0000"));
    mod.memories.push(createMemory("DMEM", "0x0000"));
    const result = validate(createMinimalIR([mod]));
    const errors = result.errors.filter((e) => e.rule === "memory-address-overlap");
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain("DMEM");
    expect(errors[0].message).toContain("IMEM");
  });
});

// ============================================================
// エッジケース
// ============================================================

describe("validator: エッジケース", () => {
  it("空のIRではエラー・警告なし", () => {
    const result = validate(createMinimalIR());
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.info).toHaveLength(0);
  });

  it("空のモジュールではエラーなし（ポート/信号がなければ警告もなし）", () => {
    const result = validate(createMinimalIR([createEmptyModule("empty")]));
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});

// ============================================================
// 統合テスト: SVサンプル
// ============================================================

describe("validator 統合テスト: SystemVerilog", () => {
  it("AXI-Lite Slaveサンプルのバリデーション", async () => {
    const svPath = resolve(__dirname, "samples/axi_lite_slave.sv");
    const source = readFileSync(svPath, "utf-8");
    const ir = await parseSV(source, "tests/samples/axi_lite_slave.sv");
    const result = validate(ir);

    // サンプルはアドレス重複・フィールド重複なし（設計上正しい）
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(0);

    const fieldErrors = result.errors.filter((e) => e.rule === "field-overlap");
    expect(fieldErrors).toHaveLength(0);

    // ポート方向チェック: clock/resetはinputのはず
    const dirErrors = result.errors.filter((e) => e.rule === "port-direction");
    expect(dirErrors).toHaveLength(0);

    // アドレスは0x00, 0x04, 0x08, 0x0C → 全て4バイト境界
    const alignWarnings = result.warnings.filter((w) => w.rule === "address-alignment");
    expect(alignWarnings).toHaveLength(0);
  });
});

// ============================================================
// 統合テスト: IRISサンプル
// ============================================================

describe("validator 統合テスト: IRIS", () => {
  it("AXI-Lite SlaveサンプルのIRISバリデーション", () => {
    const irisPath = resolve(__dirname, "samples/axi_lite_slave.iris");
    const source = readFileSync(irisPath, "utf-8");
    const ir = parseIRIS(source, "tests/samples/axi_lite_slave.iris");
    const result = validate(ir);

    // アドレス重複なし
    const addrErrors = result.errors.filter((e) => e.rule === "address-overlap");
    expect(addrErrors).toHaveLength(0);

    // フィールド重複なし
    const fieldErrors = result.errors.filter((e) => e.rule === "field-overlap");
    expect(fieldErrors).toHaveLength(0);
  });
});
