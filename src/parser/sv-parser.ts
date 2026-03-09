/**
 * 栞（Shiori）SystemVerilog パーサ
 * web-tree-sitter + tree-sitter-systemverilog.wasm を使用して
 * SystemVerilogソースコードから栞アノテーションを抽出し、共通IR形式に変換する
 */

import { Parser, Language, type Node } from "web-tree-sitter";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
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
  parseResetAnnotation,
  parseFsmAnnotation,
  type Annotation,
} from "./annotation.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WASM_PATH = join(__dirname, "wasm", "tree-sitter-systemverilog.wasm");

/** tree-sitterパーサのシングルトン初期化 */
let parserPromise: Promise<Parser> | null = null;

async function getParser(): Promise<Parser> {
  if (!parserPromise) {
    parserPromise = (async () => {
      await Parser.init();
      const parser = new Parser();
      const lang = await Language.load(WASM_PATH);
      parser.setLanguage(lang);
      return parser;
    })();
  }
  return parserPromise;
}

/** コメントノード情報 */
interface CommentNode {
  text: string;
  startLine: number; // 1-based
  endLine: number;
  startColumn: number;
}

/** コメントブロック（連続するコメント行のグループ） */
interface CommentBlock {
  comments: CommentNode[];
  annotations: Annotation[];
  startLine: number;
  endLine: number;
}

/**
 * SystemVerilogソースコードをパースし、共通IRを生成する
 */
export async function parseSV(
  source: string,
  filePath: string
): Promise<ShioriIR> {
  const parser = await getParser();
  const tree = parser.parse(source);
  if (!tree) throw new Error("Failed to parse source code");
  const root = tree.rootNode;

  // 全コメントノードを収集
  const comments = collectComments(root);

  // コメントをブロック（連続行）にグループ化
  const commentBlocks = groupComments(comments);

  // ファイルアノテーションの抽出
  const fileAnnotations = extractFileAnnotations(commentBlocks);

  // モジュール宣言の解析
  const modules = extractModules(root, commentBlocks, source);

  return {
    $schema: "shiori-ir-v1",
    source: {
      file: filePath,
      language: "systemverilog",
      shiori_version: SHIORI_VERSION,
    },
    file_annotations: fileAnnotations,
    modules,
  };
}

/**
 * tree-sitterのCSTからコメントノードを再帰的に収集する
 */
function collectComments(node: Node): CommentNode[] {
  const comments: CommentNode[] = [];

  function walk(n: Node): void {
    if (n.type === "comment" || n.type === "one_line_comment" || n.type === "block_comment") {
      comments.push({
        text: n.text,
        startLine: n.startPosition.row + 1, // 0-based → 1-based
        endLine: n.endPosition.row + 1,
        startColumn: n.startPosition.column,
      });
    }
    for (let i = 0; i < n.childCount; i++) {
      const child = n.child(i);
      if (child) walk(child);
    }
  }

  walk(node);
  // 行番号でソート
  comments.sort((a, b) => a.startLine - b.startLine);
  return comments;
}

/**
 * 連続するコメント行をブロックにグループ化する
 */
function groupComments(comments: CommentNode[]): CommentBlock[] {
  if (comments.length === 0) return [];

  const blocks: CommentBlock[] = [];
  let currentBlock: CommentNode[] = [comments[0]];

  for (let i = 1; i < comments.length; i++) {
    const prev = comments[i - 1];
    const curr = comments[i];

    // 前のコメントの直後の行であればブロックに追加
    if (curr.startLine <= prev.endLine + 1) {
      currentBlock.push(curr);
    } else {
      blocks.push(createCommentBlock(currentBlock));
      currentBlock = [curr];
    }
  }
  blocks.push(createCommentBlock(currentBlock));

  return blocks;
}

function createCommentBlock(comments: CommentNode[]): CommentBlock {
  const commentLines = comments.map((c) => ({
    text: stripCommentPrefix(c.text),
    line: c.startLine,
  }));
  const annotations = parseAnnotations(commentLines);
  return {
    comments,
    annotations,
    startLine: comments[0].startLine,
    endLine: comments[comments.length - 1].endLine,
  };
}

