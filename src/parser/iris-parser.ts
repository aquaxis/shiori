/**
 * 栞（Shiori）IRIS パーサ
 * IRIS言語のソースコードからコメント内の栞アノテーションを抽出し、
 * 共通IR形式に変換する。正規表現ベースの自前実装。
 */

import type {
  ShioriIR,
  Module,
  Port,
  Signal,
  Parameter,
  Register,
  MemoryBlock,
  MemoryAnnotations,
  FunctionBlock,
  EnumDef,
  EnumMember,
  StructDef,
  StructMember,
  FSM,
  Scenario,
  Verification,
  Group,
  ModuleAnnotations,
  FileAnnotations,
  PortAnnotations,
  SignalAnnotations,
  ParamAnnotations,
  RegisterAnnotations,
  FunctionAnnotations,
  Location,
  Instantiation,
  ValueDescription,
} from "../ir/types.js";
import { SHIORI_VERSION } from "../ir/types.js";
import {
  parseAnnotations,
  stripCommentPrefix,
  parseFieldAnnotation,
  parseFsmAnnotation,
  type Annotation,
} from "./annotation.js";

/** コメント情報 */
interface IrisComment {
  text: string;       // コメント本文（プレフィックス除去済み）
  raw: string;        // 元のコメント行
  line: number;       // 1-based 行番号
  kind: "doc" | "file" | "line" | "block"; // コメント種別
  column: number;     // 列位置
  isInline: boolean;  // コード行末のインラインコメントかどうか
}

/** コメントブロック（連続するコメント行のグループ） */
interface CommentBlock {
  comments: IrisComment[];
  annotations: Annotation[];
  startLine: number;
  endLine: number;
}

/** ソース行情報 */
interface SourceLine {
  text: string;
  line: number;       // 1-based
}

/**
 * IRISソースコードをパースし、共通IRを生成する
 */
export function parseIRIS(source: string, filePath: string): ShioriIR {
  const lines = source.split("\n").map((text, i) => ({
    text,
    line: i + 1,
  }));

  // コメントの抽出
  const comments = extractComments(lines);

  // コメントブロックのグループ化
  const commentBlocks = groupComments(comments);

  // ファイルアノテーションの抽出（//! コメントから）
  const fileAnnotations = extractFileAnnotations(comments, commentBlocks);

  // モジュール宣言の解析
  const modules = extractModules(lines, commentBlocks);

  return {
    $schema: "shiori-ir-v1",
    source: {
      file: filePath,
      language: "iris",
      shiori_version: SHIORI_VERSION,
    },
    file_annotations: fileAnnotations,
    modules,
  };
}

// ============================================================
// コメント抽出
// ============================================================

/**
 * ソース行からコメントを抽出する
 */
