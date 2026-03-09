/**
 * 栞（Shiori）ドキュメント生成エンジン テスト
 */

import { describe, it, expect } from "vitest";
import { generateDoc } from "../src/engine/doc-gen.js";
import { parseSV } from "../src/parser/sv-parser.js";
import { parseIRIS } from "../src/parser/iris-parser.js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module, Verification } from "../src/ir/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============================================================
// ヘルパー関数
// ============================================================

function createMinimalIR(modules: Module[] = []): ShioriIR {
  return {
    $schema: "shiori-ir-v1",
    source: {
      file: "test.sv",
      language: "systemverilog",
      shiori_version: "0.1.0",
    },
    file_annotations: { file: null, license: null },
    modules,
  };
}

function createEmptyModule(name: string): Module {
  return {
    name,
    annotations: {
      module: null,
      brief: null,
      detail: null,
      version: null,
      author: null,
    },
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
    verification: {
      testbench: null,
      expects: [],
      asserts: [],
      coverages: [],
      constraints: [],
    },
    instantiations: [],
    groups: [],
    references: [],
    todos: [],
  };
}

// ============================================================
// ユニットテスト: 基本機能
// ============================================================

describe("doc-gen 基本機能", () => {
  it("空のIR（モジュールなし）からドキュメントを生成できる", () => {
    const ir = createMinimalIR();
    const doc = generateDoc(ir);
    expect(doc).toBeDefined();
    // モジュールがない場合は空（ファイルアノテーションもないため）
    expect(typeof doc).toBe("string");
  });

  it("最小モジュール（名前のみ）のドキュメントを生成できる", () => {
    const module = createEmptyModule("test_module");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("# test_module");
    expect(doc).toContain("`test_module`");
    expect(doc).toContain("`test.sv`");
    expect(doc).toContain("systemverilog");
  });

  it("モジュールアノテーション付きのヘッダを生成できる", () => {
    const module = createEmptyModule("my_module");
    module.annotations = {
      module: "テストモジュール",
      brief: "テスト用の簡易モジュール",
      detail: "これは詳細な説明です。\n複数行にわたります。",
      version: "2.0.0",
      author: "Test Author",
    };
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("# テストモジュール");
    expect(doc).toContain("> テスト用の簡易モジュール");
    expect(doc).toContain("## 詳細説明");
    expect(doc).toContain("これは詳細な説明です。");
    expect(doc).toContain("複数行にわたります。");
    expect(doc).toContain("2.0.0");
    expect(doc).toContain("Test Author");
  });

  it("ファイルアノテーションを出力できる", () => {
    const ir = createMinimalIR([createEmptyModule("m")]);
    ir.file_annotations = {
      file: "テストファイル",
      license: "MIT",
    };
    const doc = generateDoc(ir);

    expect(doc).toContain("テストファイル");
    expect(doc).toContain("MIT");
  });
});

// ============================================================
// ユニットテスト: パラメータ
// ============================================================

