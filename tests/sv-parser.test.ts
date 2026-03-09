import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSV } from "../src/parser/sv-parser.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = join(__dirname, "samples", "axi_lite_slave.sv");
const NEW_MOD_PATH = join(__dirname, "samples", "new_modifiers.sv");

function loadSample(): string {
  return readFileSync(SAMPLE_PATH, "utf-8");
}

describe("SystemVerilogパーサ", () => {
  const source = loadSample();

  it("IR基本構造を生成する", async () => {
    const ir = await parseSV(source, "axi_lite_slave.sv");
    expect(ir.$schema).toBe("shiori-ir-v1");
    expect(ir.source.language).toBe("systemverilog");
    expect(ir.source.file).toBe("axi_lite_slave.sv");
  });

  it("ファイルアノテーションを抽出する", async () => {
    const ir = await parseSV(source, "axi_lite_slave.sv");
    expect(ir.file_annotations.file).toBe("AXI-Lite Slave Controller実装ファイル");
    expect(ir.file_annotations.license).toBe("MIT");
  });

  it("モジュールを検出する", async () => {
    const ir = await parseSV(source, "axi_lite_slave.sv");
    expect(ir.modules).toHaveLength(1);
    expect(ir.modules[0].name).toBe("axi_lite_slave");
  });

  describe("モジュールアノテーション", () => {
    it("@module を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.annotations.module).toBe("AXI-Lite Slave Controller");
    });

    it("@brief を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.annotations.brief).toBe("AXI-Liteバスのスレーブ側を実装するモジュール");
    });

    it("@version を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.annotations.version).toBe("1.0.0");
    });

    it("@detail を複数行で抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.annotations.detail).toContain("AXI-Liteプロトコルに準拠");
    });
  });

  describe("レジスタ", () => {
    it("レジスタを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.registers.length).toBeGreaterThanOrEqual(4);
    });

    it("CTRL_REG レジスタを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      const reg = mod.registers.find((r) => r.name === "CTRL_REG");
      expect(reg).toBeDefined();
      expect(reg!.annotations.address).toBe("0x00");
      expect(reg!.fields.length).toBeGreaterThanOrEqual(2);
    });

    it("レジスタフィールドを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      const reg = mod.registers.find((r) => r.name === "CTRL_REG");
      const enableField = reg!.fields.find((f) => f.name === "ENABLE");
      expect(enableField).toBeDefined();
      expect(enableField!.range).toBe("[0]");
      expect(enableField!.access).toBe("RW");
      expect(enableField!.description).toBe("モジュール有効化");
    });
  });

  describe("機能ブロック", () => {
    it("機能ブロックを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.functions.length).toBeGreaterThanOrEqual(2);
    });

    it("@function アノテーションを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      const fn = mod.functions.find(
        (f) => f.annotations.function === "アドレスデコード処理"
      );
      expect(fn).toBeDefined();
      expect(fn!.annotations.behavior).toContain("レジスタを選択");
    });
  });

  describe("FSM", () => {
    it("FSMを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.fsms.length).toBeGreaterThanOrEqual(1);
    });

    it("FSMの状態と初期状態を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      const fsm = mod.fsms[0];
      expect(fsm.states).toContain("S_IDLE");
      expect(fsm.initial_state).toBe("S_IDLE");
    });
  });

  describe("検証", () => {
    it("テストベンチ情報を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.verification.testbench).toContain("10ns");
    });

    it("期待値を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.verification.expects.length).toBeGreaterThanOrEqual(1);
    });

    it("アサーションを抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.verification.asserts.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("参照とTODO", () => {
    it("@todo を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.todos.length).toBeGreaterThanOrEqual(1);
      expect(mod.todos[0]).toContain("エラーハンドリング");
    });

    it("@ref/@see を抽出する", async () => {
      const ir = await parseSV(source, "axi_lite_slave.sv");
      const mod = ir.modules[0];
      expect(mod.references.length).toBeGreaterThanOrEqual(1);
    });
  });
});

describe("SystemVerilogパーサ: 新規修飾子", () => {
  const newSource = readFileSync(NEW_MOD_PATH, "utf-8");

  it("@interrupt を抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const port = mod.ports.find((p) => p.name === "irq_out");
    expect(port).toBeDefined();
    expect(port!.annotations.interrupt).toContain("edge_triggered");
  });

  it("@cdc をポートから抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const port = mod.ports.find((p) => p.name === "cdc_data_in");
    expect(port).toBeDefined();
    expect(port!.annotations.cdc).toBe("async_fifo");
    expect(port!.annotations.domain).toBe("clk_fast");
  });

  it("@cdc を信号から抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const sig = mod.signals.find((s) => s.name === "cdc_sync");
    expect(sig).toBeDefined();
    expect(sig!.annotations.cdc).toBe("double_ff");
    expect(sig!.annotations.domain).toBe("clk");
  });

  it("@interface をグループから抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const group = mod.groups.find((g) => g.name === "SENSOR_IF");
    expect(group).toBeDefined();
    expect(group!.annotations.interface).toBe("sensor-bus master");
    expect(group!.annotations.protocol).toBe("SPI");
  });

  it("@offset をグループから抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const group = mod.groups.find((g) => g.name === "SENSOR_IF");
    expect(group).toBeDefined();
    expect(group!.annotations.offset).toBe("0x1000");
  });

  it("@memory を抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    expect(mod.memories).toHaveLength(2);
  });

  it("Instruction Memoryのアノテーションを抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const mem = mod.memories.find((m) => m.name === "Instruction Memory");
    expect(mem).toBeDefined();
    expect(mem!.annotations.address).toBe("0x0000");
    expect(mem!.annotations.size).toBe("4096");
    expect(mem!.annotations.depth).toBe("1024");
    expect(mem!.annotations.access).toBe("RO");
    expect(mem!.annotations.endian).toBe("little");
  });

  it("Data Memoryのアノテーションを抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const mem = mod.memories.find((m) => m.name === "Data Memory");
    expect(mem).toBeDefined();
    expect(mem!.annotations.address).toBe("0x1000");
    expect(mem!.annotations.access).toBe("RW");
    expect(mem!.annotations.endian).toBe("big");
  });

  it("@reset_domain を抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const fn = mod.functions.find((f) => f.annotations.function === "タイマー処理");
    expect(fn).toBeDefined();
    expect(fn!.annotations.reset_domain).toBe("rst_n");
  });

  it("@value をレジスタフィールドから抽出する", async () => {
    const ir = await parseSV(newSource, "new_modifiers.sv");
    const mod = ir.modules[0];
    const reg = mod.registers.find((r) => r.name === "TIMER_CTRL");
    expect(reg).toBeDefined();
    expect(reg!.fields.length).toBeGreaterThanOrEqual(2);

    const enableField = reg!.fields.find((f) => f.name === "ENABLE");
    expect(enableField).toBeDefined();
    expect(enableField!.values).toHaveLength(2);
    expect(enableField!.values[0]).toEqual({ value: "0", description: "タイマー停止" });
    expect(enableField!.values[1]).toEqual({ value: "1", description: "タイマー動作中" });

    const modeField = reg!.fields.find((f) => f.name === "MODE");
    expect(modeField).toBeDefined();
    expect(modeField!.values).toHaveLength(3);
    expect(modeField!.values[0]).toEqual({ value: "0", description: "ワンショット" });
    expect(modeField!.values[2]).toEqual({ value: "2", description: "PWMモード" });
  });
});