function extractComments(lines: SourceLine[]): IrisComment[] {
  const comments: IrisComment[] = [];
  let inBlockComment = false;
  let blockCommentStart = 0;
  let blockCommentText = "";

  for (const { text, line } of lines) {
    const trimmed = text.trim();

    // ブロックコメント処理
    if (inBlockComment) {
      const endIdx = text.indexOf("*/");
      if (endIdx >= 0) {
        blockCommentText += "\n" + text.substring(0, endIdx);
        comments.push({
          text: blockCommentText.trim(),
          raw: blockCommentText,
          line: blockCommentStart,
          kind: "block",
          column: 0,
          isInline: false,
        });
        inBlockComment = false;
        blockCommentText = "";
      } else {
        blockCommentText += "\n" + text;
      }
      continue;
    }

    // ブロックコメント開始
    const blockStart = text.indexOf("/*");
    if (blockStart >= 0) {
      const blockEnd = text.indexOf("*/", blockStart + 2);
      if (blockEnd >= 0) {
        // 1行ブロックコメント
        const content = text.substring(blockStart + 2, blockEnd).trim();
        const beforeBlock = text.substring(0, blockStart).trim();
        comments.push({
          text: content,
          raw: text.substring(blockStart, blockEnd + 2),
          line,
          kind: "block",
          column: blockStart,
          isInline: beforeBlock.length > 0,
        });
      } else {
        // 複数行ブロックコメント開始
        inBlockComment = true;
        blockCommentStart = line;
        blockCommentText = text.substring(blockStart + 2);
      }
      continue;
    }

    // コメントの検出（行頭またはインライン）
    const lineCommentIdx = findLineCommentIndex(text);
    if (lineCommentIdx >= 0) {
      const commentRaw = text.substring(lineCommentIdx);
      const commentTrimmed = commentRaw.trim();

      // コメント前にコード（非空白文字）があるかでインラインを判定
      const beforeComment = text.substring(0, lineCommentIdx).trim();
      const isInline = beforeComment.length > 0;

      if (commentTrimmed.startsWith("///")) {
        // ドキュメンテーションコメント (///)
        const content = commentTrimmed.slice(3).trim();
        comments.push({
          text: content,
          raw: commentTrimmed,
          line,
          kind: "doc",
          column: lineCommentIdx,
          isInline,
        });
      } else if (commentTrimmed.startsWith("//!")) {
        // ファイルコメント (//!)
        const content = commentTrimmed.slice(3).trim();
        comments.push({
          text: content,
          raw: commentTrimmed,
          line,
          kind: "file",
          column: lineCommentIdx,
          isInline,
        });
      } else {
        // 通常の行コメント (//)
        const content = commentTrimmed.slice(2).trim();
        comments.push({
          text: content,
          raw: commentTrimmed,
          line,
          kind: "line",
          column: lineCommentIdx,
          isInline,
        });
      }
    }
  }

  return comments;
}

/**
 * 文字列リテラル内でない行コメント位置を見つける
 */
