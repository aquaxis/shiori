/**
 * 栞（Shiori）テストベンチ生成エンジン
 * 共通IRからSystemVerilogテストベンチの雛形を生成する
 */

import HandlebarsLib from "handlebars";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Module, Port, Register, RegisterField, MemoryBlock } from "../ir/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TEMPLATE_DIR = resolve(__dirname, "../templates");

/** 隔離されたHandlebarsインスタンス */
const hbs = HandlebarsLib.create();

// ============================================================
// テンプレートデータ型
// ============================================================

interface ClockInfo {
  name: string;
  frequency: string;
  halfPeriod: number;
}

interface ResetInfo {
  name: string;
  activeLevel: "high" | "low";
  isAsync: boolean;
}

interface RegisterTestField {
  name: string;
  range: string;
  access: string;
  testValue: string;
}

interface RegisterTest {
  regName: string;
  address: string;
  fields: RegisterTestField[];
}

interface InterruptInfo {
  name: string;
  description: string;
}

interface TemplateData {
  module: Module;
  clocks: ClockInfo[];
  resets: ResetInfo[];
  primaryClock: string;
  registerTests: RegisterTest[];
  interrupts: InterruptInfo[];
  expects: string[];
  asserts: string[];
  coverages: string[];
  addrWidth: number;
  dataWidth: number;
  watchdogTimeout: number;
}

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

  hbs.registerHelper("ifEq", function (this: unknown, a: unknown, b: unknown, options: Handlebars.HelperOptions) {
    if (String(a) === String(b)) {
      return options.fn(this);
    }
    return options.inverse(this);
  });

  hbs.registerHelper("esc", (value: unknown) => {
    if (value == null) return "";
    return String(value).replace(/"/g, '\\"');
  });
}

let templateCompiled: Handlebars.TemplateDelegate | null = null;

function getTemplate(): Handlebars.TemplateDelegate {
  if (!templateCompiled) {
    registerHelpers();
    const templatePath = resolve(TEMPLATE_DIR, "testbench.sv.hbs");
    const templateSource = readFileSync(templatePath, "utf-8");
    templateCompiled = hbs.compile(templateSource, { noEscape: true });
  }
  return templateCompiled;
}

// ============================================================
// メインエントリポイント
// ============================================================

/**
 * 共通IRからSystemVerilogテストベンチを生成する
 * @param ir 共通IR
 * @param moduleIndex 対象モジュールのインデックス（省略時は0）
 */