/**
 * ファイル先頭のコメントからファイルアノテーションを抽出する
 */
function extractFileAnnotations(blocks: CommentBlock[]): FileAnnotations {
  const result: FileAnnotations = { file: null, license: null };
  if (blocks.length === 0) return result;

  // 最初のブロックからファイルアノテーションを探す
  const firstBlock = blocks[0];
  for (const ann of firstBlock.annotations) {
    if (ann.modifier === "file") result.file = ann.argument;
    if (ann.modifier === "license") result.license = ann.argument;
  }
  return result;
}

/**
 * CSTからモジュール宣言を抽出する
 */
function extractModules(
  root: Node,
  commentBlocks: CommentBlock[],
  source: string
): Module[] {
  const modules: Module[] = [];

  function walk(node: Node): void {
    if (node.type === "module_declaration") {
      modules.push(extractSingleModule(node, commentBlocks, source));
    }
    for (let i = 0; i < node.namedChildCount; i++) {
      const child = node.namedChild(i);
      if (child) walk(child);
    }
  }

  walk(root);
  return modules;
}

/**
 * 単一のモジュール宣言を解析する
 */
function extractSingleModule(
  moduleNode: Node,
  commentBlocks: CommentBlock[],
  source: string
): Module {
  const moduleLine = moduleNode.startPosition.row + 1;

  // モジュールヘッダ（module名）の取得
  const nameNode = findChildByType(moduleNode, "simple_identifier");
  const moduleName = nameNode?.text ?? "unknown";

  // モジュール直前のコメントブロックからアノテーションを取得
  const preModuleBlock = findPrecedingCommentBlock(commentBlocks, moduleLine);
  const moduleAnnotations = extractModuleAnnotations(preModuleBlock);

  // インラインコメント（行末コメント）のマップを作成
  const inlineAnnotations = buildInlineAnnotationMap(commentBlocks);

  // ポート・パラメータ・信号・レジスタ等の抽出
  const parameters = extractParameters(moduleNode, inlineAnnotations, commentBlocks);
  const { ports, groups } = extractPortsAndGroups(moduleNode, inlineAnnotations, commentBlocks);
  const signals = extractSignals(moduleNode, inlineAnnotations, commentBlocks);
  const registers = extractRegisters(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const memories = extractMemories(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const functions = extractFunctions(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const enums = extractEnums(moduleNode, inlineAnnotations, commentBlocks);
  const structs = extractStructs(moduleNode, inlineAnnotations, commentBlocks);
  const fsms = extractFSMs(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const scenarios = extractScenarios(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const verification = extractVerification(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const instantiations = extractInstantiations(moduleNode);
  const references = extractReferences(commentBlocks, moduleLine, getModuleEndLine(moduleNode));
  const todos = extractTodos(commentBlocks, moduleLine, getModuleEndLine(moduleNode));

  return {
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
    instantiations,
    groups,
    references,
    todos,
  };
}

// ============================================================
// ユーティリティ関数
// ============================================================

function findChildByType(
  node: Node,
  type: string
): Node | null {
  for (let i = 0; i < node.namedChildCount; i++) {
    const child = node.namedChild(i);
    if (child?.type === type) return child;
  }
  // 子ノードの子も探索
  for (let i = 0; i < node.namedChildCount; i++) {
    const child = node.namedChild(i);
    if (child) {
      const found = findChildByType(child, type);
      if (found) return found;
    }
  }
  return null;
}

function findAllChildrenByType(
  node: Node,
  type: string
): Node[] {
  const results: Node[] = [];
  function walk(n: Node): void {
    if (n.type === type) {
      results.push(n);
    }
    for (let i = 0; i < n.namedChildCount; i++) {
      const child = n.namedChild(i);
      if (child) walk(child);
    }
  }
  walk(node);
  return results;
}

function getModuleEndLine(moduleNode: Node): number {
  return moduleNode.endPosition.row + 1;
}

/**
 * 指定行の直前にあるコメントブロックを見つける
 */
function findPrecedingCommentBlock(
  blocks: CommentBlock[],
  targetLine: number
): CommentBlock | null {
  let best: CommentBlock | null = null;
  for (const block of blocks) {
    // ブロックの終了行がターゲット行の直前（1〜2行以内）
    if (block.endLine < targetLine && targetLine - block.endLine <= 2) {
      best = block;
    }
  }
  return best;
}

/**
 * 指定行のインラインコメントからアノテーションを見つける
 */
function findInlineAnnotation(
  inlineMap: Map<number, Annotation[]>,
  line: number
): Annotation[] {
  return inlineMap.get(line) ?? [];
}

/**
 * インラインコメント（行末コメント）のアノテーションマップを構築
 * コメントが1行のみで、アノテーションが1つだけのブロックを対象とする
 */
function buildInlineAnnotationMap(
  blocks: CommentBlock[]
): Map<number, Annotation[]> {
  const map = new Map<number, Annotation[]>();
  for (const block of blocks) {
    if (block.comments.length === 1 && block.annotations.length > 0) {
      const comment = block.comments[0];
      // インラインコメント = startColumn > 0 (行頭でない)
      if (comment.startColumn > 0) {
        map.set(comment.startLine, block.annotations);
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
  moduleNode: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): Parameter[] {
  const params: Parameter[] = [];

  // parameter_declaration / localparam_declaration を探す
  const paramDecls = [
    ...findAllChildrenByType(moduleNode, "parameter_declaration"),
    ...findAllChildrenByType(moduleNode, "local_parameter_declaration"),
  ];

  for (const decl of paramDecls) {
    const kind = decl.type === "local_parameter_declaration" ? "localparam" as const : "parameter" as const;
    const line = decl.startPosition.row + 1;

    // パラメータ名とデフォルト値を取得
    const nameNode = findChildByType(decl, "simple_identifier");
    const name = nameNode?.text ?? "unknown";

    // 型情報の取得
    const typeNode = findChildByType(decl, "data_type");
    const type = typeNode?.text ?? "integer";

    // デフォルト値
    const defaultVal = extractDefaultValue(decl);

    // インラインアノテーション
    const inlineAnns = findInlineAnnotation(inlineMap, line);
    const annotations: ParamAnnotations = { param: null };
    for (const ann of inlineAnns) {
      if (ann.modifier === "param") annotations.param = ann.argument;
    }

    // プレフィックスアノテーション
    const preBlock = findPrecedingCommentBlock(commentBlocks, line);
    if (preBlock) {
      for (const ann of preBlock.annotations) {
        if (ann.modifier === "param") annotations.param = ann.argument;
      }
    }

    params.push({
      name,
      kind,
      type,
      default_value: defaultVal,
      annotations,
      location: { line, column: decl.startPosition.column },
    });
  }

  // tree-sitter CST構造が異なる場合のフォールバック: ソースからパラメータを正規表現で抽出
  if (params.length === 0) {
    const moduleText = moduleNode.text;
    const moduleStartLine = moduleNode.startPosition.row + 1;
    const paramRegex = /(?:parameter|localparam)\s+(?:(\w+)\s+)?(\w+)\s*=\s*([^,;\)]+)/g;
    let match;
    while ((match = paramRegex.exec(moduleText)) !== null) {
      const lineOffset = moduleText.substring(0, match.index).split("\n").length - 1;
      const line = moduleStartLine + lineOffset;
      const kind = match[0].startsWith("localparam") ? "localparam" as const : "parameter" as const;
      const type = match[1] ?? "integer";
      const name = match[2];
      const defaultVal = match[3].trim();

      const inlineAnns = findInlineAnnotation(inlineMap, line);
      const annotations: ParamAnnotations = { param: null };
      for (const ann of inlineAnns) {
        if (ann.modifier === "param") annotations.param = ann.argument;
      }

      const preBlock = findPrecedingCommentBlock(commentBlocks, line);
      if (preBlock) {
        for (const ann of preBlock.annotations) {
          if (ann.modifier === "param") annotations.param = ann.argument;
        }
      }

      params.push({
        name,
        kind,
        type,
        default_value: defaultVal,
        annotations,
        location: { line, column: 0 },
      });
    }
  }

  return params;
}

function extractDefaultValue(node: Node): string | null {
  // constant_expression or expression ノードを探す
  const expr = findChildByType(node, "constant_expression")
    ?? findChildByType(node, "expression")
    ?? findChildByType(node, "primary_literal");
  return expr?.text ?? null;
}

// ============================================================
// ポートとグループ抽出
// ============================================================

function extractPortsAndGroups(
  moduleNode: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): { ports: Port[]; groups: Group[] } {
  const ports: Port[] = [];
  const groups: Group[] = [];

  // ポート宣言の抽出
  const portDecls = findAllChildrenByType(moduleNode, "ansi_port_declaration");

  // グループ追跡
  let currentGroup: string | null = null;
  const groupMembers: Map<string, string[]> = new Map();
  const groupProtocol: Map<string, string | null> = new Map();

  // コメントブロックからグループ開始/終了を検出
  const moduleStartLine = moduleNode.startPosition.row + 1;
  const moduleEndLine = getModuleEndLine(moduleNode);

  // グループ情報を行範囲として管理
  interface GroupRange { name: string; startLine: number; endLine: number }
  const groupRanges: GroupRange[] = [];
  let openGroup: { name: string; startLine: number } | null = null;
  const groupInterface: Map<string, string | null> = new Map();
  const groupOffset: Map<string, string | null> = new Map();

  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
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

  // ポート宣言がCSTで見つからない場合のフォールバック
  if (portDecls.length > 0) {
    for (const decl of portDecls) {
      const port = extractSinglePort(decl, inlineMap, commentBlocks, groupRanges);
      if (port) ports.push(port);
    }
  } else {
    // 正規表現ベースのフォールバック
    const moduleText = moduleNode.text;
    const moduleStartLine = moduleNode.startPosition.row + 1;
    const portRegex = /\b(input|output|inout)\s+(?:(logic|wire|reg)\s+)?(?:(\[.+?\])\s+)?(\w+)/g;
    let match;
    while ((match = portRegex.exec(moduleText)) !== null) {
      const lineOffset = moduleText.substring(0, match.index).split("\n").length - 1;
      const line = moduleStartLine + lineOffset;
      const direction = match[1] as "input" | "output" | "inout";
      const type = match[2] ?? "logic";
      const widthExpr = match[3] ?? null;
      const name = match[4];

      // ビット幅の計算
      const width = widthExpr ? computeWidth(widthExpr) : null;

      // グループの判定
      const group = findGroupForLine(line, groupRanges);

      // アノテーション
      const portAnnotations = extractPortAnnotations(line, inlineMap, commentBlocks);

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

function extractSinglePort(
  decl: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[],
  groupRanges: { name: string; startLine: number; endLine: number }[]
): Port | null {
  const line = decl.startPosition.row + 1;

  // 方向の取得
  const dirNode = findChildByType(decl, "port_direction");
  const dirText = dirNode?.text ?? "";
  let direction: "input" | "output" | "inout" = "input";
  if (dirText.includes("output")) direction = "output";
  else if (dirText.includes("inout")) direction = "inout";

  // 名前の取得
  const nameNode = findChildByType(decl, "simple_identifier");
  const name = nameNode?.text ?? "unknown";

  // 型の取得
  const typeNode = findChildByType(decl, "data_type");
  const type = typeNode ? simplifyType(typeNode.text) : "logic";

  // ビット幅の取得
  const widthExpr = extractWidthExpression(decl);
  const width = widthExpr ? computeWidth(widthExpr) : null;

  // グループ
  const group = findGroupForLine(line, groupRanges);

  // アノテーション
  const annotations = extractPortAnnotations(line, inlineMap, commentBlocks);

  return {
    name,
    direction,
    type,
    width,
    width_expr: widthExpr,
    group,
    annotations,
    location: { line, column: decl.startPosition.column },
  };
}

function extractPortAnnotations(
  line: number,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): PortAnnotations {
  const result: PortAnnotations = {
    port: null,
    clock: null,
    reset: null,
    domain: null,
    cdc: null,
    interrupt: null,
    values: [],
  };

  // インラインアノテーション
  const inlineAnns = findInlineAnnotation(inlineMap, line);
  for (const ann of inlineAnns) {
    switch (ann.modifier) {
      case "port":
        result.port = ann.argument;
        break;
      case "clock":
        result.clock = ann.argument;
        break;
      case "reset":
        result.reset = ann.argument;
        break;
      case "domain":
        result.domain = ann.argument;
        break;
      case "cdc":
        result.cdc = ann.argument;
        break;
      case "interrupt":
        result.interrupt = ann.argument;
        break;
      case "value": {
        const vd = parseValueAnnotation(ann.argument);
        if (vd) result.values.push(vd);
        break;
      }
    }
  }

  // プレフィックスアノテーション
  const preBlock = findPrecedingCommentBlock(commentBlocks, line);
  if (preBlock) {
    for (const ann of preBlock.annotations) {
      switch (ann.modifier) {
        case "port":
          result.port = ann.argument;
          break;
        case "clock":
          result.clock = ann.argument;
          break;
        case "reset":
          result.reset = ann.argument;
          break;
        case "domain":
          result.domain = ann.argument;
          break;
        case "cdc":
          result.cdc = ann.argument;
          break;
        case "interrupt":
          result.interrupt = ann.argument;
          break;
        case "value": {
          const vd = parseValueAnnotation(ann.argument);
          if (vd) result.values.push(vd);
          break;
        }
      }
    }
  }

  return result;
}

function extractWidthExpression(node: Node): string | null {
  // packed_dimension or unpacked_dimension から幅を取得
  const dimNode = findChildByType(node, "packed_dimension")
    ?? findChildByType(node, "unpacked_dimension");
  if (dimNode) return dimNode.text;

  // data_type ノードからレンジを抽出
  const typeNode = findChildByType(node, "data_type");
  if (typeNode) {
    const rangeMatch = typeNode.text.match(/\[(.+?)\]/);
    if (rangeMatch) return rangeMatch[0];
  }
  return null;
}

function simplifyType(typeText: string): string {
  // logic [7:0] → logic のように型名のみ抽出
  return typeText.replace(/\s*\[.*\]/, "").trim();
}

function computeWidth(widthExpr: string): string | null {
  // [N-1:0] → N, [N:M] → N-M+1, [N] → 1
  const rangeMatch = widthExpr.match(/\[(\d+):(\d+)\]/);
  if (rangeMatch) {
    const high = parseInt(rangeMatch[1]);
    const low = parseInt(rangeMatch[2]);
    return String(high - low + 1);
  }
  // パラメータ式はそのまま
  if (widthExpr.match(/\[.+\]/)) {
    return null; // パラメータ式は計算不能
  }
  return null;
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
  moduleNode: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): Signal[] {
  const signals: Signal[] = [];

  // net_declaration や data_declaration を探す
  const dataDecls = [
    ...findAllChildrenByType(moduleNode, "net_declaration"),
    ...findAllChildrenByType(moduleNode, "data_declaration"),
  ];

  // ポート宣言範囲外の信号のみ収集（ポート宣言リストとの重複を避ける）
  const portList = findChildByType(moduleNode, "list_of_port_declarations");
  const portEndLine = portList ? portList.endPosition.row + 1 : 0;

  for (const decl of dataDecls) {
    const line = decl.startPosition.row + 1;
    if (line <= portEndLine) continue; // ポート宣言範囲内はスキップ

    const nameNode = findChildByType(decl, "simple_identifier");
    const name = nameNode?.text ?? "unknown";

    const typeNode = findChildByType(decl, "data_type");
    const type = typeNode ? simplifyType(typeNode.text) : "logic";

    const widthExpr = extractWidthExpression(decl);
    const width = widthExpr ? computeWidth(widthExpr) : null;

    // アノテーション
    const inlineAnns = findInlineAnnotation(inlineMap, line);
    const preBlock = findPrecedingCommentBlock(commentBlocks, line);
    const annotations: SignalAnnotations = {
      signal: null,
      width: null,
      range: null,
      default: null,
      domain: null,
      cdc: null,
      values: [],
    };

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
      location: { line, column: decl.startPosition.column },
    });
  }

  // フォールバック: 正規表現による信号抽出
  if (signals.length === 0) {
    const moduleText = moduleNode.text;
    const moduleStartLine = moduleNode.startPosition.row + 1;
    // module本体内の logic/reg/wire 宣言を探す
    const sigRegex = /^\s+(?:logic|reg|wire)\s+(?:(\[.+?\])\s+)?(\w+)\s*;/gm;
    let match;
    while ((match = sigRegex.exec(moduleText)) !== null) {
      const lineOffset = moduleText.substring(0, match.index).split("\n").length - 1;
      const line = moduleStartLine + lineOffset;
      if (line <= portEndLine) continue;

      const widthExpr = match[1] ?? null;
      const name = match[2];
      const width = widthExpr ? computeWidth(widthExpr) : null;

      const inlineAnns = findInlineAnnotation(inlineMap, line);
      const preBlock = findPrecedingCommentBlock(commentBlocks, line);
      const annotations: SignalAnnotations = {
        signal: null,
        width: null,
        range: null,
        default: null,
        domain: null,
        cdc: null,
        values: [],
      };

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
        type: "logic",
        width,
        width_expr: widthExpr,
        annotations,
        location: { line, column: 0 },
      });
    }
  }

  return signals;
}

// ============================================================
// レジスタ抽出（コメントベース）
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
    lastField = null;

    if (currentReg) {
      // コメントブロックの次の行に信号宣言があればbound_signalを設定
      registers.push(currentReg);
    }
  }

  return registers;
}

// ============================================================
// メモリブロック抽出（コメントベース）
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
        if (ann.modifier === "address") {
          currentMem.annotations.address = ann.argument;
        } else if (ann.modifier === "size") {
          currentMem.annotations.size = ann.argument;
        } else if (ann.modifier === "depth") {
          currentMem.annotations.depth = ann.argument;
        } else if (ann.modifier === "width") {
          currentMem.annotations.width = ann.argument;
        } else if (ann.modifier === "addr_unit") {
          currentMem.annotations.addr_unit = ann.argument;
        } else if (ann.modifier === "access") {
          currentMem.annotations.access = ann.argument;
        } else if (ann.modifier === "endian") {
          currentMem.annotations.endian = ann.argument;
        } else if (ann.modifier === "domain") {
          currentMem.annotations.domain = ann.argument;
        }
      }
    }

    if (currentMem) {
      memories.push(currentMem);
    }
  }

  return memories;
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
      bound_block: null, // 次のalways等のブロックタイプを紐付け（将来拡張）
      location: { line: block.startLine, column: 0 },
    });
  }

  return functions;
}