function findLineCommentIndex(line: string): number {
  let inString = false;
  let stringChar = "";

  for (let i = 0; i < line.length - 1; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (inString) {
      if (ch === "\\" ) {
        i++; // エスケープ文字をスキップ
        continue;
      }
      if (ch === stringChar) {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      stringChar = ch;
      continue;
    }

    if (ch === "/" && next === "/") {
      return i;
    }
  }

  return -1;
}

// ============================================================
// コメントブロック化
// ============================================================

function groupComments(comments: IrisComment[]): CommentBlock[] {
  if (comments.length === 0) return [];

  const blocks: CommentBlock[] = [];
  let currentBlock: IrisComment[] = [comments[0]];

  for (let i = 1; i < comments.length; i++) {
    const prev = comments[i - 1];
    const curr = comments[i];

    // 連続する行（かつ同じ種類のコメント、かつ両方が行頭コメント）
    if (
      curr.line <= prev.line + 1 &&
      curr.kind === prev.kind &&
      !prev.isInline &&
      !curr.isInline
    ) {
      currentBlock.push(curr);
    } else {
      blocks.push(createCommentBlock(currentBlock));
      currentBlock = [curr];
    }
  }
  blocks.push(createCommentBlock(currentBlock));

  return blocks;
}

function createCommentBlock(comments: IrisComment[]): CommentBlock {
  const commentLines = comments.map((c) => ({
    text: c.text,
    line: c.line,
  }));
  const annotations = parseAnnotations(commentLines);
  return {
    comments,
    annotations,
    startLine: comments[0].line,
    endLine: comments[comments.length - 1].line,
  };
}

// ============================================================
// ファイルアノテーション抽出
// ============================================================

function extractFileAnnotations(
  comments: IrisComment[],
  blocks: CommentBlock[]
): FileAnnotations {
  const result: FileAnnotations = { file: null, license: null };

  // //! コメントからファイルアノテーションを探す
  const fileComments = comments.filter((c) => c.kind === "file");
  if (fileComments.length > 0) {
    const fileBlock = createCommentBlock(fileComments);
    for (const ann of fileBlock.annotations) {
      if (ann.modifier === "file") result.file = ann.argument;
      if (ann.modifier === "license") result.license = ann.argument;
    }
  }

  return result;
}

// ============================================================
// モジュール抽出
// ============================================================

/**
 * IRISのモジュール宣言を解析する
 * IRISのmod構文: mod <name> #(...) (...) { ... }
 */
function extractModules(
  lines: SourceLine[],
  commentBlocks: CommentBlock[]
): Module[] {
  const modules: Module[] = [];

  // mod宣言を見つける
  const modPattern = /^\s*mod\s+(\w+)/;
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].text.match(modPattern);
    if (!match) continue;

    const moduleName = match[1];
    const moduleLine = lines[i].line;

    // モジュールの終了位置を見つける（波括弧のネスト追跡）
    const moduleEndLine = findModuleEnd(lines, i);

    // モジュール前のコメントブロック
    const preBlock = findPrecedingBlock(commentBlocks, moduleLine);
    const moduleAnnotations = extractModuleAnnotations(preBlock);

    // モジュール内の要素を抽出
    const moduleLines = lines.slice(i, moduleEndLine - lines[0].line + i + 1);
    const inlineMap = buildInlineAnnotationMap(commentBlocks);

    const parameters = extractParameters(moduleLines, inlineMap, commentBlocks);
    const { ports, groups } = extractPortsAndGroups(moduleLines, inlineMap, commentBlocks);
    const signals = extractSignals(moduleLines, inlineMap, commentBlocks);
    const registers = extractRegisters(commentBlocks, moduleLine, moduleEndLine);
    const memories = extractMemories(commentBlocks, moduleLine, moduleEndLine);
    const functions = extractFunctions(commentBlocks, moduleLine, moduleEndLine);
    const enums = extractEnums(moduleLines, inlineMap, commentBlocks);
    const structs = extractStructs(moduleLines, inlineMap, commentBlocks);
    const fsms = extractFSMs(commentBlocks, moduleLine, moduleEndLine);
    const scenarios = extractScenarios(commentBlocks, moduleLine, moduleEndLine);
    const verification = extractVerification(commentBlocks, moduleLine, moduleEndLine);
    const references = extractReferences(commentBlocks, moduleLine, moduleEndLine);
    const todos = extractTodos(commentBlocks, moduleLine, moduleEndLine);

    // protocol アノテーションの抽出（モジュールレベル）
    if (preBlock) {
      for (const ann of preBlock.annotations) {
        if (ann.modifier === "protocol") {
          // グループに属さないプロトコルはモジュールレベルのグループとして追加
          // （既にgroupsに含まれていなければ）
        }
      }
    }

    modules.push({
      name: moduleName,
      annotations: moduleAnnotations,
      parameters,
      ports,
      signals,
      registers,
      memories,
      functions,
      enums,
      structs,
      fsms,
      scenarios,
      verification,
      instantiations: [], // IRIS のインスタンシエーションは将来対応
      groups,
      references,
      todos,
    });
  }

  return modules;
}

/**
 * モジュールの終了行を見つける（波括弧のネスト追跡）
 */
function findModuleEnd(lines: SourceLine[], startIdx: number): number {
  let braceCount = 0;
  let found = false;

  for (let i = startIdx; i < lines.length; i++) {
    const text = lines[i].text;
    for (const ch of text) {
      if (ch === "{") {
        braceCount++;
        found = true;
      } else if (ch === "}") {
        braceCount--;
        if (found && braceCount === 0) {
          return lines[i].line;
        }
      }
    }
  }

  return lines[lines.length - 1].line;
}

// ============================================================
// ユーティリティ
// ============================================================

function findPrecedingBlock(
  blocks: CommentBlock[],
  targetLine: number
): CommentBlock | null {
  let best: CommentBlock | null = null;
  for (const block of blocks) {
    // インラインコメントブロックは「前のブロック」として扱わない
    if (block.comments.length === 1 && block.comments[0].isInline) continue;
    if (block.endLine < targetLine && targetLine - block.endLine <= 2) {
      best = block;
    }
  }
  return best;
}

function buildInlineAnnotationMap(
  blocks: CommentBlock[]
): Map<number, Annotation[]> {
  const map = new Map<number, Annotation[]>();
  for (const block of blocks) {
    if (block.comments.length === 1 && block.annotations.length > 0) {
      const comment = block.comments[0];
      // インラインコメント = コード行末のコメント
      if (comment.isInline) {
        map.set(comment.line, block.annotations);
      }
    }
  }
  return map;
}

