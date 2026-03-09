# 修飾子リファレンス

栞アノテーションは `@修飾子名 引数` の形式で、ソースコードのコメント内に記述します。本リファレンスでは、全52修飾子の構文・引数・適用ルールを詳細に解説します。

## 基本構文

```ebnf
annotation      = "@" modifier_name [ ws argument ] ;
modifier_name   = letter { letter | "_" } ;        (* [a-zA-Z_]+ *)
argument        = text_argument | structured_argument ;
text_argument   = { any_char - newline } ;          (* Unicode文字を含む自由テキスト *)
structured_argument = key_value { "," ws key_value } ;
key_value       = key ":" ws value ;

ws              = ( " " | "\t" ) { " " | "\t" } ;
identifier      = ( letter | "_" ) { letter | digit | "_" } ;
number          = integer | hex_number | float_number ;
integer         = digit { digit } ;
hex_number      = "0x" hex_digit { hex_digit } ;
```

**基本ルール:**
- `@`で始まる修飾子名は `[a-zA-Z_]+` のパターンに一致する必要がある
- メールアドレス等の `@` は修飾子として認識されない
- 基本は1行に1つの修飾子を記述する（1行複数修飾子にも対応、後述）
- 未知の修飾子（`@xxx`）は警告を出力し、処理を継続する
- 全ての修飾子は省略可能（省略時はIRのフィールドが `null` になる）

## 記述位置

### プレフィックス（行頭コメント）

コード行の直前のコメント行に記述し、次のコード要素に適用される。

```systemverilog
// @port 入力データ
input logic [7:0] data_in
```

### インライン（行末コメント）

コード行末のコメントに記述し、その行のコード要素に適用される。

```systemverilog
input logic [7:0] data_in  // @port 入力データ
```

### ブロック（連続コメント行）

連続するコメント行のアノテーションは、まとまって次のコード要素に適用される。

```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW 有効化
logic [31:0] ctrl_reg;
```

### 言語別コメント記法

| 言語 | 要素向け | ファイル全体向け |
|------|---------|----------------|
| SystemVerilog | `// @修飾子`, `/* @修飾子 */` | `// @修飾子` |
| IRIS | `/// @修飾子` | `//! @修飾子` |

### 1行複数修飾子

1行のコメント内に複数の修飾子をスペース区切りで記述できます。既知の修飾子名（KNOWN_MODIFIERS）がバウンダリとして認識され、自動的に分割されます。

```systemverilog
// @port CDC入力データ @domain clk_fast @cdc async_fifo
input logic [7:0] cdc_data_in;

// @clock 100MHz @domain sys_clk
input logic clk;
```

**ルール:**
- ` @既知修飾子名` の組み合わせ（スペース + `@` + 既知修飾子名）のみが分割対象
- 未知の修飾子名（例: `@unknown`）では分割されず、前の修飾子の引数の一部として扱われる
- 修飾子名の部分一致では分割しない（例: `@portable` は `@port` とは認識されない）
- `@detail` の複数行継続行との共存: 継続行はそのまま動作する

---

## モジュール・ファイル記述修飾子

### `@module` — モジュールの説明

モジュール宣言の直前に記述し、モジュールの名前や概要を示す。

**構文:**
```ebnf
module_anno = "@module" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（Unicode可） |
| 必須 | いいえ（省略可） |
| デフォルト | なし（省略時はモジュール名がそのまま使用される） |

**適用対象:** モジュール宣言（`module`/`mod`）の直前

**ツール連携:**
- `gen-doc`: モジュール仕様書の見出し（`# モジュール名`）として使用
- `gen-src`: 生成されるソースのアノテーションコメントとして出力
- `check`: `@file`との排他チェック

**記述例:**
```systemverilog
// @module AXI-Lite Slave Controller           ← 正しい
// @module                                     ← 警告（引数なし）
```

```
/// @module AXI-Lite Slave Controller          ← IRIS
```

**排他:** `@file`（同一ブロック内で併用不可）

---

### `@brief` — 簡潔な説明

モジュールまたはファイルの1行の要約文。

**構文:**
```ebnf
brief_anno = "@brief" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（1行） |
| 必須 | いいえ |
| 推奨 | 50文字以内の簡潔な説明 |

**前提修飾子:** `@module` または `@file`

**ツール連携:**
- `gen-doc`: モジュール概要セクションに表示

**記述例:**
```systemverilog
// @module AXI-Lite Slave Controller
// @brief AXI-Liteバスのスレーブ側を実装するモジュール    ← 正しい
```

---

### `@detail` — 詳細な説明（複数行）

詳細な説明文。Markdown記法およびMermaid記法を使用可能。

**構文:**
```ebnf
detail_anno = "@detail" [ ws text_argument ] ;
(* @detailの後に続く、@で始まらないコメント行は継続行として扱われる *)
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（複数行可） |
| 継続ルール | `@detail`の後に続くコメント行で、`@`で始まらない行は全て`@detail`の継続行 |
| Markdown | 使用可能（リスト、コードブロック、表、Mermaid等） |

**前提修飾子:** `@module` または `@file`

**ツール連携:**
- `gen-doc`: モジュール詳細セクションにMarkdownとして出力

**記述例:**
```systemverilog
// @detail
// このモジュールはAXI-Liteプロトコルに準拠した
// スレーブインターフェースを提供する。
// 4つのレジスタ（CTRL, STATUS, DATA, IRQ）を持つ。
//
// ## 特徴
// - 32ビットデータバス
// - 最大256バイトのアドレス空間
```

**継続行の終了条件:**
- 次の `@` で始まる修飾子行が現れた場合
- 空のコメント行（`//` のみ）が現れた場合
- コメントブロック自体が終了した場合

**注意:** 空行があると継続が終了するため、Markdown段落間に空行を入れる場合は注意が必要です。

---

### `@version` — バージョン情報

**構文:**
```ebnf
version_anno = "@version" ws semver ;
semver       = digit { digit } "." digit { digit } "." digit { digit } ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | セマンティックバージョニング形式 |
| 形式 | `MAJOR.MINOR.PATCH`（例: `1.0.0`, `2.3.1`） |
| 必須 | いいえ |

**前提修飾子:** `@module`

**ツール連携:**
- `gen-doc`: モジュール概要にバージョン表示

**記述例:**
```systemverilog
// @version 1.0.0        ← 正しい
// @version 2.3.1        ← 正しい
// @version 1.0          ← 非推奨（PATCHなし）
// @version v1.0.0       ← 非推奨（接頭辞v）
```

---

### `@author` — 作成者

**構文:**
```ebnf
author_anno = "@author" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 例 | 個人名、チーム名、メールアドレス付き等 |

**前提修飾子:** `@module`

**ツール連携:**
- `gen-doc`: モジュール概要に作成者表示

**記述例:**
```systemverilog
// @author Shiori Team
// @author Taro Yamada <taro@example.com>
```

---

### `@file` — ファイルの説明

ファイル全体に対する説明。ファイル先頭に記述する。

