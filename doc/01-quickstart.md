# クイックスタート

## インストール

```bash
# リポジトリをクローン
git clone <repository-url>
cd shiori

# 依存パッケージのインストール
npm install

# ビルド
npm run build
```

ビルド後、`npx shiori` でCLIが使用可能になります。

## 基本的な使い方

### 1. アノテーションを書く

既存のSystemVerilogファイルにアノテーションを追加します。

```systemverilog
// @module カウンター
// @brief 8ビットのアップカウンター
module counter(
    input  logic       clk,    // @clock 100MHz
    input  logic       rst_n,  // @reset active_low, async
    input  logic       enable, // @port カウント有効化
    output logic [7:0] count   // @port カウント値
);

    // @function カウント処理
    // @behavior clk立ち上がりでカウントアップ
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n)
            count <= 8'd0;
        else if (enable)
            count <= count + 8'd1;
    end

endmodule
```

### 2. 妥当性を確認する

```bash
npx shiori check counter.sv
```

出力例:
```
=== 栞（Shiori）検証レポート ===
対象: counter.sv

--- エラー (0件) ---
（なし）

--- 警告 (0件) ---
（なし）

--- 情報 (1件) ---
[INFO] アノテーション付き要素: 4 / 4

検証完了: エラー 0件、警告 0件
```

### 3. ドキュメントを生成する

```bash
npx shiori gen-doc counter.sv -o counter-spec.md
```

Markdown形式の仕様書が生成されます。内容にはモジュール概要、ポート一覧、機能ブロックの説明が含まれます。

### 4. テストベンチを生成する

```bash
npx shiori gen-tb counter.sv -o counter_tb.sv
```

`@clock`、`@reset`、`@port`の情報を基に、クロック生成・リセットシーケンス・基本的な信号制御を含むSystemVerilogテストベンチが生成されます。

### 5. ソースコード雛形を生成する

アノテーションだけ記述したファイルから、ソースコード雛形を生成できます。

```bash
# IRIS → SystemVerilog変換
npx shiori gen-src design.iris -f sv -o design.sv

# IRIS → IRIS再生成
npx shiori gen-src design.iris -f iris -o design_new.iris
```

## 次のステップ

- [修飾子リファレンス](02-annotation-reference.md) — 使用可能な全修飾子を確認
- [SystemVerilogガイド](03-systemverilog-guide.md) — SystemVerilogでの詳しい使い方
- [IRISガイド](04-iris-guide.md) — IRISでの詳しい使い方