// ============================================================
// アノテーション抽出
// ============================================================

function extractModuleAnnotations(
  block: CommentBlock | null
): ModuleAnnotations {
  const result: ModuleAnnotations = {
    module: null,
    brief: null,
    detail: null,
    version: null,
    author: null,
  };
  if (!block) return result;

  for (const ann of block.annotations) {
    switch (ann.modifier) {
      case "module":
        result.module = ann.argument;
        break;
      case "brief":
        result.brief = ann.argument;
        break;
      case "detail":
        result.detail = ann.argument;
        break;
      case "version":
        result.version = ann.argument;
        break;
      case "author":
        result.author = ann.argument;
        break;
    }
  }
  return result;
}

// ============================================================
// パラメータ抽出
// ============================================================

function extractParameters(
  moduleLines: SourceLine[],
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): Parameter[] {
  const params: Parameter[] = [];

  // IRIS パラメータ構文: NAME: TYPE = DEFAULT_VALUE
  // #( ... ) ブロック内のパラメータを探す
  let inParamBlock = false;

  for (const { text, line } of moduleLines) {
    const trimmed = text.trim();

    if (trimmed.includes("#(")) inParamBlock = true;
    if (inParamBlock && trimmed.includes(")(")) inParamBlock = false;
    if (inParamBlock && trimmed.includes(")")) {
      // パラメータブロック終了 - ポートリスト開始の ( がある場合
      if (!trimmed.includes(")(")) {
        // ")" だけの行 or ") {" の行
        if (!trimmed.match(/\w+\s*:/)) {
          inParamBlock = false;
          continue;
        }
      }
    }

    if (!inParamBlock) continue;

    // パラメータ行: NAME: TYPE = VALUE
    const paramMatch = trimmed.match(/^(\w+)\s*:\s*(\w+)\s*(?:=\s*(.+?))?\s*,?\s*(?:\/\/.*)?$/);
    if (!paramMatch) continue;

    const name = paramMatch[1];
    const type = paramMatch[2];
    const defaultVal = paramMatch[3]?.trim() ?? null;

    const annotations: ParamAnnotations = { param: null };

    // インラインアノテーション
    const inlineAnns = inlineMap.get(line) ?? [];
    for (const ann of inlineAnns) {
      if (ann.modifier === "param") annotations.param = ann.argument;
    }

    // プレフィックスアノテーション
    const preBlock = findPrecedingBlock(commentBlocks, line);
    if (preBlock) {
      for (const ann of preBlock.annotations) {
        if (ann.modifier === "param") annotations.param = ann.argument;
      }
    }

    params.push({
      name,
      kind: "parameter",
      type,
      default_value: defaultVal,
      annotations,
      location: { line, column: 0 },
    });
  }

  return params;
}

// ============================================================
// ポートとグループ抽出
// ============================================================

