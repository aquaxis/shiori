import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseIRIS } from "../src/parser/iris-parser.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SAMPLE_PATH = join(__dirname, "samples", "axi_lite_slave.iris");
const NEW_MOD_PATH = join(__dirname, "samples", "new_modifiers.iris");

function loadSample(): string {
  return readFileSync(SAMPLE_PATH, "utf-8");
}

describe("IRISパーサ", () => {
  const source = loadSample();
  const ir = parseIRIS(source, "axi_lite_slave.iris");

  it("IR基本構造を生成する", () => {
    expect(ir.$schema).toBe("shiori-ir-v1");
    expect(ir.source.language).toBe("iris");
    expect(ir.source.file).toBe("axi_lite_slave.iris");
  });

  it("ファイルアノテーションを抽出する", () => {
    expect(ir.file_annotations.file).toBe("AXI-Lite Slave Controller実装ファイル");
    expect(ir.file_annotations.license).toBe("MIT");
  });

  it("モジュールを検出する", () => {
    expect(ir.modules).toHaveLength(1);
    expect(ir.modules[0].name).toBe("axi_lite_slave");
  });

  describe("モジュールアノテーション", () => {
    const mod = ir.modules[0];

    it("@module を抽出する", () => {
      expect(mod.annotations.module).toBe("AXI-Lite Slave Controller");
    });

    it("@brief を抽出する", () => {
      expect(mod.annotations.brief).toBe("AXI-Liteバスのスレーブ側を実装するモジュール");
    });

    it("@version を抽出する", () => {
      expect(mod.annotations.version).toBe("1.0.0");
    });

    it("@author を抽出する", () => {
      expect(mod.annotations.author).toBe("Shiori Team");
    });

    it("@detail を複数行で抽出する", () => {
      expect(mod.annotations.detail).toContain("AXI-Liteプロトコルに準拠");
      expect(mod.annotations.detail).toContain("スレーブインターフェース");
    });
  });

  describe("パラメータ", () => {
    const mod = ir.modules[0];

    it("パラメータを抽出する", () => {
      expect(mod.parameters.length).toBeGreaterThanOrEqual(2);
    });

    it("ADDR_WIDTH パラメータを抽出する", () => {
      const param = mod.parameters.find((p) => p.name === "ADDR_WIDTH");
      expect(param).toBeDefined();
      expect(param!.type).toBe("u32");
      expect(param!.default_value).toBe("8");
      expect(param!.annotations.param).toBe("アドレスバス幅");
    });

    it("DATA_WIDTH パラメータを抽出する", () => {
      const param = mod.parameters.find((p) => p.name === "DATA_WIDTH");
      expect(param).toBeDefined();
      expect(param!.default_value).toBe("32");
      expect(param!.annotations.param).toBe("データバス幅");
    });
  });

  describe("ポート", () => {
    const mod = ir.modules[0];

    it("ポートを抽出する", () => {
      expect(mod.ports.length).toBeGreaterThanOrEqual(10);
    });

    it("クロックポートを抽出する", () => {
      const clk = mod.ports.find((p) => p.name === "clk");
      expect(clk).toBeDefined();
      expect(clk!.direction).toBe("input");
      expect(clk!.type).toBe("clock");
      expect(clk!.annotations.clock).toContain("100MHz");
    });

    it("リセットポートを抽出する", () => {
      const rst = mod.ports.find((p) => p.name === "rst_n");
      expect(rst).toBeDefined();
      expect(rst!.direction).toBe("input");
      expect(rst!.annotations.reset).toContain("active_low");
    });

    it("グループ付きポートを抽出する", () => {
      const awvalid = mod.ports.find((p) => p.name === "awvalid");
      expect(awvalid).toBeDefined();
      expect(awvalid!.group).toBe("AXI_Write_Address_Channel");
      expect(awvalid!.annotations.port).toBe("書き込みアドレス有効");
    });

    it("パラメータ式のビット幅を処理する", () => {
      const awaddr = mod.ports.find((p) => p.name === "awaddr");
      expect(awaddr).toBeDefined();
      expect(awaddr!.width_expr).toBe("ADDR_WIDTH");
    });
  });

  describe("グループ", () => {
    const mod = ir.modules[0];

    it("グループを抽出する", () => {
      expect(mod.groups.length).toBeGreaterThanOrEqual(4);
    });

    it("AXI_Write_Address_Channel グループのメンバーを持つ", () => {
      const group = mod.groups.find((g) => g.name === "AXI_Write_Address_Channel");
      expect(group).toBeDefined();
      expect(group!.members).toContain("awvalid");
      expect(group!.members).toContain("awready");
      expect(group!.members).toContain("awaddr");
    });
  });

  describe("信号", () => {
    const mod = ir.modules[0];

    it("信号を抽出する", () => {
      expect(mod.signals.length).toBeGreaterThanOrEqual(2);
    });

    it("current_state 信号を抽出する", () => {
      const sig = mod.signals.find((s) => s.name === "current_state");
      expect(sig).toBeDefined();
      expect(sig!.annotations.signal).toContain("現在状態");
    });
  });

  describe("レジスタ", () => {
    const mod = ir.modules[0];

    it("レジスタを抽出する", () => {
      expect(mod.registers.length).toBeGreaterThanOrEqual(4);
    });

    it("CTRL_REG レジスタを抽出する", () => {
      const reg = mod.registers.find((r) => r.name === "CTRL_REG");
      expect(reg).toBeDefined();
      expect(reg!.annotations.address).toBe("0x00");
      expect(reg!.fields.length).toBeGreaterThanOrEqual(2);
    });

    it("レジスタフィールドを抽出する", () => {
      const reg = mod.registers.find((r) => r.name === "CTRL_REG");
      const enableField = reg!.fields.find((f) => f.name === "ENABLE");
      expect(enableField).toBeDefined();
      expect(enableField!.range).toBe("[0]");
      expect(enableField!.access).toBe("RW");
    });
  });

  describe("機能ブロック", () => {
    const mod = ir.modules[0];

    it("機能ブロックを抽出する", () => {
      expect(mod.functions.length).toBeGreaterThanOrEqual(2);
    });

    it("@function アノテーションを抽出する", () => {
      const fn = mod.functions.find(
        (f) => f.annotations.function === "アドレスデコード処理"
      );
      expect(fn).toBeDefined();
      expect(fn!.annotations.behavior).toContain("レジスタを選択");
    });
  });

  describe("FSM", () => {
    const mod = ir.modules[0];

    it("FSMを抽出する", () => {
      expect(mod.fsms.length).toBeGreaterThanOrEqual(1);
    });

    it("FSMの状態と初期状態を抽出する", () => {
      const fsm = mod.fsms[0];
      expect(fsm.states).toContain("S_IDLE");
      expect(fsm.states).toContain("S_WDATA");
      expect(fsm.initial_state).toBe("S_IDLE");
    });
  });

  describe("検証", () => {
    const mod = ir.modules[0];

    it("テストベンチ情報を抽出する", () => {
      expect(mod.verification.testbench).toContain("10ns");
    });

    it("期待値を抽出する", () => {
      expect(mod.verification.expects.length).toBeGreaterThanOrEqual(1);
    });

    it("アサーションを抽出する", () => {
      expect(mod.verification.asserts.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("参照とTODO", () => {
    const mod = ir.modules[0];

    it("@todo を抽出する", () => {
      expect(mod.todos.length).toBeGreaterThanOrEqual(1);
      expect(mod.todos[0]).toContain("エラーハンドリング");
    });

    it("@ref/@see を抽出する", () => {
      expect(mod.references.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("列挙型", () => {
    const mod = ir.modules[0];

    it("列挙型を抽出する", () => {
      expect(mod.enums.length).toBeGreaterThanOrEqual(1);
    });

    it("state_t の列挙型を抽出する", () => {
      const enumDef = mod.enums.find((e) => e.name === "state_t");
      expect(enumDef).toBeDefined();
      expect(enumDef!.annotations.enum).toContain("ステートマシン");
      expect(enumDef!.members.length).toBeGreaterThanOrEqual(4);
    });

    it("列挙メンバーのアノテーションを抽出する", () => {
      const enumDef = mod.enums.find((e) => e.name === "state_t");
      const idle = enumDef!.members.find((m) => m.name === "S_IDLE");
      expect(idle).toBeDefined();
      expect(idle!.annotations.member).toContain("アイドル");
    });
  });
});

describe("IRISパーサ: 新規修飾子", () => {
  const newSource = readFileSync(NEW_MOD_PATH, "utf-8");
  const ir = parseIRIS(newSource, "new_modifiers.iris");
  const mod = ir.modules[0];

  it("@interrupt を抽出する", () => {
    const port = mod.ports.find((p) => p.name === "irq_out");
    expect(port).toBeDefined();
    expect(port!.annotations.interrupt).toContain("edge_triggered");
  });

  it("@cdc をポートから抽出する", () => {
    const port = mod.ports.find((p) => p.name === "cdc_data_in");
    expect(port).toBeDefined();
    expect(port!.annotations.cdc).toBe("async_fifo");
    expect(port!.annotations.domain).toBe("clk_fast");
  });

  it("@cdc を信号から抽出する", () => {
    const sig = mod.signals.find((s) => s.name === "cdc_sync");
    expect(sig).toBeDefined();
    expect(sig!.annotations.cdc).toBe("double_ff");
    expect(sig!.annotations.domain).toBe("clk");
  });

  it("@interface をグループから抽出する", () => {
    const group = mod.groups.find((g) => g.name === "SENSOR_IF");
    expect(group).toBeDefined();
    expect(group!.annotations.interface).toBe("sensor-bus master");
    expect(group!.annotations.protocol).toBe("SPI");
  });

  it("@offset をグループから抽出する", () => {
    const group = mod.groups.find((g) => g.name === "SENSOR_IF");
    expect(group).toBeDefined();
    expect(group!.annotations.offset).toBe("0x1000");
  });

  it("@memory を抽出する", () => {
    expect(mod.memories).toHaveLength(2);
  });

  it("Instruction Memoryのアノテーションを抽出する", () => {
    const mem = mod.memories.find((m) => m.name === "Instruction Memory");
    expect(mem).toBeDefined();
    expect(mem!.annotations.address).toBe("0x0000");
    expect(mem!.annotations.size).toBe("4096");
    expect(mem!.annotations.depth).toBe("1024");
    expect(mem!.annotations.access).toBe("RO");
    expect(mem!.annotations.endian).toBe("little");
  });

  it("Data Memoryのアノテーションを抽出する", () => {
    const mem = mod.memories.find((m) => m.name === "Data Memory");
    expect(mem).toBeDefined();
    expect(mem!.annotations.address).toBe("0x1000");
    expect(mem!.annotations.access).toBe("RW");
    expect(mem!.annotations.endian).toBe("big");
  });

  it("@reset_domain を抽出する", () => {
    const fn = mod.functions.find((f) => f.annotations.function === "タイマー処理");
    expect(fn).toBeDefined();
    expect(fn!.annotations.reset_domain).toBe("rst_n");
  });

  it("@value をレジスタフィールドから抽出する", () => {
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