export function generateTestbench(ir: ShioriIR, moduleIndex: number = 0): string {
  if (ir.modules.length === 0) return "";
  if (moduleIndex >= ir.modules.length) return "";

  const mod = ir.modules[moduleIndex];
  const data = prepareTemplateData(mod);
  const template = getTemplate();
  const result = template(data);
  return result.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ============================================================
// テンプレートデータ準備
// ============================================================

function prepareTemplateData(mod: Module): TemplateData {
  const clocks = extractClocks(mod);
  const resets = extractResets(mod);
  const primaryClock = clocks.length > 0 ? clocks[0].name : "clk";
  // パラメータからアドレス幅・データ幅を推定
  const addrWidth = findParamValue(mod, "ADDR_WIDTH", 8);
  const dataWidth = findParamValue(mod, "DATA_WIDTH", 32);

  const registerTests = buildRegisterTests(mod, dataWidth);
  const interrupts = extractInterrupts(mod);

  // ウォッチドッグタイムアウト: レジスタ数×1000ns + ベース10000ns
  const watchdogTimeout = 10000 + mod.registers.length * 1000;

  return {
    module: mod,
    clocks,
    resets,
    primaryClock,
    registerTests,
    interrupts,
    expects: mod.verification.expects,
    asserts: mod.verification.asserts,
    coverages: mod.verification.coverages,
    addrWidth,
    dataWidth,
    watchdogTimeout,
  };
}

// ============================================================
// クロック情報抽出
// ============================================================

function extractClocks(mod: Module): ClockInfo[] {
  const clocks: ClockInfo[] = [];

  for (const port of mod.ports) {
    if (port.annotations.clock == null) continue;

    const frequency = port.annotations.clock;
    const halfPeriod = parseFrequencyToHalfPeriod(frequency);

    clocks.push({
      name: port.name,
      frequency,
      halfPeriod,
    });
  }

  return clocks;
}

/**
 * 周波数文字列を半周期（ns）に変換する
 * "100MHz" → 5, "50MHz" → 10, "1GHz" → 0.5, "10kHz" → 50000
 */
export function parseFrequencyToHalfPeriod(freq: string): number {
  const match = freq.match(/^([\d.]+)\s*(GHz|MHz|kHz|Hz)?/i);
  if (!match) return 5; // デフォルト: 100MHz相当

  const value = parseFloat(match[1]);
  const unit = (match[2] ?? "MHz").toLowerCase();

  let freqHz: number;
  switch (unit) {
    case "ghz":
      freqHz = value * 1e9;
      break;
    case "mhz":
      freqHz = value * 1e6;
      break;
    case "khz":
      freqHz = value * 1e3;
      break;
    case "hz":
      freqHz = value;
      break;
    default:
      freqHz = value * 1e6; // デフォルトMHz
  }

  const periodNs = 1e9 / freqHz;
  return periodNs / 2;
}

// ============================================================
// リセット情報抽出
// ============================================================

function extractResets(mod: Module): ResetInfo[] {
  const resets: ResetInfo[] = [];

  for (const port of mod.ports) {
    if (port.annotations.reset == null) continue;

    const parsed = parseResetString(port.annotations.reset);
    resets.push({
      name: port.name,
      ...parsed,
    });
  }

  return resets;
}

/**
 * リセット文字列をパースする
 * "active_low, async" → { activeLevel: "low", isAsync: true }
 */
export function parseResetString(s: string): { activeLevel: "high" | "low"; isAsync: boolean } {
  const lower = s.toLowerCase();
  const activeLevel = lower.includes("low") ? "low" : "high";
  const isAsync = lower.includes("async");
  return { activeLevel, isAsync };
}

// ============================================================
// レジスタテストシーケンス構築
// ============================================================

function buildRegisterTests(mod: Module, dataWidth: number): RegisterTest[] {
  const tests: RegisterTest[] = [];

  for (const reg of mod.registers) {
    if (reg.annotations.address == null) continue;

    const fields = reg.fields.map((f) => ({
      name: f.name,
      range: f.range,
      access: f.access,
      testValue: generateTestValue(f, dataWidth),
    }));

    tests.push({
      regName: reg.name,
      address: reg.annotations.address,
      fields,
    });
  }

  return tests;
}

/**
 * フィールドのテスト値を生成する
 * RWフィールドにはビット範囲に基づいたテストパターンを生成
 * BigIntを使用して32ビット以上のフィールドにも対応
 */
function generateTestValue(field: RegisterField, dataWidth: number): string {
  const rangeMatch = field.range.match(/\[(\d+)(?::(\d+))?\]/);
  if (!rangeMatch) return `${dataWidth}'hFF`;

  const high = parseInt(rangeMatch[1]);
  const low = rangeMatch[2] != null ? parseInt(rangeMatch[2]) : high;
  const width = high - low + 1;

  if (width === 1) {
    const val = (BigInt(1) << BigInt(low)).toString(16).toUpperCase();
    return `${dataWidth}'h${val}`;
  }

  // 全ビットONのマスク値（BigIntでオーバーフロー回避）
  const mask = ((BigInt(1) << BigInt(width)) - BigInt(1)) << BigInt(low);
  return `${dataWidth}'h${mask.toString(16).toUpperCase()}`;
}

// ============================================================
// 割り込みポート抽出
// ============================================================

function extractInterrupts(mod: Module): InterruptInfo[] {
  const interrupts: InterruptInfo[] = [];
  for (const port of mod.ports) {
    if (port.annotations.interrupt != null) {
      interrupts.push({
        name: port.name,
        description: port.annotations.interrupt,
      });
    }
  }
  return interrupts;
}

// ============================================================
// ユーティリティ
// ============================================================

function findParamValue(mod: Module, name: string, defaultValue: number): number {
  const param = mod.parameters.find(
    (p) => p.name.toUpperCase() === name.toUpperCase()
  );
  if (param?.default_value != null) {
    const val = parseInt(param.default_value);
    if (Number.isFinite(val)) return val;
  }
  return defaultValue;
}
