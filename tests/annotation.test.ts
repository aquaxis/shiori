import { describe, it, expect } from "vitest";
import {
  parseAnnotations,
  stripCommentPrefix,
  parseFieldAnnotation,
  parseResetAnnotation,
  parseFsmAnnotation,
  KNOWN_MODIFIERS,
} from "../src/parser/annotation.js";

describe("stripCommentPrefix", () => {
  it("/// ドキュメンテーションコメントを除去する", () => {
    expect(stripCommentPrefix("/// @module Test")).toBe("@module Test");
  });

  it("//! ファイルコメントを除去する", () => {
    expect(stripCommentPrefix("//! @file Test")).toBe("@file Test");
  });

  it("// 行コメントを除去する", () => {
    expect(stripCommentPrefix("// @port クロック入力")).toBe("@port クロック入力");
  });

  it("/* */ ブロックコメントを除去する", () => {
    expect(stripCommentPrefix("/* @module Test */")).toBe("@module Test");
  });

  it("前後の空白を除去する", () => {
    expect(stripCommentPrefix("///   @brief Test  ")).toBe("@brief Test");
  });
});

describe("parseAnnotations", () => {
  it("単一のアノテーションをパースする", () => {
    const result = parseAnnotations([{ text: "@module AXI-Lite Slave", line: 1 }]);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      modifier: "module",
      argument: "AXI-Lite Slave",
      line: 1,
    });
  });

  it("複数のアノテーションをパースする", () => {
    const result = parseAnnotations([
      { text: "@module Test Module", line: 1 },
      { text: "@brief テストモジュール", line: 2 },
      { text: "@version 1.0.0", line: 3 },
    ]);
    expect(result).toHaveLength(3);
    expect(result[0].modifier).toBe("module");
    expect(result[1].modifier).toBe("brief");
    expect(result[2].modifier).toBe("version");
    expect(result[2].argument).toBe("1.0.0");
  });

  it("@detail の継続行を処理する", () => {
    const result = parseAnnotations([
      { text: "@detail 詳細な説明", line: 1 },
      { text: "2行目の説明", line: 2 },
      { text: "3行目の説明", line: 3 },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].modifier).toBe("detail");
    expect(result[0].argument).toBe("詳細な説明\n2行目の説明\n3行目の説明");
  });

  it("引数なしのアノテーションをパースする", () => {
    const result = parseAnnotations([{ text: "@endgroup", line: 1 }]);
    expect(result).toHaveLength(1);
    expect(result[0].modifier).toBe("endgroup");
    expect(result[0].argument).toBe("");
  });

  it("アノテーション以外の行でブロックを区切る", () => {
    const result = parseAnnotations([
      { text: "@module Test", line: 1 },
      { text: "ただのテキスト", line: 2 },
      { text: "@brief 説明", line: 3 },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0].modifier).toBe("module");
    expect(result[1].modifier).toBe("brief");
  });

  it("空の入力を処理する", () => {
    const result = parseAnnotations([]);
    expect(result).toHaveLength(0);
  });

  it("1行に複数の修飾子を記述できる", () => {
    const result = parseAnnotations([
      { text: "@port CDC入力データ @domain clk_fast @cdc async_fifo", line: 5 },
    ]);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ modifier: "port", argument: "CDC入力データ", line: 5 });
    expect(result[1]).toEqual({ modifier: "domain", argument: "clk_fast", line: 5 });
    expect(result[2]).toEqual({ modifier: "cdc", argument: "async_fifo", line: 5 });
  });

  it("1行複数修飾子で引数なしの修飾子も扱える", () => {
    const result = parseAnnotations([
      { text: "@port データ @endgroup", line: 10 },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ modifier: "port", argument: "データ", line: 10 });
    expect(result[1]).toEqual({ modifier: "endgroup", argument: "", line: 10 });
  });

  it("1行複数修飾子で@clock + @resetを扱える", () => {
    const result = parseAnnotations([
      { text: "@clock 100MHz @domain sys_clk", line: 3 },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ modifier: "clock", argument: "100MHz", line: 3 });
    expect(result[1]).toEqual({ modifier: "domain", argument: "sys_clk", line: 3 });
  });

  it("未知の修飾子名は分割バウンダリにならない", () => {
    const result = parseAnnotations([
      { text: "@port データの@unknown部分を含む説明", line: 1 },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].modifier).toBe("port");
    expect(result[0].argument).toBe("データの@unknown部分を含む説明");
  });

  it("修飾子名の部分一致では分割しない", () => {
    const result = parseAnnotations([
      { text: "@port @portableデバイス", line: 1 },
    ]);
    // @portable は KNOWN_MODIFIERS に含まれないので分割しない
    expect(result).toHaveLength(1);
    expect(result[0].modifier).toBe("port");
    expect(result[0].argument).toBe("@portableデバイス");
  });

  it("単一修飾子の行は従来通り動作する", () => {
    const result = parseAnnotations([
      { text: "@module AXI-Lite Slave Controller", line: 1 },
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].modifier).toBe("module");
    expect(result[0].argument).toBe("AXI-Lite Slave Controller");
  });
});