// ============================================================
// 列挙型抽出
// ============================================================

function extractEnums(
  moduleNode: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): EnumDef[] {
  const enums: EnumDef[] = [];

  // typedef enum宣言を探す
  const typedefDecls = findAllChildrenByType(moduleNode, "type_declaration");

  for (const decl of typedefDecls) {
    const enumNode = findChildByType(decl, "enum_base_type");
    if (!enumNode) continue;

    const line = decl.startPosition.row + 1;
    const preBlock = findPrecedingCommentBlock(commentBlocks, line);
    const enumAnnotation = preBlock?.annotations.find((a) => a.modifier === "enum");

    // enum名（typedef ... enum_name;）
    const nameNodes = findAllChildrenByType(decl, "simple_identifier");
    const enumName = nameNodes.length > 0 ? nameNodes[nameNodes.length - 1].text : "unknown";

    // メンバーの抽出
    const members: EnumMember[] = [];
    const enumBody = findChildByType(decl, "enum_name_declaration");
    // 各メンバーを取得
    const memberNodes = findAllChildrenByType(decl, "enum_name_declaration");
    for (const memberNode of memberNodes) {
      const memberLine = memberNode.startPosition.row + 1;
      const memberName = findChildByType(memberNode, "simple_identifier")?.text ?? "unknown";

      // 値の取得
      const valueNode = findChildByType(memberNode, "constant_expression")
        ?? findChildByType(memberNode, "primary_literal");
      const value = valueNode?.text ?? null;

      // アノテーション
      const memberInlineAnns = findInlineAnnotation(inlineMap, memberLine);
      const memberAnn = memberInlineAnns.find((a) => a.modifier === "member");

      members.push({
        name: memberName,
        value,
        annotations: { member: memberAnn?.argument ?? null },
      });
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
  moduleNode: Node,
  inlineMap: Map<number, Annotation[]>,
  commentBlocks: CommentBlock[]
): StructDef[] {
  const structs: StructDef[] = [];

  const typedefDecls = findAllChildrenByType(moduleNode, "type_declaration");

  for (const decl of typedefDecls) {
    const structNode = findChildByType(decl, "struct_union");
    if (!structNode) continue;

    const line = decl.startPosition.row + 1;
    const preBlock = findPrecedingCommentBlock(commentBlocks, line);
    const structAnnotation = preBlock?.annotations.find((a) => a.modifier === "struct");

    const nameNodes = findAllChildrenByType(decl, "simple_identifier");
    const structName = nameNodes.length > 0 ? nameNodes[nameNodes.length - 1].text : "unknown";

    // メンバーの抽出
    const members: StructMember[] = [];
    const memberDecls = findAllChildrenByType(decl, "struct_union_member");
    for (const memberDecl of memberDecls) {
      const memberLine = memberDecl.startPosition.row + 1;
      const memberName = findChildByType(memberDecl, "simple_identifier")?.text ?? "unknown";
      const memberType = findChildByType(memberDecl, "data_type")?.text ?? "logic";
      const memberWidth = extractWidthExpression(memberDecl);

      const memberInlineAnns = findInlineAnnotation(inlineMap, memberLine);
      const memberAnn = memberInlineAnns.find((a) => a.modifier === "member");

      members.push({
        name: memberName,
        type: simplifyType(memberType),
        width: memberWidth ? computeWidth(memberWidth) : null,
        annotations: { member: memberAnn?.argument ?? null },
      });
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
// FSM抽出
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

// ============================================================
// シナリオ抽出
// ============================================================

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
        // @scenarioの引数から名前と説明を分離
        const parts = ann.argument.split("\n");
        const firstLine = parts[0].trim();
        const rest = parts.slice(1).join("\n").trim();

        scenarios.push({
          name: firstLine,
          description: firstLine,
          steps: rest || firstLine,
        });
      }
    }
  }

  return scenarios;
}

// ============================================================
// 検証情報抽出
// ============================================================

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
        case "testbench":
          verification.testbench = ann.argument;
          break;
        case "expect":
          verification.expects.push(ann.argument);
          break;
        case "assert":
          verification.asserts.push(ann.argument);
          break;
        case "coverage":
          verification.coverages.push(ann.argument);
          break;
        case "constraint":
          verification.constraints.push(ann.argument);
          break;
      }
    }
  }

  return verification;
}