**構文:**
```ebnf
file_anno = "@file" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 記述位置 | ファイルの先頭（最初のコメントブロック内） |

**排他:** `@module`（`@file`はファイル全体、`@module`はモジュール宣言に対する修飾子）

**ツール連携:**
- `gen-doc`: ドキュメント冒頭のファイル情報セクション
- `gen-src`: SV では `// @file`、IRIS では `//! @file` として出力

**記述例:**

SystemVerilog:
```systemverilog
// @file AXI-Lite Slave Controller実装ファイル
```

IRIS（`//!`コメントを使用）:
```
//! @file AXI-Lite Slave Controller実装ファイル
```

---

### `@license` — ライセンス情報

**構文:**
```ebnf
license_anno = "@license" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 例 | `MIT`, `Apache-2.0`, `BSD-3-Clause`, `Proprietary` 等 |

**前提修飾子:** `@file`（`@file`と同じブロック内で使用）

**ツール連携:**
- `gen-doc`: ファイル情報セクションにライセンス表示
- `gen-src`: SV では `// @license`、IRIS では `//! @license` として出力

**記述例:**
```systemverilog
// @file AXI-Lite実装
// @license MIT
```

---

## ポート・信号記述修飾子

### `@port` — ポートの説明

ポート宣言に対する説明文。

**構文:**
```ebnf
port_anno = "@port" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | `input`/`output`/`inout` ポート宣言 |
| 記述位置 | ポート宣言の行末（インライン）または直前行（プレフィックス） |

**排他:** `@signal`

**ツール連携:**
- `gen-doc`: ポート一覧テーブルの「説明」列
- `check`: アノテーション付与率の計算
- `gen-src`: ポート行末のアノテーションコメントとして出力

**記述例:**
```systemverilog
input  logic [7:0] data_in,   // @port 入力データ               ← インライン
output logic [7:0] data_out,  // @port 出力データ               ← インライン

// @port 制御信号                                               ← プレフィックス
input  logic enable
```

---

### `@signal` — 内部信号の説明

モジュール内部信号の説明。

**構文:**
```ebnf
signal_anno = "@signal" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | 内部信号宣言（`logic`, `wire`, `reg`, `let`） |

**排他:** `@port`

**ツール連携:**
- `gen-doc`: 内部信号一覧テーブルの「説明」列
- `check`: アノテーション付与率の計算

**記述例:**
```systemverilog
// @signal ステートマシンの現在状態
logic [2:0] current_state;

logic [7:0] counter;  // @signal カウント値
```

---

### `@clock` — クロック信号の指定

クロックポートに付与する。周波数と説明を引数に指定できる。

**構文:**
```ebnf
clock_anno = "@clock" ws [ frequency ] [ ws text_argument ] ;
frequency  = number freq_unit ;
freq_unit  = "Hz" | "KHz" | "MHz" | "GHz" ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 第1引数 | 周波数（省略可） |
| 第2引数 | 説明テキスト（省略可） |
| 周波数の形式 | `<数値><単位>` — 単位は `Hz`, `KHz`, `MHz`, `GHz` |
| 数値 | 整数または浮動小数点数（例: `100MHz`, `1.5GHz`, `48KHz`） |

**排他:** `@reset`（同一ポートに`@clock`と`@reset`は併用不可）

**ツール連携:**
- `gen-doc`: ポート一覧でクロック信号として表示
- `gen-tb`: **周波数から半周期を自動計算してクロック生成コードを出力**
  - 100MHz → `always #5 clk = ~clk;`（半周期5ns）
  - 50MHz → `always #10 clk = ~clk;`（半周期10ns）
  - 1GHz → `always #0.5 clk = ~clk;`（半周期0.5ns）
- `gen-src`: IRIS出力時に `clock` 型として生成

**周波数→半周期の変換表:**

| 周波数 | 半周期 |
|--------|--------|
| 1GHz | 0.5ns |
| 500MHz | 1ns |
| 100MHz | 5ns |
| 50MHz | 10ns |
| 10MHz | 50ns |
| 1MHz | 500ns |
| 100KHz | 5000ns |

**記述例:**
```systemverilog
input logic clk       // @clock 100MHz                    ← 周波数のみ
input logic clk       // @clock 100MHz システムクロック    ← 周波数 + 説明
input logic clk_fast  // @clock 1.5GHz 高速クロック       ← 小数点付き
input logic clk       // @clock                           ← 周波数省略（tb-genでクロック生成なし）
```

```
in clk: clock,        /// @clock 100MHz                   ← IRIS
```

**誤った記述例:**
```systemverilog
input logic clk  // @clock 100                            ← 単位なし（テキストとして扱われる）
```

---

### `@reset` — リセット信号の指定

リセットポートに付与する。極性と同期方式を指定する。

**構文:**
```ebnf
reset_anno = "@reset" ws reset_type "," ws reset_sync ;
reset_type = "active_high" | "active_low" ;
reset_sync = "sync" | "async" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| 極性 | `active_high` | リセット信号がHIGHでアクティブ |
|      | `active_low` | リセット信号がLOWでアクティブ |
| 同期方式 | `sync` | 同期リセット |
|          | `async` | 非同期リセット |

**形式:** `<極性>, <同期方式>` — カンマ区切り、順序は極性が先

**排他:** `@clock`

**ツール連携:**
- `gen-doc`: ポート一覧でリセット信号として表示
- `gen-tb`: **極性・同期方式に応じたリセットシーケンスを自動生成**
  - `active_low, async` → `rst_n = 0; #100; rst_n = 1;`
  - `active_high, sync` → `rst = 1; @(posedge clk); rst = 0;`
- `gen-src`: IRIS出力時に `reset` 型として生成

**記述例:**
```systemverilog
input logic rst_n  // @reset active_low, async             ← 非同期ローアクティブ
input logic rst    // @reset active_high, sync              ← 同期ハイアクティブ
```

**誤った記述例:**
```systemverilog
input logic rst_n  // @reset low, async                    ← "low"は無効（"active_low"が正しい）
input logic rst_n  // @reset active_low async              ← カンマなし
input logic rst_n  // @reset async, active_low             ← 順序逆（極性が先）
```

---

### `@param` — パラメータの説明

パラメータ（定数）の説明。

**構文:**
```ebnf
param_anno = "@param" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | `parameter`/`localparam` 宣言（SV）、パラメータ宣言（IRIS） |

**ツール連携:**
- `gen-doc`: パラメータ一覧テーブルの「説明」列
- `gen-src`: パラメータ行末のアノテーションコメントとして出力

**記述例:**
```systemverilog
parameter ADDR_WIDTH = 8,   // @param アドレスバス幅
parameter DATA_WIDTH = 32   // @param データバス幅
```

```
ADDR_WIDTH: u32 = 8,  /// @param アドレスバス幅            ← IRIS
```

---

### `@width` — ビット幅の明示

ポート、信号、またはメモリブロックのビット幅（データバス幅）を明示的に指定する。

**構文:**
```ebnf
width_anno = "@width" ws integer ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 正の整数 |
| 単位 | ビット |
| 例 | `8`, `32`, `1` |

**前提修飾子:** `@port`、`@signal`、または `@memory`（補足情報として使用）

