/**
 * 栞（Shiori）ドキュメント生成エンジン
 * 共通IRからMarkdownドキュメントを生成する
 */

import HandlebarsLib from "handlebars";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ShioriIR, Port, Verification } from "../ir/types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const TEMPLATE_DIR = resolve(__dirname, "../templates");

/** 隔離されたHandlebarsインスタンス（グローバル汚染を防止） */
const hbs = HandlebarsLib.create();

/**
 * Markdownテーブルセル内の特殊文字をエスケープする
 */
function escapeMarkdown(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, " ");
}

/**
 * Handlebarsヘルパーを登録する
 */
function registerHelpers(): void {
  // エスケープヘルパー: テーブルセル内の | をエスケープ
  hbs.registerHelper("esc", (value: unknown) => {
    return new hbs.SafeString(escapeMarkdown(value));
  });

  // フォールバックヘルパー: null/undefinedの場合にデフォルト値を返す
  hbs.registerHelper("fallback", (value: unknown, defaultValue: string) => {
    return value != null && value !== "" ? String(value) : defaultValue;
  });

  // 配列が空でないかチェックするブロックヘルパー
  hbs.registerHelper("ifNonEmpty", function (this: unknown, arr: unknown, options: Handlebars.HelperOptions) {
    if (Array.isArray(arr) && arr.length > 0) {
      return options.fn(this);
    }
    return options.inverse(this);
  });

  // 型定義（enum/struct）が存在するかチェック
  hbs.registerHelper("hasTypeDefs", (enums: unknown[], structs: unknown[]) => {
    const hasEnums = Array.isArray(enums) && enums.length > 0;
    const hasStructs = Array.isArray(structs) && structs.length > 0;
    return hasEnums || hasStructs;
  });

  // 検証情報が存在するかチェックするブロックヘルパー
  hbs.registerHelper("ifHasVerification", function (this: unknown, v: Verification, options: Handlebars.HelperOptions) {
    if (!v) return options.inverse(this);
    const hasData =
      v.testbench != null ||
      (v.expects && v.expects.length > 0) ||
      (v.asserts && v.asserts.length > 0) ||
      (v.coverages && v.coverages.length > 0) ||
      (v.constraints && v.constraints.length > 0);
    if (hasData) {
      return options.fn(this);
    }
    return options.inverse(this);
  });

  // ポート説明文を生成するヘルパー
  hbs.registerHelper("portDesc", (port: Port) => {
    const parts: string[] = [];
    if (port.annotations.clock) {
      parts.push(`[クロック] ${port.annotations.clock}`);
    }
    if (port.annotations.reset) {
      parts.push(`[リセット] ${port.annotations.reset}`);
    }
    if (port.annotations.interrupt) {
      parts.push(`[割り込み] ${port.annotations.interrupt}`);
    }
    if (port.annotations.port) {
      parts.push(port.annotations.port);
    }
    if (port.annotations.domain) {
      parts.push(`(ドメイン: ${port.annotations.domain})`);
    }
    if (port.annotations.cdc) {
      parts.push(`(CDC: ${port.annotations.cdc})`);
    }
    const desc = parts.join(" ") || "-";
    return new hbs.SafeString(escapeMarkdown(desc));
  });
}

let templateCompiled: Handlebars.TemplateDelegate | null = null;

/**
 * テンプレートをロードしてコンパイルする
 */
function getTemplate(): Handlebars.TemplateDelegate {
  if (!templateCompiled) {
    registerHelpers();
    const templatePath = resolve(TEMPLATE_DIR, "module-spec.md.hbs");
    const templateSource = readFileSync(templatePath, "utf-8");
    templateCompiled = hbs.compile(templateSource, { noEscape: true });
  }
  return templateCompiled;
}

/**
 * 共通IRからMarkdownドキュメントを生成する
 * @param ir 共通IR（ShioriIR）
 * @returns 生成されたMarkdown文字列
 */
export function generateDoc(ir: ShioriIR): string {
  const template = getTemplate();
  const result = template(ir);
  // 連続する空行を最大2行に正規化
  return result.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