// ============================================================
// インスタンシエーション抽出
// ============================================================

function extractInstantiations(moduleNode: Node): Instantiation[] {
  const instantiations: Instantiation[] = [];

  const instNodes = findAllChildrenByType(moduleNode, "module_instantiation");
  for (const inst of instNodes) {
    const nameNodes = findAllChildrenByType(inst, "simple_identifier");
    if (nameNodes.length >= 2) {
      instantiations.push({
        module_name: nameNodes[0].text,
        instance_name: nameNodes[1].text,
        location: {
          line: inst.startPosition.row + 1,
          column: inst.startPosition.column,
        },
      });
    }
  }

  return instantiations;
}

// ============================================================
// 参照・TODO抽出
// ============================================================

function extractReferences(
  commentBlocks: CommentBlock[],
  moduleStartLine: number,
  moduleEndLine: number
): string[] {
  const refs: string[] = [];
  for (const block of commentBlocks) {
    if (block.startLine < moduleStartLine || block.endLine > moduleEndLine) continue;
    for (const ann of block.annotations) {
      if (ann.modifier === "ref" || ann.modifier === "see") {
        refs.push(ann.argument);
      }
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
      if (ann.modifier === "todo") {
        todos.push(ann.argument);
      }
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
 * 例: @value 0 無効
 *      @value 0x1F マスク値
 *      @value 4'b1010 テストパターン
 */
function parseValueAnnotation(argument: string): ValueDescription | null {
  const match = argument.match(/^(\S+)\s+(.+)$/);
  if (!match) return null;
  return {
    value: match[1],
    description: match[2].trim(),
  };
}