function extractPortsAndGroups(
  moduleLines: SourceLine[],
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): { ports: Port[]; groups: Group[] } {
  const ports: Port[] = [];
  const groups: Group[] = [];

  // グループ範囲の追跡
  interface GroupRange { name: string; startLine: number; endLine: number }
  const groupRanges: GroupRange[] = [];
  let openGroup: { name: string; startLine: number } | null = null;
  const groupProtocol: Map<string, string | null> = new Map();
  const groupInterface: Map<string, string | null> = new Map();
  const groupOffset: Map<string, string | null> = new Map();

  // コメントブロックからグループ情報を収集
  for (const block of commentBlocks) {
    for (const ann of block.annotations) {
      if (ann.modifier === "group") {
        openGroup = { name: ann.argument, startLine: block.startLine };
        groupProtocol.set(ann.argument, null);
        groupInterface.set(ann.argument, null);
        groupOffset.set(ann.argument, null);
      } else if (ann.modifier === "endgroup" && openGroup) {
        groupRanges.push({
          name: openGroup.name,
          startLine: openGroup.startLine,
          endLine: block.startLine,
        });
        openGroup = null;
      } else if (ann.modifier === "protocol" && openGroup) {
        groupProtocol.set(openGroup.name, ann.argument);
      } else if (ann.modifier === "interface" && openGroup) {
        groupInterface.set(openGroup.name, ann.argument);
      } else if (ann.modifier === "offset" && openGroup) {
        groupOffset.set(openGroup.name, ann.argument);
      }
    }
  }

  // IRIS ポート構文: in/out NAME: TYPE
  let inPortBlock = false;
  let parenCount = 0;
  let passedParams = false;

  for (const { text, line } of moduleLines) {
    const trimmed = text.trim();

    // mod ... #(params)(ports) { ... } のポート部分を見つける
    // #( でパラメータ開始
    if (trimmed.includes("#(")) {
      passedParams = false;
    }

    // パラメータブロック後のポート開始を検出
    for (const ch of text) {
      if (ch === "(") {
        parenCount++;
        if (passedParams && parenCount === 1) {
          inPortBlock = true;
        }
      } else if (ch === ")") {
        parenCount--;
        if (parenCount === 0 && !passedParams) {
          passedParams = true; // パラメータブロック終了
        } else if (parenCount === 0 && inPortBlock) {
          inPortBlock = false;
        }
      }
    }

    // #( がない場合、最初の ( がポート開始
    if (!passedParams && !trimmed.includes("#(") && trimmed.match(/^mod\s+\w+\s*\(/)) {
      passedParams = true;
      inPortBlock = true;
    }

    if (!inPortBlock) continue;

    // IRIS ポート行: in/out NAME: TYPE
    const portMatch = trimmed.match(/^(in|out|inout)\s+(\w+)\s*:\s*(.+?)\s*,?\s*(?:\/\/.*)?$/);
    if (!portMatch) continue;

    const dirStr = portMatch[1];
    const direction: "input" | "output" | "inout" =
      dirStr === "out" ? "output" : dirStr === "inout" ? "inout" : "input";
    const name = portMatch[2];
    const typeStr = portMatch[3].replace(/,\s*$/, "").trim();

    // 型からビット幅を抽出
    const { type, width, widthExpr } = parseIrisType(typeStr);

    // グループの判定
    const group = findGroupForLine(line, groupRanges);

    // アノテーション
    const portAnnotations: PortAnnotations = {
      port: null,
      clock: null,
      reset: null,
      domain: null,
      cdc: null,
      interrupt: null,
      values: [],
    };

    const inlineAnns = inlineMap.get(line) ?? [];
    const preBlock = findPrecedingBlock(commentBlocks, line);
    for (const ann of [...(preBlock?.annotations ?? []), ...inlineAnns]) {
      switch (ann.modifier) {
        case "port":
          portAnnotations.port = ann.argument;
          break;
        case "clock":
          portAnnotations.clock = ann.argument;
          break;
        case "reset":
          portAnnotations.reset = ann.argument;
          break;
        case "domain":
          portAnnotations.domain = ann.argument;
          break;
        case "cdc":
          portAnnotations.cdc = ann.argument;
          break;
        case "interrupt":
          portAnnotations.interrupt = ann.argument;
          break;
        case "value": {
          const vd = parseValueAnnotation(ann.argument);
          if (vd) portAnnotations.values.push(vd);
          break;
        }
      }
    }

    ports.push({
      name,
      direction,
      type,
      width,
      width_expr: widthExpr,
      group,
      annotations: portAnnotations,
      location: { line, column: 0 },
    });
  }

  // グループ情報の構築
  for (const range of groupRanges) {
    const members = ports
      .filter((p) => p.group === range.name)
      .map((p) => p.name);
    groups.push({
      name: range.name,
      members,
      annotations: {
        protocol: groupProtocol.get(range.name) ?? null,
        interface: groupInterface.get(range.name) ?? null,
        offset: groupOffset.get(range.name) ?? null,
      },
    });
  }

  return { ports, groups };
}

/**
 * IRIS型文字列をパースする
 * 例: bit<8>, bit<ADDR_WIDTH>, clock, reset, bit
 */
function parseIrisType(typeStr: string): {
  type: string;
  width: string | null;
  widthExpr: string | null;
} {
  // bit<N> or bit<EXPR>
  const bitMatch = typeStr.match(/^(\w+)<(.+)>$/);
  if (bitMatch) {
    const type = bitMatch[1];
    const widthParam = bitMatch[2];

    // 数値の場合はビット幅として返す
    const numMatch = widthParam.match(/^\d+$/);
    if (numMatch) {
      return { type, width: widthParam, widthExpr: null };
    }
    // パラメータ式の場合
    return { type, width: null, widthExpr: widthParam };
  }

  // 基本型（ビット幅なし）
  return { type: typeStr, width: null, widthExpr: null };
}

function findGroupForLine(
  line: number,
  groupRanges: { name: string; startLine: number; endLine: number }[]
): string | null {
  for (const range of groupRanges) {
    if (line > range.startLine && line < range.endLine) {
      return range.name;
    }
  }
  return null;
}

// ============================================================
// 信号抽出
// ============================================================

function extractSignals(
  moduleLines: SourceLine[],
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): Signal[] {
  const signals: Signal[] = [];

  // IRIS信号宣言: let NAME: TYPE;
  for (const { text, line } of moduleLines) {
    const trimmed = text.trim();
    const sigMatch = trimmed.match(/^let\s+(\w+)\s*:\s*(.+?)\s*;/);
    if (!sigMatch) continue;

    const name = sigMatch[1];
    const typeStr = sigMatch[2];
    const { type, width, widthExpr } = parseIrisType(typeStr);

    const annotations: SignalAnnotations = {
      signal: null,
      width: null,
      range: null,
      default: null,
      domain: null,
      cdc: null,
      values: [],
    };

    const inlineAnns = inlineMap.get(line) ?? [];
    const preBlock = findPrecedingBlock(commentBlocks, line);
    for (const ann of [...(preBlock?.annotations ?? []), ...inlineAnns]) {
      switch (ann.modifier) {
        case "signal":
          annotations.signal = ann.argument;
          break;
        case "width":
          annotations.width = ann.argument;
          break;
        case "range":
          annotations.range = ann.argument;
          break;
        case "default":
          annotations.default = ann.argument;
          break;
        case "domain":
          annotations.domain = ann.argument;
          break;
        case "cdc":
          annotations.cdc = ann.argument;
          break;
        case "value": {
          const vd = parseValueAnnotation(ann.argument);
          if (vd) annotations.values.push(vd);
          break;
        }
      }
    }

    signals.push({
      name,
      type,
      width,
      width_expr: widthExpr,
      annotations,
      location: { line, column: 0 },
    });
  }

  return signals;
}

// ============================================================
// レジスタ抽出
// ============================================================

function extractRegisters(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): Register[] {
  const registers: Register[] = [];

  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;

    let currentReg: Register | null = null;
    let lastField: { range: string; name: string; access: string; description: string; values: ValueDescription[] } | null = null;

    for (const ann of block.annotations) {
      if (ann.modifier === "register") {
        if (lastField && currentReg) currentReg.fields.push(lastField);
        lastField = null;
        if (currentReg) registers.push(currentReg);
        currentReg = {
          name: ann.argument,
          annotations: { register: ann.argument, address: null },
          fields: [],
          bound_signal: null,
          location: { line: ann.line, column: 0 },
        };
      } else if (currentReg) {
        if (ann.modifier === "address") {
          currentReg.annotations.address = ann.argument;
        } else if (ann.modifier === "field") {
          if (lastField) currentReg.fields.push(lastField);
          const parsed = parseFieldAnnotation(ann.argument);
          lastField = parsed ? { ...parsed, values: [] } : null;
        } else if (ann.modifier === "value" && lastField) {
          const vd = parseValueAnnotation(ann.argument);
          if (vd) lastField.values.push(vd);
        }
      }
    }

    if (lastField && currentReg) currentReg.fields.push(lastField);
    if (currentReg) registers.push(currentReg);
  }

  return registers;
}

