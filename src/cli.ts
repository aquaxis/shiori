#!/usr/bin/env node

/**
 * 栞（Shiori）CLI
 * HDL/RTLアノテーションツールの統合コマンドラインインターフェース
 */

import { Command } from "commander";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, extname, dirname } from "node:path";
import { parseSV } from "./parser/sv-parser.js";
import { parseIRIS } from "./parser/iris-parser.js";
import { generateDoc } from "./engine/doc-gen.js";
import { validate, formatReport } from "./engine/validator.js";
import { generateTestbench } from "./engine/tb-gen.js";
import { generateSource } from "./engine/src-gen.js";
import type { ShioriIR } from "./ir/types.js";
import { SHIORI_VERSION } from "./ir/types.js";

// ============================================================
// ファイル判別・パース
// ============================================================

type Language = "systemverilog" | "iris";

function detectLanguage(filePath: string): Language {
  const ext = extname(filePath).toLowerCase();
  if (ext === ".sv" || ext === ".v" || ext === ".svh") return "systemverilog";
  if (ext === ".iris") return "iris";
  throw new Error(`未対応のファイル形式です: ${ext}\n対応形式: .sv, .v, .svh, .iris`);
}

async function parseFile(filePath: string): Promise<ShioriIR> {
  const lang = detectLanguage(filePath);
  const absPath = resolve(filePath);
  let source: string;
  try {
    source = readFileSync(absPath, "utf-8");
  } catch {
    throw new Error(`ファイルが読み込めません: ${absPath}`);
  }
  if (lang === "systemverilog") {
    return parseSV(source, filePath);
  }
  return parseIRIS(source, filePath);
}

// ============================================================
// 出力ヘルパー
// ============================================================

function writeOutput(content: string, outputPath: string | undefined): void {
  if (outputPath) {
    const absPath = resolve(outputPath);
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, content, "utf-8");
    process.stderr.write(`出力: ${absPath}\n`);
  } else {
    process.stdout.write(content);
  }
}

// ============================================================
// CLI定義
// ============================================================

const program = new Command();

program
  .name("shiori")
  .description("栞（Shiori）— HDL/RTLアノテーションツール")
  .version(SHIORI_VERSION);

// --- check ---
program
  .command("check")
  .description("アノテーションとソースコードの妥当性を確認する")
  .argument("<file>", "対象ファイル (.sv, .v, .svh, .iris)")
  .option("--json", "JSON形式で出力")
  .option("--strict", "warningをerror扱いにする")
  .action(async (file: string, opts: { json?: boolean; strict?: boolean }) => {
    try {
      const ir = await parseFile(file);
      const result = validate(ir);

      if (opts.json) {
        process.stdout.write(JSON.stringify(result, null, 2) + "\n");
      } else {
        const report = formatReport(result);
        process.stdout.write(report);
      }

      const hasErrors = result.errors.length > 0;
      const hasWarnings = result.warnings.length > 0;

      if (hasErrors || (opts.strict && hasWarnings)) {
        process.exitCode = 1;
      }
    } catch (e) {
      process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(e)}\n`);
      process.exitCode = 1;
    }
  });

// --- gen-doc ---
program
  .command("gen-doc")
  .description("アノテーションからMarkdownドキュメントを生成する")
  .argument("<file>", "対象ファイル (.sv, .v, .svh, .iris)")
  .option("-o, --output <path>", "出力先ファイルパス")
  .action(async (file: string, opts: { output?: string }) => {
    try {
      const ir = await parseFile(file);
      const doc = generateDoc(ir);
      writeOutput(doc, opts.output);
    } catch (e) {
      process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(e)}\n`);
      process.exitCode = 1;
    }
  });

// --- gen-tb ---
program
  .command("gen-tb")
  .description("アノテーションからSystemVerilogテストベンチを生成する")
  .argument("<file>", "対象ファイル (.sv, .v, .svh, .iris)")
  .option("-o, --output <path>", "出力先ファイルパス")
  .option("-m, --module <index>", "対象モジュールインデックス", "0")
  .action(async (file: string, opts: { output?: string; module?: string }) => {
    try {
      const ir = await parseFile(file);
      const moduleIndex = parseInt(opts.module ?? "0", 10);
      if (!Number.isFinite(moduleIndex) || moduleIndex < 0) {
        throw new Error(`無効なモジュールインデックス: ${opts.module}`);
      }
      const tb = generateTestbench(ir, moduleIndex);
      if (tb === "") {
        throw new Error(`モジュールが見つかりません (index: ${moduleIndex})`);
      }
      writeOutput(tb, opts.output);
    } catch (e) {
      process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(e)}\n`);
      process.exitCode = 1;
    }
  });

// --- gen-src ---
program
  .command("gen-src")
  .description("アノテーションからソースコード雛形を生成する")
  .argument("<file>", "対象ファイル (.sv, .v, .svh, .iris)")
  .option("-o, --output <path>", "出力先ファイルパス")
  .option("-f, --format <format>", "出力形式 (sv | iris)", "sv")
  .option("-m, --module <index>", "対象モジュールインデックス", "0")
  .action(async (file: string, opts: { output?: string; format?: string; module?: string }) => {
    try {
      const ir = await parseFile(file);
      const format = opts.format as "sv" | "iris";
      if (format !== "sv" && format !== "iris") {
        throw new Error(`無効な出力形式: ${opts.format}\n対応形式: sv, iris`);
      }
      const moduleIndex = parseInt(opts.module ?? "0", 10);
      if (!Number.isFinite(moduleIndex) || moduleIndex < 0) {
        throw new Error(`無効なモジュールインデックス: ${opts.module}`);
      }
      const src = generateSource(ir, format, moduleIndex);
      if (src === "") {
        throw new Error(`モジュールが見つかりません (index: ${moduleIndex})`);
      }
      writeOutput(src, opts.output);
    } catch (e) {
      process.stderr.write(`エラー: ${e instanceof Error ? e.message : String(e)}\n`);
      process.exitCode = 1;
    }
  });

// ============================================================
// 実行
// ============================================================

program.parse();