**ツール連携:**
- `check`: **宣言されたビット幅と実装の一致を検証**（`width-mismatch`チェック）
  - 例: `@width 8` と `logic [7:0]`（8ビット）→ 一致
  - 例: `@width 8` と `logic [15:0]`（16ビット）→ エラー

**記述例:**
```systemverilog
// @width 8
input logic [7:0] data_in      ← 一致（OK）

// @width 16
input logic [7:0] data_in      ← 不一致（checkでエラー）
```

---

### `@range` — 値の有効範囲

信号の値の有効範囲を指定する。

**構文:**
```ebnf
range_anno = "@range" ws range_expr ;
range_expr = value ".." value ;
value      = number | identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 形式 | `<最小値>..<最大値>` |
| 値の型 | 整数、16進数、識別子 |
| 例 | `0..255`, `0..0xFF`, `0..MAX_VAL` |

**前提修飾子:** `@port` または `@signal`

**ツール連携:**
- `check`: **範囲がビット幅を超えていないか検証**（`range-exceeds-width`チェック）
  - 例: `@range 0..255` + 8ビット信号 → OK（255 < 2^8）
  - 例: `@range 0..1024` + 8ビット信号 → エラー（1024 > 255）

**記述例:**
```systemverilog
// @range 0..255
input logic [7:0] data_in

// @range 0..0xFF
logic [7:0] status;
```

**誤った記述例:**
```systemverilog
// @range 0-255        ← ".."ではなく"-"（形式エラー）
// @range 255..0       ← 最小値 > 最大値（非推奨）
```

---

### `@default` — デフォルト値

ポートや信号のデフォルト値（リセット値や初期値）を指定する。

**構文:**
```ebnf
default_anno = "@default" ws value ;
value        = number | string | identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 数値、16進数、識別子 |
| 例 | `0`, `0xFF`, `1'b0`, `IDLE` |

**記述例:**
```systemverilog
// @default 0
logic [7:0] counter;

// @default 0xFF
logic [7:0] mask;
```

---

## 型定義修飾子

### `@enum` — 列挙型の説明

enum型宣言に対する説明。

**構文:**
```ebnf
enum_anno = "@enum" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | `typedef enum`（SV）、`enum`（IRIS）宣言 |

**排他:** `@struct`

**ツール連携:**
- `gen-doc`: 型定義セクションにenum一覧を表示
- `gen-src`: enum型定義を生成

**記述例:**
```systemverilog
// @enum ステートマシンの状態定義
typedef enum logic [2:0] {
    S_IDLE, S_ADDR, S_DATA, S_RESP
} state_t;
```

```
/// @enum ステートマシンの状態定義                          ← IRIS
enum state_t: bit<3> {
    S_IDLE = 3'b000,
}
```

---

### `@struct` — 構造体の説明

struct型宣言に対する説明。

**構文:**
```ebnf
struct_anno = "@struct" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | `typedef struct packed`（SV）、`struct`（IRIS）宣言 |

**排他:** `@enum`

**ツール連携:**
- `gen-doc`: 型定義セクションにstruct一覧を表示
- `gen-src`: struct型定義を生成

**記述例:**
```systemverilog
// @struct パケットヘッダ情報
typedef struct packed {
    logic [7:0] addr;
    logic [7:0] data;
} packet_t;
```

---

### `@member` — 型メンバーの説明

enum/structのメンバーに対する説明。

**構文:**
```ebnf
member_anno = "@member" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | enumの各値、structの各フィールド |
| 記述位置 | メンバー行末のインラインコメント |

**前提修飾子:** `@enum` または `@struct`

**ツール連携:**
- `gen-doc`: 型定義テーブルの各メンバーの「説明」列

**記述例:**
```systemverilog
typedef enum logic [2:0] {
    S_IDLE  = 3'b000,  // @member アイドル状態
    S_WADDR = 3'b001,  // @member 書き込みアドレス受付
    S_WDATA = 3'b010,  // @member 書き込みデータ受付
    S_WRESP = 3'b011   // @member 書き込み応答
} state_t;
```

---

## 機能・動作記述修飾子

### `@function` — 機能ブロックの説明

always/comb/syncブロックに対する機能の説明。

**構文:**
```ebnf
function_anno = "@function" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 適用対象 | `always_ff`, `always_comb`（SV）、`sync()`, `comb`（IRIS）ブロック |

**ツール連携:**
- `gen-doc`: 機能ブロック一覧セクション
- `gen-src`: alwaysブロック骨格にTODOコメント付きで生成

**記述例:**
```systemverilog
// @function アドレスデコード処理
always_comb begin
    // ...
end

// @function レジスタ書き込み処理
always_ff @(posedge clk or negedge rst_n) begin
    // ...
end
```

---

### `@behavior` — 動作の説明

機能ブロックの具体的な動作内容を記述する。

**構文:**
```ebnf
behavior_anno = "@behavior" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 用途 | `@function`の補足として動作の詳細を説明 |

**前提修飾子:** `@function`

**ツール連携:**
- `gen-doc`: 機能ブロック一覧の「動作」列

**記述例:**
```systemverilog
// @function レジスタ書き込み処理
// @behavior clk立ち上がりでデータをレジスタに書き込む
always_ff @(posedge clk or negedge rst_n) begin
```

---

### `@timing` — タイミング制約

セットアップ時間、ホールド時間などのタイミング制約を構造化形式で記述する。

**構文:**
```ebnf
timing_anno  = "@timing" ws timing_spec { "," ws timing_spec } ;
timing_spec  = timing_type ":" ws number time_unit ;
timing_type  = "setup" | "hold" | "clock_to_q" | "propagation" ;
time_unit    = "ps" | "ns" | "us" | "ms" | "cycles" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| タイミング種別 | `setup` | セットアップ時間 |
|               | `hold` | ホールド時間 |
|               | `clock_to_q` | クロック→出力遅延 |
|               | `propagation` | 伝搬遅延 |
| 時間単位 | `ps`, `ns`, `us`, `ms` | 絶対時間 |
|          | `cycles` | クロックサイクル数 |

**形式:** `<種別>: <数値><単位>` をカンマ区切りで複数指定可能

**前提修飾子:** `@function`

**ツール連携:**
- `gen-doc`: 機能ブロック一覧の「タイミング」列

**記述例:**
```systemverilog
// @timing setup: 2ns, hold: 1ns                  ← 複数指定
// @timing clock_to_q: 3ns                         ← 単一指定
// @timing propagation: 5ns                        ← 伝搬遅延
// @timing setup: 1cycles, hold: 0.5cycles         ← サイクル単位
```

**誤った記述例:**
```systemverilog
// @timing 2ns, 1ns                                ← 種別名なし
// @timing setup 2ns                               ← コロンなし
// @timing setup: 2                                ← 単位なし
```

---

### `@latency` — レイテンシ情報

処理のレイテンシ（遅延）を記述する。

