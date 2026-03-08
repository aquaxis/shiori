# ベストプラクティス

栞アノテーションを効果的に活用するための実践的なガイドラインです。

## 1. 段階的に導入する

すべてのアノテーションを一度に書く必要はありません。重要な要素から段階的に追加していくことを推奨します。

**最初のステップ（最小限）:**
```systemverilog
// @module モジュール名
// @brief 1行の説明
module my_module(
    input  logic clk,       // @clock 100MHz
    input  logic rst_n,     // @reset active_low, async
    input  logic [7:0] din, // @port 入力データ
    output logic [7:0] dout // @port 出力データ
);
```

**次のステップ（レジスタとFSM）:**
```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW 有効化
logic [31:0] ctrl_reg;

// @fsm states: IDLE, RUN, DONE; init: IDLE
```

**さらに充実（検証情報）:**
```systemverilog
// @expect ctrl_reg == 0 after reset
// @assert valid |-> ##1 ready
// @coverage state transitions
```

## 2. アノテーションの記述順序

可読性のため、以下の順序を推奨します。

### モジュールヘッダ

```systemverilog
// @file ファイルの説明     ← ファイル全体
// @license MIT

// @module モジュール名     ← モジュール情報
// @brief 簡潔な説明
// @version 1.0.0
// @author 作成者
// @detail                  ← 詳細説明（最後）
// 詳しい説明文...
// @protocol プロトコル名
module ...
```

### レジスタブロック

```systemverilog
// @register レジスタ名     ← レジスタ名が最初
// @address アドレス        ← アドレスが次
// @field ...              ← フィールド定義は最後（複数行）
// @field ...
```

### 機能ブロック

```systemverilog
// @function 機能名         ← 機能名が最初
// @behavior 動作説明       ← 動作の補足
// @timing ...             ← タイミング情報
// @latency ...            ← レイテンシ
always_ff ...
```

## 3. `@group` を活用する

関連するポートをグループ化すると、ドキュメントの可読性が向上します。

```systemverilog
// @group AXI_Write_Address
input  logic        awvalid,  // @port 書き込みアドレス有効
output logic        awready,  // @port 書き込みアドレス応答
input  logic [7:0]  awaddr,   // @port 書き込みアドレス
// @endgroup

// @group AXI_Write_Data
input  logic        wvalid,   // @port 書き込みデータ有効
output logic        wready,   // @port 書き込みデータ応答
input  logic [31:0] wdata,    // @port 書き込みデータ
// @endgroup
```

生成されるドキュメントでは、グループ名がセクション見出しとして使用されます。

## 4. レジスタマップを完全に記述する

レジスタアノテーションは、テストベンチ生成の品質に直結します。すべてのフィールドを漏れなく記述してください。

```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0]    ENABLE   RW   モジュール有効化
// @field [1]    IRQ_EN   RW   割り込み有効化
// @field [7:2]  MODE     RW   動作モード
// @field [31:8] RESERVED RO   予約（常に0）
logic [31:0] ctrl_reg;
```

**ポイント:**
- 全ビットを網羅する（予約ビットも`RESERVED`として記述）
- アクセス属性（RW/RO/WO/W1C等）を正確に指定する
- アドレスは4バイト境界にアライメントする（妥当性確認で検出可能）

## 5. 検証情報を積極的に書く

`@expect`、`@assert`、`@coverage` はテストベンチ生成の入力になります。

```systemverilog
// @expect ctrl_reg == 0x00 after reset
// @expect status_reg[0] == 1 when processing

// @assert valid |-> ##[1:3] ready
// @assert !error throughout operation

// @coverage state transitions
// @coverage register access patterns

// @constraint addr inside {[0:0xFF]}
```

これらのアノテーションにより、テストベンチに以下が自動生成されます。
- `@expect` → 初期値チェックや期待値確認のテストシーケンス
- `@assert` → SVAプロパティ
- `@coverage` → カバレッジグループ

## 6. `@todo` でタスクを管理する

未実装箇所や改善点を `@todo` でマークすると、ドキュメントの「TODO」セクションに一覧表示されます。

```systemverilog
// @todo エラーハンドリングを追加
// @todo パイプライン段数を設定可能にする
// @todo バーストアクセス対応
```

`shiori check` で未アノテーション要素も検出できるため、段階的な導入に活用できます。

## 7. AIとの協業を意識する

栞アノテーションはAI（LLM）が読み書きすることを前提に設計されています。

**AIが理解しやすい記述:**
```systemverilog
// @module UART送受信コントローラ
// @brief RS-232C準拠のUART送受信を行うモジュール
// @detail
// ボーレート: 9600/115200bps選択可能
// データビット: 8bit固定
// パリティ: なし
// ストップビット: 1bit
```

**ポイント:**
- `@brief` は1行で機能を要約する
- `@detail` に前提条件や制約を明記する
- `@protocol` で準拠プロトコルを明示する
- パラメータには `@param` で意味を説明する

## 8. CI/CDに組み込む

`shiori check --strict --json` をCI/CDパイプラインに組み込むことで、アノテーションの品質を自動的に維持できます。

```yaml
# GitHub Actions の例
- name: Shiori Check
  run: npx shiori check src/my_module.sv --strict --json
```

`--strict` フラグにより、警告もエラーとして扱われるため、アノテーション漏れを検出できます。

## 9. メモリマップを体系的に記述する

メモリマップは設計の重要な情報です。`@register`（単一レジスタ）と`@memory`（メモリブロック）を使い分けて、アドレス空間を体系的に記述しましょう。

```systemverilog
// レジスタ: 個別のコントロール/ステータスレジスタ
// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW モジュール有効化
logic [31:0] ctrl_reg;

// メモリブロック: まとまったメモリ空間
// @memory DATA_RAM
// @address 0x1000
// @size 4KB
// @depth 1024
// @access RW
logic [31:0] data_ram [0:1023];
```

**ポイント:**
- `@register` + `@address` + `@field`: コントロール/ステータスレジスタに使用
- `@memory` + `@address` + `@size` + `@depth`: RAM/ROM/FIFO等のメモリブロックに使用
- `@offset` を使ってグループ単位でベースアドレスを設定し、階層的なアドレス空間を表現

## 10. CDCと割り込みを明示する

クロックドメイン交差（CDC）と割り込み信号は、設計レビューと検証で特に注意が必要な箇所です。`@cdc` と `@interrupt` で明示的にマークしましょう。

```systemverilog
// CDC信号には必ず同期方式を明記
// @signal 設定値転送
// @cdc handshake clk_cpu -> clk_dsp
// @domain clk_dsp
logic [31:0] config_sync;

// 割り込み信号にはトリガ種別を明記
// @port エラー通知
// @interrupt edge_pos
output logic err_irq;
```

**ポイント:**
- 単一ビット信号: `sync_2ff`（2段FFシンクロナイザ）
- データバス: `fifo`（非同期FIFO）または `handshake`（ハンドシェイク同期）
- カウンタ値: `gray`（グレイコード同期）
- パルス信号: `pulse`（パルス同期）
- `@domain` と `@cdc` を組み合わせて、信号の所属と転送方法を明確に