// ============================================================
// 機能ブロック抽出
// ============================================================

function extractFunctions(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): FunctionBlock[] {
  const functions: FunctionBlock[] = [];

  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;

    const hasFunction = block.annotations.some((a) => a.modifier === "function");
    if (!hasFunction) continue;

    const annotations: FunctionAnnotations = {
      function: null,
      behavior: null,
      timing: null,
      latency: null,
      throughput: null,
      reset_domain: null,
    };

    for (const ann of block.annotations) {
      switch (ann.modifier) {
        case "function":
          annotations.function = ann.argument;
          break;
        case "behavior":
          annotations.behavior = ann.argument;
          break;
        case "timing":
          annotations.timing = ann.argument;
          break;
        case "latency":
          annotations.latency = ann.argument;
          break;
        case "throughput":
          annotations.throughput = ann.argument;
          break;
        case "reset_domain":
          annotations.reset_domain = ann.argument;
          break;
      }
    }

    functions.push({
      annotations,
      bound_block: null,
      location: { line: block.startLine, column: 0 },
    });
  }

  return functions;
}

// ============================================================
// 列挙型抽出
// ============================================================

function extractEnums(
  moduleLines: SourceLine[],
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): EnumDef[] {
  const enums: EnumDef[] = [];

  // IRIS enum構文: enum NAME: TYPE { MEMBERS }
  for (let i = 0; i < moduleLines.length; i++) {
    const { text, line } = moduleLines[i];
    const trimmed = text.trim();
    const enumMatch = trimmed.match(/^enum\s+(\w+)/);
    if (!enumMatch) continue;

    const enumName = enumMatch[1];
    const preBlock = findPrecedingBlock(commentBlocks, line);
    const enumAnnotation = preBlock?.annotations.find((a) => a.modifier === "enum");

    // メンバーの抽出（波括弧内）
    const members: EnumMember[] = [];
    let braceCount = 0;
    let foundBrace = false;

    for (let j = i; j < moduleLines.length; j++) {
      const memberText = moduleLines[j].text;
      const memberLine = moduleLines[j].line;

      for (const ch of memberText) {
        if (ch === "{") { braceCount++; foundBrace = true; }
        if (ch === "}") braceCount--;
      }

      if (foundBrace && j > i) {
        // メンバー行: NAME = VALUE, or NAME,
        const memberMatch = memberText.trim().match(/^(\w+)\s*(?:=\s*([^,}]+))?\s*,?/);
        if (memberMatch && memberMatch[1] !== "}") {
          const memberInlineAnns = inlineMap.get(memberLine) ?? [];
          const memberAnn = memberInlineAnns.find((a) => a.modifier === "member");

          members.push({
            name: memberMatch[1],
            value: memberMatch[2]?.trim() ?? null,
            annotations: { member: memberAnn?.argument ?? null },
          });
        }
      }

      if (foundBrace && braceCount === 0) break;
    }

    enums.push({
      name: enumName,
      annotations: { enum: enumAnnotation?.argument ?? null },
      members,
    });
  }

  return enums;
}