**構文:**
```ebnf
latency_anno = "@latency" ws number ws time_unit ;
time_unit    = "ps" | "ns" | "us" | "ms" | "cycles" ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 数値 | 整数または浮動小数点数 |
| 単位 | `ps`, `ns`, `us`, `ms`, `cycles` |
| 形式 | `<数値> <単位>` — 数値と単位の間に空白 |

**前提修飾子:** `@function`

**ツール連携:**
- `gen-doc`: 機能ブロック一覧の「レイテンシ」列

**記述例:**
```systemverilog
// @latency 3 cycles                               ← サイクル数
// @latency 0 cycles                               ← 組み合わせ回路（0サイクル）
// @latency 10 ns                                  ← 絶対時間
```

---

### `@throughput` — スループット情報

処理のスループットを記述する。

**構文:**
```ebnf
throughput_anno = "@throughput" ws number ws throughput_unit ;
throughput_unit = "data/cycle" | "bit/cycle" | text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 数値 | 整数または浮動小数点数 |
| 単位 | `data/cycle`, `bit/cycle`、または自由テキスト |
| 形式 | `<数値> <単位>` |

**前提修飾子:** `@function`

**記述例:**
```systemverilog
// @throughput 1 data/cycle
// @throughput 32 bit/cycle
// @throughput 0.5 data/cycle                      ← 2サイクルに1データ
```

---

### `@domain` — クロックドメインの指定

信号、ポート、またはメモリブロックが属するクロックドメインを指定する。

**構文:**
```ebnf
domain_anno = "@domain" ws identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 識別子（クロック信号名またはドメイン名） |
| 形式 | `[a-zA-Z_][a-zA-Z0-9_]*` |
| 例 | `clk_sys`, `clk_fast`, `axi_clk` |

**ツール連携:**
- `gen-doc`: ポート/信号一覧のクロックドメイン列

**記述例:**
```systemverilog
// @domain clk_sys
logic [7:0] data_sync;

// @domain clk_fast
logic [7:0] data_fast;
```

---

### `@protocol` — 準拠プロトコルの指定

モジュールが準拠するプロトコルを指定する。

**構文:**
```ebnf
protocol_anno = "@protocol" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 例 | `AXI4-Lite`, `AXI4-Stream`, `Wishbone`, `APB`, `SPI`, `I2C` |

**前提修飾子:** `@module` または `@group`

**ツール連携:**
- `gen-doc`: モジュール概要にプロトコル情報を表示

**記述例:**
```systemverilog
// @protocol AXI4-Lite
// @protocol AXI4-Stream, Version 1.0
```

---

### `@fsm` — ステートマシンの定義

FSMの状態一覧と初期状態を構造化形式で定義する。

**構文:**
```ebnf
fsm_anno        = "@fsm" ws fsm_spec ;
fsm_spec        = "states:" ws identifier_list ";" ws "init:" ws identifier ;
identifier_list = identifier { "," ws identifier } ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| `states:` | カンマ区切りの状態名リスト |
| `init:` | 初期状態名（`states:`のいずれかと一致すること） |
| 区切り | `states:`と`init:`はセミコロン`;`で区切る |

**形式:** `states: <状態1>, <状態2>, ...; init: <初期状態>`

**ツール連携:**
- `gen-doc`: **Mermaid形式の状態遷移図を自動生成**
- `gen-src`: **FSM骨格コード（typedef enum, always_ff, always_comb + case文）を自動生成**
- `gen-tb`: FSM関連の信号宣言

**記述例:**
```systemverilog
// @fsm states: S_IDLE, S_ADDR, S_DATA, S_RESP; init: S_IDLE    ← 正しい
// @fsm states: IDLE, RUN, DONE; init: IDLE                      ← 正しい
```

**誤った記述例:**
```systemverilog
// @fsm S_IDLE, S_ADDR, S_DATA                  ← "states:"キーワードなし
// @fsm states: S_IDLE S_ADDR; init: S_IDLE      ← カンマなし
// @fsm states: S_IDLE, S_ADDR; init: S_UNKNOWN  ← 初期状態がstatesに含まれない
// @fsm states: S_IDLE, S_ADDR                   ← "init:"なし
```

**gen-srcで生成されるSVコード骨格:**
```systemverilog
// @fsm states: IDLE, RUN, DONE; init: IDLE
typedef enum logic [1:0] {
    IDLE,
    RUN,
    DONE
} main_t;

main_t main_state, main_next;

always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)
        main_state <= IDLE;
    else
        main_state <= main_next;
end

always_comb begin
    main_next = main_state;
    case (main_state)
        IDLE: begin
            // TODO: IDLEの遷移ロジック
        end
        RUN: begin
            // TODO: RUNの遷移ロジック
        end
        DONE: begin
            // TODO: DONEの遷移ロジック
        end
        default: main_next = IDLE;
    endcase
end
```

---

### `@scenario` — 動作シーケンスの記述

信号の時系列的な動作シーケンスを自由テキストまたは矢印記法で記述する。

**構文:**
```ebnf
scenario_anno = "@scenario" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 推奨形式 | `ラベル: 条件 -> ラベル: 条件 -> ...` の矢印記法 |

**ツール連携:**
- `gen-doc`: シナリオセクションに動作シーケンスを表示

**記述例:**
```systemverilog
// @scenario 書き込みシーケンス
// REQ: awvalid=1 -> ACK: awready=1 -> wvalid=1 -> wready=1 -> bvalid=1 -> bready=1

// @scenario リセットシーケンス
// RESET: rst_n=0 -> IDLE: rst_n=1, 全レジスタ=0
```

---

## レジスタ記述修飾子

### `@register` — レジスタの定義

レジスタ名を定義する。通常 `@address`、`@field` と組み合わせて使用する。

**構文:**
```ebnf
register_anno = "@register" ws identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 識別子（レジスタ名） |
| 命名規則 | 大文字スネークケース推奨（例: `CTRL_REG`, `STATUS_REG`） |
| 形式 | `[a-zA-Z_][a-zA-Z0-9_]*` |

**ツール連携:**
- `gen-doc`: レジスタマップセクションにレジスタ一覧テーブルを生成
- `gen-tb`: レジスタアクセスタスクを自動生成（RW/RO/WO/W1C別テスト）
- `gen-src`: レジスタ信号宣言を生成

**記述例:**
```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW 有効化
logic [31:0] ctrl_reg;
```

---

### `@address` — アドレスマッピング

レジスタのメモリマップアドレスを16進数で指定する。

**構文:**
```ebnf
address_anno = "@address" ws hex_number ;
hex_number   = "0x" hex_digit { hex_digit } ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 16進数（`0x`プレフィックス必須） |
| アライメント | 4バイト境界推奨（checkで検証可能） |
| 例 | `0x00`, `0x04`, `0x08`, `0x0C`, `0x100` |

**前提修飾子:** `@register`

**ツール連携:**
- `gen-doc`: レジスタマップのアドレス列
- `gen-tb`: レジスタアクセステストのアドレス指定
- `check`:
  - **`address-overlap`**: アドレス重複検出
  - **`address-alignment`**: 4バイト境界のアライメント検証

**記述例:**
```systemverilog
// @register CTRL_REG
// @address 0x00          ← 正しい（4バイト境界）

// @register STATUS_REG
// @address 0x04          ← 正しい（4バイト境界）

// @register DATA_REG
// @address 0x03          ← 警告（4バイト境界でない）
```

**誤った記述例:**
```systemverilog
// @address 00            ← "0x"プレフィックスなし（テキスト扱い）
// @address 4             ← 10進数（"0x04"が正しい）
```

