/**
 * 栞（Shiori）妥当性確認エンジン
 * 共通IRに対してアノテーションとソースコードの整合性をチェックする
 */

import type {
  ShioriIR,
  Module,
  Port,
  Signal,
  Register,
  RegisterField,
  MemoryBlock,
  Location,
} from "../ir/types.js";
import { KNOWN_MODIFIERS } from "../parser/annotation.js";

// ============================================================
// 型定義
// ============================================================

export interface ValidationIssue {
  rule: string;
  severity: "error" | "warning" | "info";
  message: string;
  location?: Location;
  module?: string;
  element?: string;
}

export interface ValidationResult {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  info: ValidationIssue[];
}

// ============================================================
// メインエントリポイント
// ============================================================

/**
 * 共通IRに対して妥当性確認を実行する
 */
export function validate(ir: ShioriIR): ValidationResult {
  const issues: ValidationIssue[] = [];

  for (const mod of ir.modules) {
    issues.push(...checkWidthConsistency(mod));
    issues.push(...checkRangeConsistency(mod));
    issues.push(...checkPortDirection(mod));
    issues.push(...checkAddressOverlap(mod));
    issues.push(...checkFieldOverlap(mod));
    issues.push(...checkAddressAlignment(mod));
    issues.push(...checkMissingAnnotations(mod));
    issues.push(...checkCdcConsistency(mod));
    issues.push(...checkMemoryAddressOverlap(mod));
  }

  return categorize(issues);
}

/**
 * IRに含まれるアノテーション修飾子のうち未知のものを検出する
 * （パーサ段階の生アノテーション情報が必要なため、別APIとして提供）
 */
export function validateAnnotations(
  annotations: { modifier: string; line: number }[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const ann of annotations) {
    if (!KNOWN_MODIFIERS.has(ann.modifier)) {
      issues.push({
        rule: "unknown-annotation",
        severity: "warning",
        message: `未知の修飾子 @${ann.modifier} が使用されています`,
        location: { line: ann.line, column: 0 },
      });
    }
  }
  return issues;
}

// ============================================================
// チェック1: ビット幅整合性
// ============================================================