describe("parseFieldAnnotation", () => {
  it("標準的なフィールドをパースする", () => {
    const result = parseFieldAnnotation("[7:0] DATA RW 読み書き可能");
    expect(result).toEqual({
      range: "[7:0]",
      name: "DATA",
      access: "RW",
      description: "読み書き可能",
    });
  });

  it("単一ビットフィールドをパースする", () => {
    const result = parseFieldAnnotation("[0] ENABLE RW モジュール有効化");
    expect(result).toEqual({
      range: "[0]",
      name: "ENABLE",
      access: "RW",
      description: "モジュール有効化",
    });
  });

  it("各種アクセスタイプをパースする", () => {
    expect(parseFieldAnnotation("[0] A RO 読み取り専用")?.access).toBe("RO");
    expect(parseFieldAnnotation("[0] A WO 書き込み専用")?.access).toBe("WO");
    expect(parseFieldAnnotation("[0] A W1C クリア")?.access).toBe("W1C");
    expect(parseFieldAnnotation("[0] A W1S セット")?.access).toBe("W1S");
    expect(parseFieldAnnotation("[0] A RC 読取クリア")?.access).toBe("RC");
    expect(parseFieldAnnotation("[0] A RS 読取セット")?.access).toBe("RS");
  });

  it("不正なフォーマットでnullを返す", () => {
    expect(parseFieldAnnotation("invalid")).toBeNull();
    expect(parseFieldAnnotation("[7:0] DATA XX 不正")).toBeNull();
  });
});

describe("parseResetAnnotation", () => {
  it("active_low, async をパースする", () => {
    expect(parseResetAnnotation("active_low, async")).toEqual({
      type: "active_low",
      sync: "async",
    });
  });

  it("active_high, sync をパースする", () => {
    expect(parseResetAnnotation("active_high, sync")).toEqual({
      type: "active_high",
      sync: "sync",
    });
  });

  it("不正な入力でnullを返す", () => {
    expect(parseResetAnnotation("invalid")).toBeNull();
  });
});

describe("parseFsmAnnotation", () => {
  it("FSM定義をパースする", () => {
    const result = parseFsmAnnotation(
      "states: IDLE, ADDR, DATA, RESP; init: IDLE"
    );
    expect(result).toEqual({
      states: ["IDLE", "ADDR", "DATA", "RESP"],
      initialState: "IDLE",
    });
  });

  it("不正な入力でnullを返す", () => {
    expect(parseFsmAnnotation("invalid")).toBeNull();
  });
});

describe("KNOWN_MODIFIERS", () => {
  it("全ての既知修飾子を含む", () => {
    const expected = [
      "module", "brief", "detail", "version", "author", "file", "license",
      "port", "signal", "width", "range", "default", "clock", "reset", "param",
      "enum", "struct", "member",
      "function", "behavior", "timing", "latency", "throughput",
      "domain", "protocol", "fsm", "scenario",
      "register", "address", "field", "access",
      "testbench", "expect", "assert", "coverage", "constraint",
      "group", "endgroup", "ref", "see", "todo",
      "memory", "size", "depth", "offset", "endian", "addr_unit",
      "interface", "cdc", "interrupt", "reset_domain",
      "value",
    ];
    for (const mod of expected) {
      expect(KNOWN_MODIFIERS.has(mod)).toBe(true);
    }
  });
});