---

### `@field` — レジスタフィールド

レジスタ内のビットフィールドを定義する。**最も構造化された修飾子**であり、4つの引数を持つ。

**構文:**
```ebnf
field_anno  = "@field" ws bit_range ws identifier ws access_type ws text_argument ;
bit_range   = "[" integer [ ":" integer ] "]" ;
access_type = "RW" | "RO" | "WO" | "W1C" | "W1S" | "RC" | "RS" ;
```

**引数（4つ、全て必須）:**

| 順序 | 名前 | 形式 | 説明 |
|------|------|------|------|
| 1 | ビット範囲 | `[high:low]` または `[bit]` | フィールドのビット位置 |
| 2 | フィールド名 | 識別子 | フィールドの名前 |
| 3 | アクセス属性 | 下表参照 | 読み書きの属性 |
| 4 | 説明 | 自由テキスト | フィールドの説明 |

**ビット範囲の形式:**

| 形式 | 意味 | 例 |
|------|------|-----|
| `[N]` | 単一ビット | `[0]`, `[7]`, `[31]` |
| `[H:L]` | ビット範囲（H >= L） | `[7:0]`, `[31:16]`, `[3:2]` |

**アクセス属性の詳細:**

| 属性 | 正式名 | ソフトウェアからの動作 | テストベンチでの検証 |
|------|--------|---------------------|-------------------|
| `RW` | Read-Write | 読み書き可能 | 書き込み値を読み戻し確認 |
| `RO` | Read-Only | 読み出し専用、書き込み無視 | 書き込んでも値が変化しないことを確認 |
| `WO` | Write-Only | 書き込み専用、読み出し値は不定 | 書き込み後に副作用を確認 |
| `W1C` | Write-1-to-Clear | 1を書くとクリア（0になる） | 1書き込み後に0になることを確認 |
| `W1S` | Write-1-to-Set | 1を書くとセット（1になる） | 1書き込み後に1になることを確認 |
| `RC` | Read-Clear | 読み出すとクリア | 読み出し後に0になることを確認 |
| `RS` | Read-Set | 読み出すとセット | 読み出し後に1になることを確認 |

**前提修飾子:** `@register`

**ツール連携:**
- `gen-doc`: レジスタマップテーブルのフィールド行
- `gen-tb`: **アクセス属性別のテストシーケンスを自動生成**
- `check`:
  - **`field-overlap`**: フィールド間のビット範囲重複検出
  - **`malformed-field`**: フィールド形式の妥当性検証

**記述例:**
```systemverilog
// @register CTRL_REG
// @address 0x00
// @field [0]    ENABLE   RW   モジュール有効化
// @field [1]    IRQ_EN   RW   割り込み有効化
// @field [7:2]  MODE     RW   動作モード
// @field [31:8] RESERVED RO   予約（常に0）
logic [31:0] ctrl_reg;

// @register IRQ_REG
// @address 0x0C
// @field [0] IRQ_STATUS W1C 割り込みステータス     ← W1C: 1書き込みでクリア
logic [31:0] irq_reg;
```

**誤った記述例:**
```systemverilog
// @field ENABLE RW 有効化            ← ビット範囲なし
// @field [0] ENABLE 有効化           ← アクセス属性なし
// @field [0] ENABLE XX 有効化        ← "XX"は無効なアクセス属性
// @field [0:7] ENABLE RW 有効化      ← 範囲逆（H < L）
```

---

### `@value` — 値の意味記述

ポート、信号、レジスタフィールドに対して、特定の値が持つ意味を記述する。`@enum` + `@member` とは異なり、型定義を伴わない簡易な値説明に使用する。

**構文:**
```ebnf
value_anno = "@value" ws value_expr ws text_argument ;
value_expr = integer | hex_number | binary_literal | identifier ;
```

**引数（2つ、全て必須）:**

| 順序 | 名前 | 形式 | 説明 |
|------|------|------|------|
| 1 | 値式 | 整数、16進数（`0x...`）、2進リテラル（例: `4'b1010`）、識別子 | 対象となる値 |
| 2 | 説明 | 自由テキスト | その値の意味 |

**前提修飾子:** `@port`、`@signal`、または `@field`

**複数指定:** 同一のポート・信号・フィールドに対して複数の `@value` を記述可能

**`@enum` + `@member` との違い:**
- `@enum` + `@member` は型定義（`typedef enum`）に対して使用する
- `@value` は型定義を伴わない、ポート・信号・フィールドの値説明に使用する

**ツール連携:**
- `gen-doc`: ポート/信号/フィールドの値一覧テーブルを生成
- `check`: `value_expr` の重複検出

**記述例:**
```systemverilog
// @port ステータス出力
// @value 0x00 正常
// @value 0x01 ビジー
// @value 0xFF エラー
output logic [7:0] status;

// @register CTRL_REG
// @address 0x00
// @field [0] ENABLE RW タイマー有効化
// @value 0 タイマー停止
// @value 1 タイマー動作中
logic [31:0] ctrl_reg;
```

---

### `@access` — アクセス属性

レジスタ全体のデフォルトアクセス属性を指定する。

**構文:**
```ebnf
access_anno = "@access" ws access_type ;
access_type = "RW" | "RO" | "WO" | "W1C" | "W1S" | "RC" | "RS" ;
```

**引数:**

| 項目 | 有効な値 |
|------|---------|
| アクセス属性 | `RW`, `RO`, `WO`, `W1C`, `W1S`, `RC`, `RS` |

**前提修飾子:** `@register`

**記述例:**
```systemverilog
// @register STATUS_REG
// @access RO
```

---

## 検証関連修飾子

### `@testbench` — テストベンチ生成ヒント

テストベンチ生成時のパラメータやヒントを指定する。

**構文:**
```ebnf
testbench_anno = "@testbench" ws ( structured_argument | text_argument ) ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキストまたは構造化引数（`key: value`形式） |
| 例 | `クロック周期: 10ns`, `シミュレーション時間: 1000ns` |

**ツール連携:**
- `gen-tb`: テストベンチ生成のパラメータとして使用

**記述例:**
```systemverilog
// @testbench クロック周期: 10ns
// @testbench シミュレーション時間: 1us
```

---

### `@expect` — 期待値の指定

テストの期待値を記述する。自然言語またはSVA風の式で記述可能。

**構文:**
```ebnf
expect_anno = "@expect" ws expression ;
expression  = text_argument ;    (* 対象言語の式構文に準拠 *)
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（式または自然言語） |
| 推奨形式 | `<信号> == <値> <条件>` |

**ツール連携:**
- `gen-doc`: 検証情報セクションに期待値一覧を表示
- `gen-tb`: **期待値チェックコードを自動生成**（コメント付きの`$display`/`$error`文）

**記述例:**
```systemverilog
// @expect ctrl_reg == 0x00 after reset
// @expect status_reg[0] == 1 when processing
// @expect data_out == data_in after 3 cycles
```

---

### `@assert` — アサーション条件

SystemVerilog Assertion (SVA) 形式の検証条件を記述する。