function checkWidthConsistency(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const sig of mod.signals) {
    if (sig.annotations.width == null || sig.width == null) continue;

    const annotatedWidth = parseNumber(sig.annotations.width);
    const parsedWidth = parseNumber(sig.width);

    // パラメータ式（数値に変換不可）はスキップ
    if (annotatedWidth == null || parsedWidth == null) continue;

    if (annotatedWidth !== parsedWidth) {
      issues.push({
        rule: "width-mismatch",
        severity: "error",
        message: `信号 ${sig.name} のビット幅が不一致: @width ${sig.annotations.width} vs 実装 ${sig.width}`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック2: 値範囲整合性
// ============================================================

function checkRangeConsistency(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const sig of mod.signals) {
    if (sig.annotations.range == null) continue;

    const range = parseRange(sig.annotations.range);
    if (!range) {
      issues.push({
        rule: "malformed-range",
        severity: "error",
        message: `信号 ${sig.name} の@range "${sig.annotations.range}" の形式が不正です（期待: "min..max"）`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
      continue;
    }

    // ビット幅から最大値を算出
    const width = sig.width != null ? parseNumber(sig.width) : null;
    if (width == null) continue;

    const maxValue = Math.pow(2, width) - 1;

    if (range.max > maxValue) {
      issues.push({
        rule: "range-exceeds-width",
        severity: "error",
        message: `信号 ${sig.name} の@range上限 ${range.max} がビット幅 ${width} の最大値 ${maxValue} を超えています`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
    }

    if (range.min < 0) {
      issues.push({
        rule: "range-exceeds-width",
        severity: "error",
        message: `信号 ${sig.name} の@range下限 ${range.min} が負の値です（符号なし信号の場合）`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック3: ポート方向整合性
// ============================================================

function checkPortDirection(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const port of mod.ports) {
    // @clockポートはinputであるべき
    if (port.annotations.clock != null && port.direction !== "input") {
      issues.push({
        rule: "port-direction",
        severity: "error",
        message: `クロックポート ${port.name} の方向が ${port.direction} ですが、input であるべきです`,
        location: port.location,
        module: mod.name,
        element: port.name,
      });
    }

    // @resetポートはinputであるべき
    if (port.annotations.reset != null && port.direction !== "input") {
      issues.push({
        rule: "port-direction",
        severity: "error",
        message: `リセットポート ${port.name} の方向が ${port.direction} ですが、input であるべきです`,
        location: port.location,
        module: mod.name,
        element: port.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック4: レジスタアドレス重複
// ============================================================

function checkAddressOverlap(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const addressMap = new Map<number, Register>();

  for (const reg of mod.registers) {
    if (reg.annotations.address == null) continue;

    const addr = parseHexOrDecimal(reg.annotations.address);
    if (addr == null) continue;

    const existing = addressMap.get(addr);
    if (existing) {
      issues.push({
        rule: "address-overlap",
        severity: "error",
        message: `レジスタ ${reg.name} のアドレス ${reg.annotations.address} がレジスタ ${existing.name} と重複しています`,
        location: reg.location,
        module: mod.name,
        element: reg.name,
      });
    } else {
      addressMap.set(addr, reg);
    }
  }

  return issues;
}

// ============================================================
// チェック5: レジスタフィールド重複
// ============================================================

function checkFieldOverlap(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const reg of mod.registers) {
    if (reg.fields.length === 0) continue;

    // 各フィールドのビット範囲を取得
    const fieldRanges: { field: RegisterField; high: number; low: number }[] = [];

    for (const field of reg.fields) {
      const bits = parseFieldRange(field.range);
      if (!bits) {
        issues.push({
          rule: "malformed-field",
          severity: "error",
          message: `レジスタ ${reg.name} のフィールド ${field.name} の範囲 "${field.range}" の形式が不正です（期待: "[high:low]" or "[bit]"）`,
          location: reg.location,
          module: mod.name,
          element: `${reg.name}.${field.name}`,
        });
        continue;
      }
      fieldRanges.push({ field, high: bits.high, low: bits.low });
    }

    // 全ペアの重複チェック
    for (let i = 0; i < fieldRanges.length; i++) {
      for (let j = i + 1; j < fieldRanges.length; j++) {
        const a = fieldRanges[i];
        const b = fieldRanges[j];

        if (a.low <= b.high && b.low <= a.high) {
          issues.push({
            rule: "field-overlap",
            severity: "error",
            message: `レジスタ ${reg.name} のフィールド ${a.field.name} ${a.field.range} と ${b.field.name} ${b.field.range} のビット範囲が重複しています`,
            location: reg.location,
            module: mod.name,
            element: `${reg.name}.${a.field.name}`,
          });
        }
      }
    }
  }

  return issues;
}

// ============================================================
// チェック6: レジスタアドレスアライメント
// ============================================================

function checkAddressAlignment(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const reg of mod.registers) {
    if (reg.annotations.address == null) continue;

    const addr = parseHexOrDecimal(reg.annotations.address);
    if (addr == null) continue;

    // 4バイト境界（32bitバス想定）
    if (addr % 4 !== 0) {
      issues.push({
        rule: "address-alignment",
        severity: "warning",
        message: `レジスタ ${reg.name} のアドレス ${reg.annotations.address} が4バイト境界にアラインされていません`,
        location: reg.location,
        module: mod.name,
        element: reg.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック7: 未記述信号検出
// ============================================================

function checkMissingAnnotations(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  for (const port of mod.ports) {
    if (
      port.annotations.port == null &&
      port.annotations.clock == null &&
      port.annotations.reset == null
    ) {
      issues.push({
        rule: "missing-annotation",
        severity: "warning",
        message: `ポート ${port.name} にアノテーションがありません`,
        location: port.location,
        module: mod.name,
        element: port.name,
      });
    }
  }

  for (const sig of mod.signals) {
    if (sig.annotations.signal == null) {
      issues.push({
        rule: "missing-annotation",
        severity: "warning",
        message: `信号 ${sig.name} にアノテーションがありません`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック8: CDC整合性
// ============================================================

function checkCdcConsistency(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // CDCアノテーションのあるポート/信号にドメイン指定があるか確認
  for (const port of mod.ports) {
    if (port.annotations.cdc != null && port.annotations.domain == null) {
      issues.push({
        rule: "cdc-missing-domain",
        severity: "warning",
        message: `ポート ${port.name} に@cdcが指定されていますが、@domainが未指定です`,
        location: port.location,
        module: mod.name,
        element: port.name,
      });
    }
  }

  for (const sig of mod.signals) {
    if (sig.annotations.cdc != null && sig.annotations.domain == null) {
      issues.push({
        rule: "cdc-missing-domain",
        severity: "warning",
        message: `信号 ${sig.name} に@cdcが指定されていますが、@domainが未指定です`,
        location: sig.location,
        module: mod.name,
        element: sig.name,
      });
    }
  }

  return issues;
}

// ============================================================
// チェック9: メモリアドレス重複
// ============================================================

function checkMemoryAddressOverlap(mod: Module): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const addressMap = new Map<number, MemoryBlock>();

  for (const mem of mod.memories ?? []) {
    if (mem.annotations.address == null) continue;

    const addr = parseHexOrDecimal(mem.annotations.address);
    if (addr == null) continue;

    const existing = addressMap.get(addr);
    if (existing) {
      issues.push({
        rule: "memory-address-overlap",
        severity: "error",
        message: `メモリ ${mem.name} のアドレス ${mem.annotations.address} がメモリ ${existing.name} と重複しています`,
        location: mem.location,
        module: mod.name,
        element: mem.name,
      });
    } else {
      addressMap.set(addr, mem);
    }
  }

  return issues;
}

// ============================================================
// レポート出力
// ============================================================

/**
 * 検証結果を人間可読なテキストレポートに変換する
 */
export function formatReport(result: ValidationResult): string {
  const lines: string[] = [];

  const total = result.errors.length + result.warnings.length + result.info.length;

  if (total === 0) {
    lines.push("検証完了: 問題は検出されませんでした。");
    return lines.join("\n");
  }

  lines.push(`検証完了: ${result.errors.length} エラー, ${result.warnings.length} 警告, ${result.info.length} 情報`);
  lines.push("");

  if (result.errors.length > 0) {
    lines.push("=== エラー ===");
    for (const issue of result.errors) {
      lines.push(formatIssue(issue));
    }
    lines.push("");
  }

  if (result.warnings.length > 0) {
    lines.push("=== 警告 ===");
    for (const issue of result.warnings) {
      lines.push(formatIssue(issue));
    }
    lines.push("");
  }

  if (result.info.length > 0) {
    lines.push("=== 情報 ===");
    for (const issue of result.info) {
      lines.push(formatIssue(issue));
    }
    lines.push("");
  }

  return lines.join("\n");
}

function formatIssue(issue: ValidationIssue): string {
  const loc = issue.location ? `:${issue.location.line}:${issue.location.column}` : "";
  const mod = issue.module ? `[${issue.module}]` : "";
  return `  ${mod}${loc} ${issue.rule}: ${issue.message}`;
}

// ============================================================
// ユーティリティ
// ============================================================

function categorize(issues: ValidationIssue[]): ValidationResult {
  return {
    errors: issues.filter((i) => i.severity === "error"),
    warnings: issues.filter((i) => i.severity === "warning"),
    info: issues.filter((i) => i.severity === "info"),
  };
}

function parseNumber(s: string): number | null {
  const trimmed = s.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function parseHexOrDecimal(s: string): number | null {
  const trimmed = s.trim();
  if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) {
    const n = parseInt(trimmed, 16);
    return Number.isFinite(n) ? n : null;
  }
  return parseNumber(trimmed);
}

/**
 * @range "0..255" をパースする
 */
function parseRange(s: string): { min: number; max: number } | null {
  const match = s.match(/^(-?\d+)\.\.(-?\d+)$/);
  if (!match) return null;
  const min = parseInt(match[1]);
  const max = parseInt(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

/**
 * @field のレンジ "[7:0]" や "[0]" をパースする
 */
function parseFieldRange(s: string): { high: number; low: number } | null {
  // [high:low] 形式
  const rangeMatch = s.match(/\[(\d+):(\d+)\]/);
  if (rangeMatch) {
    return { high: parseInt(rangeMatch[1]), low: parseInt(rangeMatch[2]) };
  }
  // [bit] 形式（単一ビット）
  const singleMatch = s.match(/\[(\d+)\]/);
  if (singleMatch) {
    const bit = parseInt(singleMatch[1]);
    return { high: bit, low: bit };
  }
  return null;
}
