/**
 * 栞（Shiori）ソースコード生成エンジン
 * 共通IRからSystemVerilog/IRISソースコードの雛形を生成する
 */

import HandlebarsLib from "handlebars";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module, Port, Signal, StructMember, FSM, EnumDef, MemoryBlock } from "../ir/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TEMPLATE_DIR = resolve(__dirname, "../templates");

/** 隔離されたHandlebarsインスタンス */
const hbs = HandlebarsLib.create();

// ============================================================
// ヘルパー登録
// ============================================================

function registerHelpers(): void {
  hbs.registerHelper("fallback", (value: unknown, defaultValue: unknown) => {
    return value != null && value !== "" ? String(value) : String(defaultValue);
  });

  hbs.registerHelper("ifNonEmpty", function (this: unknown, arr: unknown, options: Handlebars.HelperOptions) {
    if (Array.isArray(arr) && arr.length > 0) {
      return options.fn(this);
    }
    return options.inverse(this);
  });

  hbs.registerHelper("splitLines", (text: unknown) => {
    if (text == null) return [];
    return String(text).split("\n");
  });

  hbs.registerHelper("join", (arr: unknown, separator: string) => {
    if (!Array.isArray(arr)) return "";
    return arr.join(separator);
  });

  hbs.registerHelper("lowerCase", (value: unknown) => {
    if (value == null) return "";
    return String(value).toLowerCase();
  });

  // --- SystemVerilog用ヘルパー ---

  hbs.registerHelper("padDirection", (direction: string) => {
    // "input " / "output" / "inout " を揃える
    if (direction === "input") return " ";
    if (direction === "inout") return " ";
    return "";
  });

  hbs.registerHelper("portComment", (port: Port) => {
    const parts: string[] = [];
    if (port.annotations.clock) parts.push(`@clock ${port.annotations.clock}`);
    else if (port.annotations.reset) parts.push(`@reset ${port.annotations.reset}`);
    else if (port.annotations.port) parts.push(`@port ${port.annotations.port}`);
    if (parts.length === 0) return "";
    return `  // ${parts.join(" ")}`;
  });

  hbs.registerHelper("signalComment", (signal: Signal) => {
    if (signal.annotations.signal) return `  // @signal ${signal.annotations.signal}`;
    return "";
  });

  hbs.registerHelper("enumWidth", (enumDef: EnumDef) => {
    const count = enumDef.members.length;
    return Math.max(1, Math.ceil(Math.log2(count || 1)));
  });

  hbs.registerHelper("fsmWidth", (fsm: FSM) => {
    const count = fsm.states.length;
    return Math.max(1, Math.ceil(Math.log2(count || 1)));
  });

  // --- IRIS用ヘルパー ---

  hbs.registerHelper("irisDirection", (direction: string) => {
    if (direction === "input") return "in ";
    if (direction === "output") return "out";
    return "inout";
  });

  hbs.registerHelper("irisType", (port: Port) => {
    if (port.annotations.clock) return "clock";
    if (port.annotations.reset) return "reset";
    if (port.width != null && parseInt(port.width) > 1) {
      return `bit<${port.width}>`;
    }
    if (port.width_expr) {
      // [PARAM-1:0] → bit<PARAM> の簡易変換
      const paramMatch = port.width_expr.match(/\[(\w+)-1:0\]/);
      if (paramMatch) return `bit<${paramMatch[1]}>`;
      return `bit<${port.width_expr.replace(/[\[\]]/g, "")}>`;
    }
    return "bit";
  });

  hbs.registerHelper("irisPortComment", (port: Port) => {
    const parts: string[] = [];
    if (port.annotations.clock) parts.push(`@clock ${port.annotations.clock}`);
    else if (port.annotations.reset) parts.push(`@reset ${port.annotations.reset}`);
    else if (port.annotations.port) parts.push(`@port ${port.annotations.port}`);
    if (parts.length === 0) return "";
    return `  /// ${parts.join(" ")}`;
  });

  hbs.registerHelper("irisSignalType", (signal: Signal) => {
    if (signal.width != null && parseInt(signal.width) > 1) {
      return `bit<${signal.width}>`;
    }
    if (signal.width_expr) {
      const paramMatch = signal.width_expr.match(/\[(\w+)-1:0\]/);
      if (paramMatch) return `bit<${paramMatch[1]}>`;
    }
    return "bit";
  });

  hbs.registerHelper("irisSignalComment", (signal: Signal) => {
    if (signal.annotations.signal) return `  /// @signal ${signal.annotations.signal}`;
    return "";
  });

  hbs.registerHelper("irisFieldType", (member: StructMember) => {
    if (member.width != null && parseInt(member.width) > 1) {
      return `bit<${member.width}>`;
    }
    return member.type || "bit";
  });

  hbs.registerHelper("irisFuncBlock", (boundBlock: unknown) => {
    const block = String(boundBlock ?? "");
    if (block.includes("always_ff") || block.includes("sync")) return "sync(clk)";
    return "comb";
  });
}

// ============================================================
// テンプレートキャッシュ
// ============================================================

const templateCache = new Map<string, Handlebars.TemplateDelegate>();
let helpersRegistered = false;

function getTemplate(templateName: string): Handlebars.TemplateDelegate {
  if (!helpersRegistered) {
    registerHelpers();
    helpersRegistered = true;
  }
  if (!templateCache.has(templateName)) {
    const templatePath = resolve(TEMPLATE_DIR, templateName);
    const templateSource = readFileSync(templatePath, "utf-8");
    templateCache.set(templateName, hbs.compile(templateSource, { noEscape: true }));
  }
  return templateCache.get(templateName)!;
}

// ============================================================
// メインエントリポイント
// ============================================================

/**
 * 共通IRからソースコード雛形を生成する
 * @param ir 共通IR
 * @param format 出力形式 ("sv" | "iris")
 * @param moduleIndex 対象モジュールのインデックス（省略時は0）
 */
export function generateSource(ir: ShioriIR, format: "sv" | "iris", moduleIndex: number = 0): string {
  if (ir.modules.length === 0) return "";
  if (moduleIndex >= ir.modules.length) return "";

  const mod = ir.modules[moduleIndex];
  const templateName = format === "sv" ? "source-sv.hbs" : "source-iris.hbs";
  const template = getTemplate(templateName);
  const data = {
    module: mod,
    fileAnnotations: ir.file_annotations,
  };
  const result = template(data);
  return result.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