**構文:**
```ebnf
assert_anno    = "@assert" ws sva_expression ;
sva_expression = text_argument ;    (* SVA構文に準拠 *)
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | SVA（SystemVerilog Assertion）式 |
| 使用可能な演算子 | `\|->`, `\|=>`, `##N`, `##[N:M]`, `$rose()`, `$fell()`, `$stable()` 等 |

**ツール連携:**
- `gen-doc`: 検証情報セクションにアサーション一覧
- `gen-tb`: **SVAプロパティとして自動生成**
  ```systemverilog
  property p_assert_0;
      @(posedge clk) awvalid && awready |-> ##1 wready;
  endproperty
  assert property (p_assert_0);
  ```

**記述例:**
```systemverilog
// @assert awvalid && awready |-> ##1 wready
// @assert valid |-> ##[1:3] ready
// @assert $rose(req) |-> ##[1:5] $rose(ack)
// @assert !error throughout operation
```

---

### `@coverage` — カバレッジポイント

カバレッジ収集のポイントを記述する。

**構文:**
```ebnf
coverage_anno = "@coverage" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |
| 例 | `state transitions`, `register access patterns`, `error conditions` |

**ツール連携:**
- `gen-doc`: 検証情報セクションにカバレッジポイント一覧
- `gen-tb`: **カバレッジグループとして自動生成**
  ```systemverilog
  covergroup cg_coverage @(posedge clk);
      // state transitions
  endgroup
  ```

**記述例:**
```systemverilog
// @coverage state transitions
// @coverage register access patterns
// @coverage all field combinations of CTRL_REG
```

---

### `@constraint` — 制約条件

入力信号の制約条件を記述する。ランダムテスト生成時の入力制約として使用。

**構文:**
```ebnf
constraint_anno = "@constraint" ws expression ;
expression      = text_argument ;    (* 対象言語の式構文に準拠 *)
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（SV制約式） |
| 使用可能な構文 | `inside`, 範囲指定 `{[min:max]}`, 論理式 |

**ツール連携:**
- `gen-doc`: 検証情報セクションに制約条件一覧

**記述例:**
```systemverilog
// @constraint awaddr inside {[0:0xFF]}
// @constraint wdata != 0
// @constraint burst_len inside {1, 4, 8, 16}
```

---

## 構造化修飾子

### `@group` / `@endgroup` — 信号グループ

関連するポートや信号をグループ化する。

**構文:**
```ebnf
group_anno    = "@group" ws identifier ;
endgroup_anno = "@endgroup" ;
```

**引数（`@group`）:**

| 項目 | 内容 |
|------|------|
| 型 | 識別子（グループ名） |
| 形式 | `[a-zA-Z_][a-zA-Z0-9_]*` |
| 命名規則 | アンダースコア区切り推奨（例: `AXI_Write_Channel`） |

**引数（`@endgroup`）:** なし（引数を取らない唯一の修飾子）

**制約:** ネスト不可（`@group`の中に`@group`は置けない。検出時はエラー）

**ツール連携:**
- `gen-doc`: ポート一覧でグループ単位の小見出しとして表示

**記述例:**
```systemverilog
// @group AXI_Write_Address_Channel
input  logic        awvalid,  // @port 書き込みアドレス有効
output logic        awready,  // @port 書き込みアドレス受付可能
input  logic [7:0]  awaddr,   // @port 書き込みアドレス
// @endgroup

// @group AXI_Write_Data_Channel
input  logic        wvalid,   // @port 書き込みデータ有効
output logic        wready,   // @port 書き込みデータ受付可能
input  logic [31:0] wdata,    // @port 書き込みデータ
// @endgroup
```

**誤った記述例:**
```systemverilog
// @group Outer
// @group Inner         ← エラー: ネスト不可
// @endgroup
// @endgroup
```

---

### `@ref` — 他要素への参照

他のモジュールや信号への参照を記述する。

**構文:**
```ebnf
ref_anno       = "@ref" ws qualified_name ;
qualified_name = identifier { "." identifier } ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 修飾名（ドット区切り） |
| 形式 | `モジュール名.信号名` または `モジュール名.レジスタ名` |
| 例 | `axi_lite_slave.STATUS_REG`, `uart.tx_data` |

**ツール連携:**
- `gen-doc`: 参照セクションにリンクとして表示

**記述例:**
```systemverilog
// @ref axi_lite_slave.STATUS_REG
// @ref uart_controller.baud_rate
// @ref top_module.clk_gen.pll_locked
```

---

### `@see` — 関連情報への参照

外部ドキュメントや関連資料への参照を記述する。

**構文:**
```ebnf
see_anno = "@see" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト（ファイルパス、URL、ドキュメント名等） |

**ツール連携:**
- `gen-doc`: 参照セクションに関連ドキュメントとして表示

**記述例:**
```systemverilog
// @see docs/axi_lite_spec.md
// @see https://developer.arm.com/documentation/ihi0022/latest
// @see AMBA AXI Protocol Specification
```

---

### `@todo` — 未実装・要改善箇所

未実装や改善が必要な箇所をマークする。

**構文:**
```ebnf
todo_anno = "@todo" ws text_argument ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 自由テキスト |

**ツール連携:**
- `gen-doc`: TODOセクションにタスク一覧として表示
- `gen-src`: TODOコメントとして出力

**記述例:**
```systemverilog
// @todo エラーハンドリングを追加
// @todo パイプライン段数を設定可能にする
// @todo バーストアクセスに対応
```

---

## メモリマップ拡充修飾子

### `@memory` — メモリブロック定義

RAM, ROM, FIFO等のまとまったメモリ空間を定義する。`@register`が単一レジスタを定義するのに対し、`@memory`はメモリブロック全体を定義する。

**構文:**
```ebnf
memory_anno = "@memory" ws identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 識別子（メモリブロック名） |
| 例 | `BUFFER_RAM`, `ROM_AREA`, `FIFO_BUF` |

**排他:** `@register`（同一コード要素に`@memory`と`@register`は併用不可）

**ツール連携:**
- `gen-doc`: メモリマップセクションにメモリブロックとして表示
- `gen-tb`: メモリ初期化・読み書きテストパターン生成（将来対応）

**記述例:**
```systemverilog
// @memory BUFFER_RAM
// @address 0x4000
// @size 16KB
// @depth 4096
// @access RW
// @detail 内部データの一時保存用SRAMエリア
logic [31:0] ram_data [0:4095];
```

```
/// @memory BUFFER_RAM                                      ← IRIS
/// @address 0x4000
/// @size 16KB
/// @depth 4096
/// @access RW
let ram_data: bit<32>[4096];
```

---

### `@size` — メモリ・アドレス空間サイズ

メモリ領域の総サイズをバイト単位で指定する。

