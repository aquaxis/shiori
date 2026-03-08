/**
 * 栞（Shiori）CLI テスト
 */

import { describe, it, expect, beforeAll } from "vitest";
import { execFile } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, unlinkSync, readFileSync, mkdirSync } from "node:fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const CLI = resolve(__dirname, "../dist/cli.js");
const SAMPLES = resolve(__dirname, "samples");
const SV_SAMPLE = resolve(SAMPLES, "axi_lite_slave.sv");
const IRIS_SAMPLE = resolve(SAMPLES, "axi_lite_slave.iris");

// ============================================================
// ヘルパー
// ============================================================

interface CliResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

function runCli(args: string[]): Promise<CliResult> {
  return new Promise((resolve) => {
    execFile("node", [CLI, ...args], (error, stdout, stderr) => {
      resolve({
        stdout: stdout ?? "",
        stderr: stderr ?? "",
        exitCode: error?.code != null ? (typeof error.code === "number" ? error.code : 1) : 0,
      });
    });
  });
}

// ============================================================
// ビルド確認
// ============================================================

beforeAll(() => {
  if (!existsSync(CLI)) {
    throw new Error("dist/cli.js が見つかりません。先に npm run build を実行してください。");
  }
});

// ============================================================
// 基本動作
// ============================================================