describe("doc-gen パラメータ", () => {
  it("パラメータ一覧を表形式で生成できる", () => {
    const module = createEmptyModule("param_test");
    module.parameters = [
      {
        name: "ADDR_WIDTH",
        kind: "parameter",
        type: "integer",
        default_value: "8",
        annotations: { param: "アドレスバス幅" },
        location: { line: 1, column: 0 },
      },
      {
        name: "DATA_WIDTH",
        kind: "parameter",
        type: "integer",
        default_value: "32",
        annotations: { param: "データバス幅" },
        location: { line: 2, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## パラメータ");
    expect(doc).toContain("`ADDR_WIDTH`");
    expect(doc).toContain("`DATA_WIDTH`");
    expect(doc).toContain("アドレスバス幅");
    expect(doc).toContain("データバス幅");
    expect(doc).toContain("parameter");
  });

  it("パラメータがない場合はセクションを出力しない", () => {
    const module = createEmptyModule("no_params");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).not.toContain("## パラメータ");
  });
});

// ============================================================
// ユニットテスト: ポート
// ============================================================

describe("doc-gen ポート", () => {
  it("ポート一覧を表形式で生成できる", () => {
    const module = createEmptyModule("port_test");
    module.ports = [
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
        name: "data_in",
        direction: "input",
        type: "logic",
        width: "8",
        width_expr: "[7:0]",
        group: "DATA",
        annotations: { port: "入力データ", clock: null, reset: null, domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 2, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## ポート一覧");
    expect(doc).toContain("`clk`");
    expect(doc).toContain("[クロック] 100MHz");
    expect(doc).toContain("`data_in`");
    expect(doc).toContain("入力データ");
    expect(doc).toContain("DATA");
  });

  it("リセットポートの説明を生成できる", () => {
    const module = createEmptyModule("reset_test");
    module.ports = [
      {
        name: "rst_n",
        direction: "input",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: null, reset: "active_low, async", domain: null, cdc: null, interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("[リセット] active_low, async");
  });
});

// ============================================================
// ユニットテスト: 信号
// ============================================================

describe("doc-gen 信号", () => {
  it("信号一覧を表形式で生成できる", () => {
    const module = createEmptyModule("signal_test");
    module.signals = [
      {
        name: "state_reg",
        type: "logic",
        width: "3",
        width_expr: "[2:0]",
        annotations: { signal: "状態レジスタ", width: null, range: null, default: null, domain: null, cdc: null, values: [] },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 内部信号");
    expect(doc).toContain("`state_reg`");
    expect(doc).toContain("状態レジスタ");
    expect(doc).toContain("[2:0]");
  });
});

// ============================================================
// ユニットテスト: 型定義
// ============================================================

describe("doc-gen 型定義", () => {
  it("列挙型を生成できる", () => {
    const module = createEmptyModule("enum_test");
    module.enums = [
      {
        name: "state_t",
        annotations: { enum: "ステートマシンの状態" },
        members: [
          { name: "IDLE", value: "0", annotations: { member: "アイドル" } },
          { name: "BUSY", value: "1", annotations: { member: "処理中" } },
        ],
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 型定義");
    expect(doc).toContain("### 列挙型: state_t");
    expect(doc).toContain("ステートマシンの状態");
    expect(doc).toContain("`IDLE`");
    expect(doc).toContain("アイドル");
    expect(doc).toContain("`BUSY`");
    expect(doc).toContain("処理中");
  });

  it("構造体を生成できる", () => {
    const module = createEmptyModule("struct_test");
    module.structs = [
      {
        name: "packet_t",
        annotations: { struct: "パケットヘッダ" },
        members: [
          { name: "addr", type: "logic", width: "32", annotations: { member: "アドレス" } },
          { name: "data", type: "logic", width: "64", annotations: { member: "データ" } },
        ],
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 型定義");
    expect(doc).toContain("### 構造体: packet_t");
    expect(doc).toContain("パケットヘッダ");
    expect(doc).toContain("`addr`");
    expect(doc).toContain("アドレス");
  });

  it("型定義がない場合はセクションを出力しない", () => {
    const module = createEmptyModule("no_types");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).not.toContain("## 型定義");
  });
});

// ============================================================
// ユニットテスト: レジスタマップ
// ============================================================

describe("doc-gen レジスタマップ", () => {
  it("レジスタマップを生成できる", () => {
    const module = createEmptyModule("reg_test");
    module.registers = [
      {
        name: "CTRL_REG",
        annotations: { register: "CTRL_REG", address: "0x00" },
        fields: [
          { range: "[0]", name: "ENABLE", access: "RW", description: "モジュール有効化", values: [] },
          { range: "[1]", name: "IRQ_EN", access: "RW", description: "割り込み有効化", values: [] },
        ],
        bound_signal: "ctrl_reg",
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## レジスタマップ");
    expect(doc).toContain("CTRL_REG");
    expect(doc).toContain("(`0x00`)");
    expect(doc).toContain("ENABLE");
    expect(doc).toContain("RW");
    expect(doc).toContain("モジュール有効化");
    expect(doc).toContain("IRQ_EN");
  });
});

// ============================================================
// ユニットテスト: 機能ブロック
// ============================================================

describe("doc-gen 機能ブロック", () => {
  it("機能ブロック一覧を生成できる", () => {
    const module = createEmptyModule("func_test");
    module.functions = [
      {
        annotations: {
          function: "アドレスデコード",
          behavior: "書き込みアドレスからレジスタを選択",
          timing: null,
          latency: "0 cycles",
          throughput: null,
          reset_domain: null,
        },
        bound_block: null,
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 機能ブロック");
    expect(doc).toContain("### アドレスデコード");
    expect(doc).toContain("**動作:** 書き込みアドレスからレジスタを選択");
    expect(doc).toContain("**レイテンシ:** 0 cycles");
  });

  it("@reset_domainを出力できる", () => {
    const module = createEmptyModule("func_rd_test");
    module.functions = [
      {
        annotations: {
          function: "タイマー処理",
          behavior: null,
          timing: null,
          latency: null,
          throughput: null,
          reset_domain: "rst_n",
        },
        bound_block: null,
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("**リセットドメイン:** rst_n");
  });
});

// ============================================================
// ユニットテスト: FSM
// ============================================================

describe("doc-gen ステートマシン", () => {
  it("FSMのMermaid図を生成できる", () => {
    const module = createEmptyModule("fsm_test");
    module.fsms = [
      {
        name: "main_fsm",
        states: ["IDLE", "ADDR", "DATA", "RESP"],
        initial_state: "IDLE",
        annotations: { fsm: "states: IDLE, ADDR, DATA, RESP; init: IDLE" },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## ステートマシン");
    expect(doc).toContain("```mermaid");
    expect(doc).toContain("stateDiagram-v2");
    expect(doc).toContain("[*] --> IDLE");
    expect(doc).toContain("IDLE");
    expect(doc).toContain("ADDR");
    expect(doc).toContain("DATA");
    expect(doc).toContain("RESP");
  });
});

// ============================================================
// ユニットテスト: メモリマップ
// ============================================================

describe("doc-gen メモリマップ", () => {
  it("メモリマップセクションを生成できる", () => {
    const module = createEmptyModule("mem_test");
    module.memories = [
      {
        name: "IMEM",
        annotations: {
          memory: "Instruction Memory",
          address: "0x0000",
          size: "4096",
          depth: "1024",
          access: "RO",
          endian: "little",
        },
        bound_signal: null,
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## メモリマップ");
    expect(doc).toContain("Instruction Memory");
    expect(doc).toContain("`0x0000`");
    expect(doc).toContain("4096");
    expect(doc).toContain("1024");
    expect(doc).toContain("RO");
    expect(doc).toContain("little");
  });

  it("メモリがない場合はセクションを出力しない", () => {
    const module = createEmptyModule("no_mem");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).not.toContain("## メモリマップ");
  });
});

// ============================================================
// ユニットテスト: CDC/割り込みポート
// ============================================================

describe("doc-gen CDC/割り込みポート", () => {
  it("割り込みポートの説明を生成できる", () => {
    const module = createEmptyModule("irq_test");
    module.ports = [
      {
        name: "irq_out",
        direction: "output",
        type: "logic",
        width: null,
        width_expr: null,
        group: null,
        annotations: { port: null, clock: null, reset: null, domain: null, cdc: null, interrupt: "edge_triggered タイマー割り込み", values: [] },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("[割り込み] edge_triggered タイマー割り込み");
  });

  it("CDCポートの説明を生成できる", () => {
    const module = createEmptyModule("cdc_test");
    module.ports = [
      {
        name: "data_in",
        direction: "input",
        type: "logic",
        width: "8",
        width_expr: "[7:0]",
        group: null,
        annotations: { port: "CDC入力", clock: null, reset: null, domain: "clk_fast", cdc: "async_fifo", interrupt: null, values: [] },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("CDC入力");
    expect(doc).toContain("(ドメイン: clk_fast)");
    expect(doc).toContain("(CDC: async_fifo)");
  });
});

// ============================================================
// ユニットテスト: グループ
// ============================================================

describe("doc-gen グループ", () => {
  it("グループ詳細セクションを生成できる", () => {
    const module = createEmptyModule("group_test");
    module.groups = [
      {
        name: "SENSOR_IF",
        members: ["spi_miso", "spi_mosi"],
        annotations: { protocol: "SPI", interface: "sensor-bus master", offset: "0x1000" },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## グループ");
    expect(doc).toContain("SENSOR_IF");
    expect(doc).toContain("SPI");
    expect(doc).toContain("sensor-bus master");
    expect(doc).toContain("0x1000");
  });

  it("グループがない場合はセクションを出力しない", () => {
    const module = createEmptyModule("no_group");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).not.toContain("## グループ");
  });
});

// ============================================================
// ユニットテスト: 検証情報
// ============================================================

describe("doc-gen 検証情報", () => {
  it("検証情報を生成できる", () => {
    const module = createEmptyModule("verify_test");
    module.verification = {
      testbench: "クロック周期: 10ns",
      expects: ["output == 0xFF after reset"],
      asserts: ["valid |-> ##1 ready"],
      coverages: ["state transitions"],
      constraints: ["addr inside {[0:0xFF]}"],
    };
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 検証情報");
    expect(doc).toContain("クロック周期: 10ns");
    expect(doc).toContain("output == 0xFF after reset");
    // |はescヘルパーでエスケープされる
    expect(doc).toContain("valid \\|-> ##1 ready");
    expect(doc).toContain("state transitions");
    expect(doc).toContain("addr inside {[0:0xFF]}");
  });

  it("検証情報がない場合はセクションを出力しない", () => {
    const module = createEmptyModule("no_verify");
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).not.toContain("## 検証情報");
  });
});

// ============================================================
// ユニットテスト: 参照・TODO
// ============================================================

describe("doc-gen 参照・TODO", () => {
  it("参照リストを生成できる", () => {
    const module = createEmptyModule("ref_test");
    module.references = ["docs/spec.md", "axi_lite.STATUS_REG"];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## 参照");
    expect(doc).toContain("docs/spec.md");
    expect(doc).toContain("axi_lite.STATUS_REG");
  });

  it("TODOリストを生成できる", () => {
    const module = createEmptyModule("todo_test");
    module.todos = ["エラーハンドリング追加", "テスト拡充"];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## TODO");
    expect(doc).toContain("- [ ] エラーハンドリング追加");
    expect(doc).toContain("- [ ] テスト拡充");
  });
});

// ============================================================
// ユニットテスト: インスタンス階層
// ============================================================

describe("doc-gen インスタンス階層", () => {
  it("インスタンス一覧を生成できる", () => {
    const module = createEmptyModule("inst_test");
    module.instantiations = [
      { module_name: "sub_module", instance_name: "u_sub", location: { line: 1, column: 0 } },
      { module_name: "fifo", instance_name: "u_fifo", location: { line: 2, column: 0 } },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("## インスタンス階層");
    expect(doc).toContain("`u_sub`");
    expect(doc).toContain("`sub_module`");
    expect(doc).toContain("`u_fifo`");
    expect(doc).toContain("`fifo`");
  });
});

// ============================================================
// ユニットテスト: 複数モジュール
// ============================================================

describe("doc-gen 複数モジュール", () => {
  it("複数モジュールを1つのドキュメントに生成できる", () => {
    const mod1 = createEmptyModule("module_a");
    mod1.annotations.module = "モジュールA";
    const mod2 = createEmptyModule("module_b");
    mod2.annotations.module = "モジュールB";
    const ir = createMinimalIR([mod1, mod2]);
    const doc = generateDoc(ir);

    expect(doc).toContain("# モジュールA");
    expect(doc).toContain("# モジュールB");
  });
});

// ============================================================
// ユニットテスト: Markdownエスケープ
// ============================================================

describe("doc-gen Markdownエスケープ", () => {
  it("テーブルセル内のパイプ文字をエスケープする", () => {
    const module = createEmptyModule("escape_test");
    module.parameters = [
      {
        name: "WIDTH",
        kind: "parameter",
        type: "integer",
        default_value: "8",
        annotations: { param: "幅 | 高さ指定" },
        location: { line: 1, column: 0 },
      },
    ];
    const ir = createMinimalIR([module]);
    const doc = generateDoc(ir);

    expect(doc).toContain("幅 \\| 高さ指定");
    expect(doc).not.toMatch(/幅 \| 高さ指定[^\\]/);
  });
});

// ============================================================
// 統合テスト: SystemVerilogサンプル
// ============================================================

describe("doc-gen 統合テスト: SystemVerilog", () => {
  it("AXI-Lite Slaveサンプルからドキュメントを生成できる", async () => {
    const svPath = resolve(__dirname, "samples/axi_lite_slave.sv");
    const source = readFileSync(svPath, "utf-8");
    const ir = await parseSV(source, "tests/samples/axi_lite_slave.sv");
    const doc = generateDoc(ir);

    // ファイルアノテーション
    expect(doc).toContain("AXI-Lite Slave Controller実装ファイル");
    expect(doc).toContain("MIT");

    // モジュールヘッダ
    expect(doc).toContain("AXI-Lite Slave Controller");
    expect(doc).toContain("AXI-Liteバスのスレーブ側を実装するモジュール");
    expect(doc).toContain("1.0.0");
    expect(doc).toContain("Shiori Team");

    // パラメータ
    expect(doc).toContain("## パラメータ");
    expect(doc).toContain("ADDR_WIDTH");
    expect(doc).toContain("DATA_WIDTH");

    // ポート
    expect(doc).toContain("## ポート一覧");
    expect(doc).toContain("`clk`");
    expect(doc).toContain("`awvalid`");
    expect(doc).toContain("`rdata`");

    // レジスタマップ
    expect(doc).toContain("## レジスタマップ");
    expect(doc).toContain("CTRL_REG");
    expect(doc).toContain("0x00");
    expect(doc).toContain("ENABLE");
    expect(doc).toContain("STATUS_REG");
    expect(doc).toContain("0x04");

    // 機能ブロック
    expect(doc).toContain("## 機能ブロック");
    expect(doc).toContain("アドレスデコード処理");
    expect(doc).toContain("レジスタ書き込み処理");

    // 検証情報
    expect(doc).toContain("## 検証情報");
    expect(doc).toContain("クロック周期: 10ns");

    // TODO
    expect(doc).toContain("## TODO");
    expect(doc).toContain("エラーハンドリングの追加");

    // 参照
    expect(doc).toContain("## 参照");
    expect(doc).toContain("docs/axi_lite_spec.md");
  });
});

// ============================================================
// 統合テスト: IRISサンプル
// ============================================================

describe("doc-gen 統合テスト: IRIS", () => {
  it("AXI-Lite SlaveサンプルからIRIS版ドキュメントを生成できる", () => {
    const irisPath = resolve(__dirname, "samples/axi_lite_slave.iris");
    const source = readFileSync(irisPath, "utf-8");
    const ir = parseIRIS(source, "tests/samples/axi_lite_slave.iris");
    const doc = generateDoc(ir);

    // モジュールヘッダ
    expect(doc).toContain("AXI-Lite Slave Controller");

    // ポート
    expect(doc).toContain("## ポート一覧");
    expect(doc).toContain("`clk`");

    // レジスタマップ
    expect(doc).toContain("## レジスタマップ");
    expect(doc).toContain("CTRL_REG");

    // TODO
    expect(doc).toContain("エラーハンドリングの追加");
  });
});