**構文:**
```ebnf
size_anno = "@size" ws ( integer | float_number ) size_unit ;
size_unit = "B" | "KB" | "MB" | "GB" ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 数値 | 整数または浮動小数点数（16進数は不可） |
| 単位 | `B`（バイト）, `KB`（キロバイト）, `MB`（メガバイト）, `GB`（ギガバイト） |
| 形式 | `<数値><単位>` — 数値と単位の間にスペースなし |

**前提修飾子:** `@memory`

**ツール連携:**
- `gen-doc`: メモリマップセクションにサイズ情報を表示

**注意:** 16進数（`0x`）は使用不可。`0x10B`のように単位`B`と16進数末尾が曖昧になるため。

**記述例:**
```systemverilog
// @memory ROM_DATA
// @size 8KB                    ← 8キロバイト
// @size 1MB                    ← 1メガバイト
// @size 0.5KB                  ← 512バイト（浮動小数点可）
```

**誤った記述例:**
```systemverilog
// @size 0x1000                 ← 16進数は不可
// @size 4096                   ← 単位なし（テキストとして扱われる）
```

---

### `@depth` — メモリ深さ（エントリ数）

メモリのエントリ数（語数）を指定する。

**構文:**
```ebnf
depth_anno = "@depth" ws integer ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 整数（エントリ数） |
| 例 | `256`, `1024`, `4096`, `65536` |

**前提修飾子:** `@memory`

**ツール連携:**
- `gen-doc`: メモリマップセクションにエントリ数を表示

**記述例:**
```systemverilog
// @memory FIFO_BUF
// @depth 256
// @width 32
logic [31:0] fifo_mem [0:255];
```

---

### `@offset` — 相対アドレスオフセット

階層設計時に、子ブロックに割り当てる相対アドレスを指定する。`@group`に適用し、グループ全体のベースオフセットを定義する。グループ内の`@address`はこのオフセットからの相対アドレスとなる。

**構文:**
```ebnf
offset_anno = "@offset" ws hex_number ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 16進数（相対アドレス） |
| 形式 | `0x`プレフィックス付き16進数（例: `0x1000`） |

**前提修飾子:** `@group`

**ツール連携:**
- `gen-doc`: レジスタマップセクションにベースオフセットを表示
- `check`: アドレス重複チェック時にオフセットを考慮

**記述例:**
```systemverilog
// @group DMA_Registers
// @offset 0x1000
// @register DMA_CTRL
// @address 0x00              ← 実効アドレスは 0x1000 + 0x00 = 0x1000
// @field [0] ENABLE RW DMA有効化
logic [31:0] dma_ctrl;

// @register DMA_STATUS
// @address 0x04              ← 実効アドレスは 0x1000 + 0x04 = 0x1004
// @field [0] BUSY RO DMA転送中
logic [31:0] dma_status;
// @endgroup
```

---

### `@endian` — エンディアン

メモリやバスインターフェースのバイトオーダーを指定する。

**構文:**
```ebnf
endian_anno = "@endian" ws endian_type ;
endian_type = "little" | "big" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| エンディアン | `little` | リトルエンディアン（LSBが低アドレス） |
|              | `big` | ビッグエンディアン（MSBが低アドレス） |

**前提修飾子:** `@memory` または `@module`

**ツール連携:**
- `gen-doc`: メモリマップセクションにエンディアン情報を表示

**記述例:**
```systemverilog
// @memory SHARED_MEM
// @endian little
// @size 64KB
logic [31:0] shared_mem [0:16383];

// @module Data_Processor
// @endian big                  ← モジュール全体のデフォルトエンディアン
```

---

### `@addr_unit` — 1アドレス辺りのデータサイズ

メモリブロックのアドレッシング粒度（1アドレスあたりのデータサイズ）を指定する。

**構文:**
```ebnf
addr_unit_anno   = "@addr_unit" ws integer addr_unit_suffix ;
addr_unit_suffix = "bit" | "byte" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| 数値 + サフィックス | `8bit` | バイトアドレッシング（1アドレス = 8ビット = 1バイト） |
|                    | `32bit` | ワードアドレッシング（1アドレス = 32ビット = 4バイト） |
|                    | `1byte` | バイトアドレッシング（1アドレス = 1バイト = 8ビット） |
|                    | `4byte` | ワードアドレッシング（1アドレス = 4バイト = 32ビット） |

**前提修飾子:** `@memory`

**ツール連携:**
- `gen-doc`: メモリマップセクションにアドレス単位情報を表示

**記述例:**
```systemverilog
// @memory BUFFER_RAM
// @address 0x4000
// @size 16KB
// @depth 4096
// @width 32
// @addr_unit 8bit          ← バイトアドレッシング
// @access RW
logic [31:0] ram_data [0:4095];

// @memory DSP_MEM
// @addr_unit 32bit         ← ワードアドレッシング
// @width 32
logic [31:0] dsp_data [0:255];
```

```
/// @memory BUFFER_RAM                             ← IRIS
/// @addr_unit 1byte
/// @width 32
let buffer_ram: bit<32>;
```

---

## システム統合修飾子

### `@interface` — インターフェース役割の定義

信号グループを標準バスインターフェースとして定義し、その役割（Master/Slave/Monitor）を明示する。

**構文:**
```ebnf
interface_anno = "@interface" ws protocol_name ws role ;
protocol_name  = identifier { "-" identifier } ;
role           = "master" | "slave" | "monitor" ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 第1引数 | プロトコル名（`AXI4-Lite`, `APB`, `Wishbone`等。ハイフン区切り可） |
| 第2引数（役割） | `master`（マスタ）, `slave`（スレーブ）, `monitor`（モニタ） |

**前提修飾子:** `@group`

**ツール連携:**
- `gen-doc`: ポートグループにインターフェース情報を表示

**記述例:**
```systemverilog
// @group AXI_Write_Channel
// @interface AXI4-Lite slave
input  logic awvalid,  // @port 書き込みアドレス有効
output logic awready,  // @port 書き込みアドレス受付可能
input  logic [7:0] awaddr,  // @port 書き込みアドレス
// @endgroup
```

```
/// @group AXI_Write_Channel                                ← IRIS
/// @interface AXI4-Lite slave
in  awvalid: bit,      /// @port 書き込みアドレス有効
out awready: bit,      /// @port 書き込みアドレス受付可能
/// @endgroup
```

**誤った記述例:**
```systemverilog
// @interface AXI4-Lite              ← 役割（master/slave/monitor）が未指定
// @interface slave AXI4-Lite        ← 順序逆（プロトコル名が先）
```

---

### `@cdc` — クロックドメイン交差の同期方式

異なるクロックドメイン間で信号を受け渡す際の同期化方式を指定する。CDC（Clock Domain Crossing）は検証において極めて重要であり、同期化手法の明示により設計レビューとツール連携を支援する。

**構文:**
```ebnf
cdc_anno   = "@cdc" ws cdc_method ws identifier ws "->" ws identifier ;
cdc_method = "sync_2ff" | "handshake" | "fifo" | "pulse" | "gray" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| 同期方式 | `sync_2ff` | 2段FFシンクロナイザ（単一ビット信号向け） |
|          | `handshake` | ハンドシェイク同期（req/ack方式） |
|          | `fifo` | 非同期FIFO（データバス向け） |
|          | `pulse` | パルス同期（パルス信号の転送） |
|          | `gray` | グレイコード同期（カウンタ値の転送） |
| 元ドメイン | 識別子 | 送信元のクロックドメイン名 |
| `->` | リテラル | ドメイン間の方向を示す矢印 |
| 先ドメイン | 識別子 | 受信先のクロックドメイン名 |

**前提修飾子:** `@signal` または `@port`

**ツール連携:**
- `gen-doc`: 信号一覧にCDC情報を表示
- `check`: CDC関連のルールチェック（将来対応）

**記述例:**
```systemverilog
// @signal ステータス転送（非同期）
// @cdc sync_2ff clk_core -> clk_sys
// @domain clk_sys
logic status_sync;