describe("CLI: 基本動作", () => {
  it("--version でバージョンを表示する", async () => {
    const result = await runCli(["--version"]);
    expect(result.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
    expect(result.exitCode).toBe(0);
  });

  it("--help でヘルプを表示する", async () => {
    const result = await runCli(["--help"]);
    expect(result.stdout).toContain("shiori");
    expect(result.stdout).toContain("check");
    expect(result.stdout).toContain("gen-doc");
    expect(result.stdout).toContain("gen-tb");
    expect(result.stdout).toContain("gen-src");
    expect(result.exitCode).toBe(0);
  });

});

// ============================================================
// check コマンド
// ============================================================

describe("CLI: check", () => {
  it("IRISファイルのチェックが成功する", async () => {
    const result = await runCli(["check", IRIS_SAMPLE]);
    expect(result.stdout).toContain("検証完了");
    expect(result.exitCode).toBe(0);
  });

  it("SVファイルのチェックが成功する", async () => {
    const result = await runCli(["check", SV_SAMPLE]);
    expect(result.stdout).toContain("検証完了");
    expect(result.exitCode).toBe(0);
  });

  it("--json でJSON形式を出力する", async () => {
    const result = await runCli(["check", "--json", IRIS_SAMPLE]);
    const json = JSON.parse(result.stdout);
    expect(json).toHaveProperty("errors");
    expect(json).toHaveProperty("warnings");
    expect(json).toHaveProperty("info");
    expect(result.exitCode).toBe(0);
  });

  it("--strict で警告があればexitCode=1", async () => {
    const result = await runCli(["check", "--strict", IRIS_SAMPLE]);
    expect(result.stdout).toContain("警告");
    expect(result.exitCode).toBe(1);
  });

  it("存在しないファイルでexitCode=1", async () => {
    const result = await runCli(["check", "nonexistent.sv"]);
    expect(result.stderr).toContain("エラー");
    expect(result.exitCode).toBe(1);
  });

  it("未対応の拡張子でexitCode=1", async () => {
    const result = await runCli(["check", "test.txt"]);
    expect(result.stderr).toContain("未対応");
    expect(result.exitCode).toBe(1);
  });
});

// ============================================================
// gen-doc コマンド
// ============================================================

describe("CLI: gen-doc", () => {
  it("IRISファイルからMarkdownを生成する", async () => {
    const result = await runCli(["gen-doc", IRIS_SAMPLE]);
    expect(result.stdout).toContain("# AXI-Lite Slave Controller");
    expect(result.exitCode).toBe(0);
  });

  it("SVファイルからMarkdownを生成する", async () => {
    const result = await runCli(["gen-doc", SV_SAMPLE]);
    expect(result.stdout).toContain("axi_lite_slave");
    expect(result.exitCode).toBe(0);
  });

  it("-o でファイルに出力する", async () => {
    const outPath = resolve(__dirname, "../tmp/test-output.md");
    // クリーンアップ
    try { unlinkSync(outPath); } catch { /* ignore */ }

    const result = await runCli(["gen-doc", "-o", outPath, IRIS_SAMPLE]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain("出力:");
    expect(existsSync(outPath)).toBe(true);

    const content = readFileSync(outPath, "utf-8");
    expect(content).toContain("AXI-Lite Slave Controller");

    // クリーンアップ
    unlinkSync(outPath);
  });
});

// ============================================================
// gen-tb コマンド
// ============================================================

describe("CLI: gen-tb", () => {
  it("IRISファイルからテストベンチを生成する", async () => {
    const result = await runCli(["gen-tb", IRIS_SAMPLE]);
    expect(result.stdout).toContain("`timescale");
    expect(result.stdout).toContain("_tb");
    expect(result.stdout).toContain("endmodule");
    expect(result.exitCode).toBe(0);
  });

  it("SVファイルからテストベンチを生成する", async () => {
    const result = await runCli(["gen-tb", SV_SAMPLE]);
    expect(result.stdout).toContain("axi_lite_slave_tb");
    expect(result.exitCode).toBe(0);
  });

  it("-o でファイルに出力する", async () => {
    const outPath = resolve(__dirname, "../tmp/test-output.sv");
    try { unlinkSync(outPath); } catch { /* ignore */ }

    const result = await runCli(["gen-tb", "-o", outPath, IRIS_SAMPLE]);
    expect(result.exitCode).toBe(0);
    expect(existsSync(outPath)).toBe(true);

    const content = readFileSync(outPath, "utf-8");
    expect(content).toContain("endmodule");

    unlinkSync(outPath);
  });

  it("-m で無効なインデックスを指定するとexitCode=1", async () => {
    const result = await runCli(["gen-tb", "-m", "99", IRIS_SAMPLE]);
    expect(result.stderr).toContain("エラー");
    expect(result.exitCode).toBe(1);
  });
});

// ============================================================
// gen-src コマンド
// ============================================================

describe("CLI: gen-src", () => {
  it("IRISファイルからSVソースを生成する", async () => {
    const result = await runCli(["gen-src", IRIS_SAMPLE]);
    expect(result.stdout).toContain("module axi_lite_slave");
    expect(result.stdout).toContain("endmodule");
    expect(result.exitCode).toBe(0);
  });

  it("IRISファイルからIRISソースを生成する", async () => {
    const result = await runCli(["gen-src", "-f", "iris", IRIS_SAMPLE]);
    expect(result.stdout).toContain("mod axi_lite_slave");
    expect(result.exitCode).toBe(0);
  });

  it("SVファイルからSVソースを生成する", async () => {
    const result = await runCli(["gen-src", SV_SAMPLE]);
    expect(result.stdout).toContain("module axi_lite_slave");
    expect(result.stdout).toContain("endmodule");
    expect(result.exitCode).toBe(0);
  });

  it("-o でファイルに出力する", async () => {
    const outPath = resolve(__dirname, "../tmp/test-gen-src.sv");
    try { unlinkSync(outPath); } catch { /* ignore */ }

    const result = await runCli(["gen-src", "-o", outPath, IRIS_SAMPLE]);
    expect(result.exitCode).toBe(0);
    expect(existsSync(outPath)).toBe(true);

    const content = readFileSync(outPath, "utf-8");
    expect(content).toContain("module axi_lite_slave");

    unlinkSync(outPath);
  });

  it("無効なフォーマットでexitCode=1", async () => {
    const result = await runCli(["gen-src", "-f", "vhdl", IRIS_SAMPLE]);
    expect(result.stderr).toContain("無効な出力形式");
    expect(result.exitCode).toBe(1);
  });
});