// ============================================================
// 構造体抽出
// ============================================================

function extractStructs(
  moduleLines: SourceLine[],
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): StructDef[] {
  const structs: StructDef[] = [];

  // IRIS struct構文: struct NAME { MEMBERS }
  for (let i = 0; i < moduleLines.length; i++) {
    const { text, line } = moduleLines[i];
    const trimmed = text.trim();
    const structMatch = trimmed.match(/^struct\s+(\w+)/);
    if (!structMatch) continue;

    const structName = structMatch[1];
    const preBlock = findPrecedingBlock(commentBlocks, line);
    const structAnnotation = preBlock?.annotations.find((a) => a.modifier === "struct");

    const members: StructMember[] = [];
    let braceCount = 0;
    let foundBrace = false;

    for (let j = i; j < moduleLines.length; j++) {
      const memberText = moduleLines[j].text;
      const memberLine = moduleLines[j].line;

      for (const ch of memberText) {
        if (ch === "{") { braceCount++; foundBrace = true; }
        if (ch === "}") braceCount--;
      }

      if (foundBrace && j > i) {
        // メンバー行: NAME: TYPE,
        const memberMatch = memberText.trim().match(/^(\w+)\s*:\s*(.+?)\s*[,;]?$/);
        if (memberMatch && memberMatch[1] !== "}") {
          const memberType = memberMatch[2].replace(/,\s*$/, "").trim();
          const { type, width } = parseIrisType(memberType);

          const memberInlineAnns = inlineMap.get(memberLine) ?? [];
          const memberAnn = memberInlineAnns.find((a) => a.modifier === "member");

          members.push({
            name: memberMatch[1],
            type,
            width,
            annotations: { member: memberAnn?.argument ?? null },
          });
        }
      }

      if (foundBrace && braceCount === 0) break;
    }

    structs.push({
      name: structName,
      annotations: { struct: structAnnotation?.argument ?? null },
      members,
    });
  }

  return structs;
}