// @signal FIFOリードポインタ同期
// @cdc gray clk_wr -> clk_rd
logic [7:0] rd_ptr_gray_sync;

// @signal 割り込みリクエスト転送
// @cdc pulse clk_peripheral -> clk_sys
logic irq_sync;
```

```
/// @signal ステータス転送                                  ← IRIS
/// @cdc sync_2ff clk_core -> clk_sys
/// @domain clk_sys
let status_sync: bit;
```

**誤った記述例:**
```systemverilog
// @cdc sync_2ff clk_core clk_sys   ← "->" がない
// @cdc 2ff clk_a -> clk_b          ← "2ff"は無効（"sync_2ff"が正しい）
```

---

### `@interrupt` — 割り込み信号の属性

割り込み信号のトリガ種別（レベル/エッジ）と極性を指定する。

**構文:**
```ebnf
interrupt_anno = "@interrupt" ws interrupt_type ;
interrupt_type = "level_high" | "level_low" | "edge_pos" | "edge_neg" ;
```

**引数:**

| 項目 | 有効な値 | 説明 |
|------|---------|------|
| トリガ種別 | `level_high` | HIGHレベルでアクティブ |
|            | `level_low` | LOWレベルでアクティブ |
|            | `edge_pos` | 立ち上がりエッジでトリガ |
|            | `edge_neg` | 立ち下がりエッジでトリガ |

**前提修飾子:** `@port`

**ツール連携:**
- `gen-doc`: ポート一覧に割り込み属性を表示
- `gen-tb`: 割り込みテストシーケンス生成（将来対応）

**記述例:**
```systemverilog
// @port 異常検知通知
// @interrupt edge_pos
output logic err_irq;

// @port システム割り込み
// @interrupt level_high
output logic sys_irq;
```

```
/// @port 異常検知通知                                      ← IRIS
/// @interrupt edge_pos
out err_irq: bit,
```

**誤った記述例:**
```systemverilog
// @interrupt high              ← "high"は無効（"level_high"が正しい）
// @interrupt rising            ← "rising"は無効（"edge_pos"が正しい）
```

---

### `@reset_domain` — リセットドメインの指定

内部ロジック（always_ff等）が依存するリセット信号を明示する。`@reset`がポートのリセット属性を指定するのに対し、`@reset_domain`はロジックブロックのリセット依存を指定する。

**構文:**
```ebnf
reset_domain_anno = "@reset_domain" ws identifier ;
```

**引数:**

| 項目 | 内容 |
|------|------|
| 型 | 識別子（リセット信号名） |
| 例 | `rst_n`, `rst_sys_n`, `por_n` |

**前提修飾子:** `@function` または なし

**ツール連携:**
- `gen-doc`: 機能ブロック一覧にリセット依存情報を表示

**記述例:**
```systemverilog
// @function レジスタ書き込み処理
// @reset_domain rst_n
always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n)
        ctrl_reg <= '0;
    else
        ctrl_reg <= wdata;
end

// @function DMAコントローラ
// @reset_domain dma_rst_n
always_ff @(posedge dma_clk or negedge dma_rst_n) begin
    // ...
end
```

```
/// @function レジスタ書き込み処理                            ← IRIS
/// @reset_domain rst_n
sync(clk) {
    // ...
}
```

---

## 修飾子間の依存・排他関係

| 修飾子 | 必須の前提修飾子 | 排他する修飾子 | 適用対象 |
|--------|----------------|--------------|---------|
| `@module` | なし | `@file` | モジュール宣言 |
| `@brief` | `@module` or `@file` | なし | モジュール/ファイル |
| `@detail` | `@module` or `@file` | なし | モジュール/ファイル |
| `@version` | `@module` | なし | モジュール宣言 |
| `@author` | `@module` | なし | モジュール宣言 |
| `@file` | なし | `@module` | ファイル先頭 |
| `@license` | `@file` | なし | ファイル先頭 |
| `@port` | なし | `@signal` | ポート宣言 |
| `@signal` | なし | `@port` | 内部信号宣言 |
| `@clock` | なし | `@reset` | クロックポート |
| `@reset` | なし | `@clock` | リセットポート |
| `@param` | なし | `@port`, `@signal` | パラメータ宣言 |
| `@width` | `@port` or `@signal` | なし | ポート/信号の補足 |
| `@range` | `@port` or `@signal` | なし | ポート/信号の補足 |
| `@default` | `@port` or `@signal` | なし | ポート/信号の補足 |
| `@enum` | なし | `@struct` | enum型宣言 |
| `@struct` | なし | `@enum` | struct型宣言 |
| `@member` | `@enum` or `@struct` | なし | 型メンバー |
| `@function` | なし | なし | always/comb/syncブロック |
| `@behavior` | `@function` | なし | 機能の補足 |
| `@timing` | `@function` | なし | 機能の補足 |
| `@latency` | `@function` | なし | 機能の補足 |
| `@throughput` | `@function` | なし | 機能の補足 |
| `@domain` | なし | なし | ポート/信号/ブロック |
| `@protocol` | `@module` or `@group` | なし | プロトコル指定 |
| `@fsm` | なし | なし | FSM定義 |
| `@scenario` | なし | なし | 動作シーケンス |
| `@register` | なし | なし | レジスタ定義 |
| `@address` | `@register` | なし | レジスタの補足 |
| `@field` | `@register` | なし | レジスタの補足 |
| `@value` | `@port` or `@signal` or `@field` | なし | ポート/信号/フィールドの値説明 |
| `@access` | `@register` | なし | レジスタの補足 |
| `@testbench` | なし | なし | テストベンチヒント |
| `@expect` | なし | なし | 期待値 |
| `@assert` | なし | なし | アサーション |
| `@coverage` | なし | なし | カバレッジ |
| `@constraint` | なし | なし | 制約条件 |
| `@group` | なし | なし | グループ開始 |
| `@endgroup` | `@group` | なし | グループ終了 |
| `@ref` | なし | なし | 任意の場所 |
| `@see` | なし | なし | 任意の場所 |
| `@todo` | なし | なし | 任意の場所 |
| `@memory` | なし | `@register` | メモリブロック宣言 |
| `@size` | `@memory` | なし | メモリブロックの補足 |
| `@depth` | `@memory` | なし | メモリブロックの補足 |
| `@offset` | `@group` | なし | グループのアドレスオフセット |
| `@endian` | `@memory` or `@module` | なし | メモリ/モジュールのエンディアン |
| `@interface` | `@group` | なし | グループのインターフェース定義 |
| `@cdc` | `@signal` or `@port` | なし | 信号のCDC属性 |
| `@interrupt` | `@port` | なし | 割り込みポートの属性 |
| `@reset_domain` | `@function` or なし | なし | ロジックブロックのリセット依存 |
