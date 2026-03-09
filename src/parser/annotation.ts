/**
 * 栞（Shiori）@修飾子パーサ（共通）
 * コメントテキストから@修飾子を抽出する
 */

export interface Annotation {
  modifier: string;
  argument: string;
  line: number;
}

/** 既知の修飾子一覧 */
export const KNOWN_MODIFIERS = new Set([
  // モジュール・ファイル記述
  "module", "brief", "detail", "version", "author", "file", "license",
  // ポート・信号記述
  "port", "signal", "width", "range", "default", "clock", "reset", "param",
  // 型定義
  "enum", "struct", "member",
  // 機能・動作記述
  "function", "behavior", "timing", "latency", "throughput",
  "domain", "protocol", "fsm", "scenario",
  // レジスタ記述
  "register", "address", "field", "access",
  // 検証関連
  "testbench", "expect", "assert", "coverage", "constraint",
  // 構造化
  "group", "endgroup", "ref", "see", "todo",
  // メモリマップ拡充
  "memory", "size", "depth", "offset", "endian", "addr_unit",
  // システム統合
  "interface", "cdc", "interrupt", "reset_domain",
  // 値動作記述
  "value",
]);

/**
 * 1行のテキストから複数の@修飾子を分割する
 * KNOWN_MODIFIERSをバウンダリとして「 @known_modifier」パターンで分割
 * @param text コメントテキスト（コメントプレフィックス除去済み）
 * @param line 行番号
 */
function splitMultiAnnotations(
  text: string,
  line: number
): { text: string; line: number }[] {
  const trimmed = text.trim();
  if (!trimmed.startsWith("@")) return [{ text: trimmed, line }];

  // KNOWN_MODIFIERSに基づく分割正規表現を構築
  // " @modifier_name" の後にスペースまたは行末が続くパターン
  const modifiers = [...KNOWN_MODIFIERS].sort((a, b) => b.length - a.length); // 長い名前を優先
  const modPattern = new RegExp(
    `\\s(@(?:${modifiers.join("|")})(?=\\s|$))`,
    "g"
  );

  // 分割位置を検出
  const parts: { text: string; line: number }[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = modPattern.exec(trimmed)) !== null) {
    // マッチ位置の前までを前のアノテーションのテキストとして切り出す
    const beforeText = trimmed.substring(lastIndex, match.index).trim();
    if (beforeText) {
      parts.push({ text: beforeText, line });
    }
    lastIndex = match.index + match[0].length - match[1].length; // @の位置から
  }

  // 最後の部分
  const remaining = trimmed.substring(lastIndex).trim();
  if (remaining) {
    parts.push({ text: remaining, line });
  }

  return parts.length > 0 ? parts : [{ text: trimmed, line }];
}

/**
 * コメントテキストの配列から@修飾子を解析する
 * @param commentLines コメント行の配列（コメントプレフィックス除去済み）
 * @param startLine ソースコード上の開始行番号（1-based）
 */
export function parseAnnotations(
  commentLines: { text: string; line: number }[]
): Annotation[] {
  const annotations: Annotation[] = [];
  const annotationPattern = /^@([a-zA-Z_]+)(?:\s+(.*))?$/;

  let currentAnnotation: Annotation | null = null;

  // 1行複数修飾子の分割を適用
  const expandedLines: { text: string; line: number }[] = [];
  for (const cl of commentLines) {
    expandedLines.push(...splitMultiAnnotations(cl.text, cl.line));
  }

  for (const { text, line } of expandedLines) {
    const trimmed = text.trim();
    const match = trimmed.match(annotationPattern);

    if (match) {
      // 前のアノテーションを保存
      if (currentAnnotation) {
        annotations.push(currentAnnotation);
      }
      currentAnnotation = {
        modifier: match[1],
        argument: match[2]?.trim() ?? "",
        line,
      };
    } else if (currentAnnotation && currentAnnotation.modifier === "detail" && trimmed.length > 0) {
      // @detailの継続行
      currentAnnotation.argument += "\n" + trimmed;
    } else {
      // アノテーション以外の行 → 前のアノテーションを確定
      if (currentAnnotation) {
        annotations.push(currentAnnotation);
        currentAnnotation = null;
      }
    }
  }

  // 最後のアノテーションを保存
  if (currentAnnotation) {
    annotations.push(currentAnnotation);
  }

  return annotations;
}

/**
 * コメント文字列からコメントプレフィックスを除去する
 * @param comment コメント文字列（"// ..." や "/// ..." など）
 */
export function stripCommentPrefix(comment: string): string {
  // /// (IRIS doc comment)
  if (comment.startsWith("///")) return comment.slice(3).trim();
  // //! (IRIS file comment)
  if (comment.startsWith("//!")) return comment.slice(3).trim();
  // // (line comment)
  if (comment.startsWith("//")) return comment.slice(2).trim();
  // /* ... */ (block comment)
  if (comment.startsWith("/*") && comment.endsWith("*/")) {
    return comment.slice(2, -2).trim();
  }
  return comment.trim();
}

/**
 * @fieldアノテーションの引数をパースする
 * 形式: @field <range> <name> <access> <description>
 * 例: @field [7:0] DATA RW 読み書き可能
 */
export function parseFieldAnnotation(
  argument: string
): { range: string; name: string; access: string; description: string } | null {
  const match = argument.match(
    /^\[(\d+(?::\d+)?)\]\s+(\w+)\s+(RW|RO|WO|W1C|W1S|RC|RS)\s+(.+)$/
  );
  if (!match) return null;
  return {
    range: `[${match[1]}]`,
    name: match[2],
    access: match[3],
    description: match[4].trim(),
  };
}

/**
 * @resetアノテーションの引数をパースする
 * 形式: @reset <type>, <sync>
 * 例: @reset active_low, async
 */
export function parseResetAnnotation(
  argument: string
): { type: string; sync: string } | null {
  const match = argument.match(/^(active_high|active_low)\s*,\s*(sync|async)$/);
  if (!match) return null;
  return { type: match[1], sync: match[2] };
}

/**
 * @fsmアノテーションの引数をパースする
 * 形式: @fsm states: STATE1, STATE2, ...; init: STATE
 */
export function parseFsmAnnotation(
  argument: string
): { states: string[]; initialState: string } | null {
  const match = argument.match(
    /states:\s*([^;]+);\s*init:\s*(\w+)/
  );
  if (!match) return null;
  const states = match[1].split(",").map((s) => s.trim());
  return { states, initialState: match[2].trim() };
}