// ============================================================
// メモリブロック抽出
// ============================================================

function extractMemories(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): MemoryBlock[] {
  const memories: MemoryBlock[] = [];

  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;

    let currentMem: MemoryBlock | null = null;

    for (const ann of block.annotations) {
      if (ann.modifier === "memory") {
        if (currentMem) memories.push(currentMem);
        currentMem = {
          name: ann.argument,
          annotations: {
            memory: ann.argument,
            address: null,
            size: null,
            depth: null,
            width: null,
            addr_unit: null,
            access: null,
            endian: null,
            domain: null,
          },
          bound_signal: null,
          location: { line: ann.line, column: 0 },
        };
      } else if (currentMem) {
        if (ann.modifier === "address") currentMem.annotations.address = ann.argument;
        else if (ann.modifier === "size") currentMem.annotations.size = ann.argument;
        else if (ann.modifier === "depth") currentMem.annotations.depth = ann.argument;
        else if (ann.modifier === "width") currentMem.annotations.width = ann.argument;
        else if (ann.modifier === "addr_unit") currentMem.annotations.addr_unit = ann.argument;
        else if (ann.modifier === "access") currentMem.annotations.access = ann.argument;
        else if (ann.modifier === "endian") currentMem.annotations.endian = ann.argument;
        else if (ann.modifier === "domain") currentMem.annotations.domain = ann.argument;
      }
    }

    if (currentMem) memories.push(currentMem);
  }

  return memories;
}

// ============================================================
// FSM・シナリオ・検証・参照・TODO
// ============================================================

function extractFSMs(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): FSM[] {
  const fsms: FSM[] = [];
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      if (ann.modifier === "fsm") {
        const parsed = parseFsmAnnotation(ann.argument);
        if (parsed) {
          fsms.push({
            name: `fsm_${fsms.length}`,
            states: parsed.states,
            initial_state: parsed.initialState,
            annotations: { fsm: ann.argument },
            location: { line: ann.line, column: 0 },
          });
        }
      }
    }
  }
  return fsms;
}

function extractScenarios(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): Scenario[] {
  const scenarios: Scenario[] = [];
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      if (ann.modifier === "scenario") {
        scenarios.push({
          name: ann.argument,
          description: ann.argument,
          steps: ann.argument,
        });
      }
    }
  }
  return scenarios;
}

function extractVerification(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): Verification {
  const verification: Verification = {
    testbench: null,
    expects: [],
    asserts: [],
    coverages: [],
    constraints: [],
  };
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      switch (ann.modifier) {
        case "testbench": verification.testbench = ann.argument; break;
        case "expect": verification.expects.push(ann.argument); break;
        case "assert": verification.asserts.push(ann.argument); break;
        case "coverage": verification.coverages.push(ann.argument); break;
        case "constraint": verification.constraints.push(ann.argument); break;
      }
    }
  }
  return verification;
}

function extractReferences(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): string[] {
  const refs: string[] = [];
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      if (ann.modifier === "ref" || ann.modifier === "see") refs.push(ann.argument);
    }
  }
  return refs;
}

function extractTodos(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): string[] {
  const todos: string[] = [];
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      if (ann.modifier === "todo") todos.push(ann.argument);
    }
  }
  return todos;
}

// ============================================================
// @value パース
// ============================================================

/**
 * @valueアノテーションの引数をパースする
 * 形式: @value <value_expr> <description>
 */
function parseValueAnnotation(argument: string): ValueDescription | null {
  const match = argument.match(/^(\S+)\s+(.+)$/);
  if (!match) return null;
  return {
    value: match[1],
    description: match[2].trim(),
  };
}
