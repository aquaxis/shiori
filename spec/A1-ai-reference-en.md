# Shiori AI Reference

> This document is a reference for AI (LLM) to efficiently understand the Shiori annotation system.

## 1. Overview

**Shiori** is a tool system that automates the following by writing `@modifier` annotations in HDL/RTL source code comments:

- **Document Generation** — Generate Markdown specifications from annotations
- **Validation** — Check consistency between annotations and source code
- **Testbench Generation** — Auto-generate SystemVerilog testbench templates
- **Source Code Generation** — Generate HDL source code skeletons from annotations

**Supported Languages:**

| Language | Comment Syntax |
|----------|---------------|
| SystemVerilog | `// @modifier`, `/* @modifier */` |
| IRIS | `/// @modifier` (element-level), `//! @modifier` (file-level) |

## 2. Basic Syntax

```
@modifier_name argument
```

- Modifier names starting with `@` match `[a-zA-Z_]+` pattern
- Basically one modifier per line (multiple modifiers per line also supported, see below)
- All modifiers are optional (omitted = `null`)
- Unknown modifiers produce warnings and processing continues

### Placement

| Method | Description | Example |
|--------|-------------|---------|
| Prefix | Before code line | `// @port Input data` → applies to next line |
| Inline | End of code line | `input logic clk, // @clock 100MHz` |
| Block | Consecutive comment lines | `// @register` → `// @address 0x00` → `// @field ...` |

### Multiple Modifiers Per Line

Multiple modifiers can be written on a single comment line, separated by spaces. Known modifier names (KNOWN_MODIFIERS) are recognized as boundaries and automatically split.

```
// @port CDC input data @domain clk_fast @cdc async_fifo
```

- Only ` @known_modifier_name` patterns trigger splitting
- Unknown `@xxx` are not split (treated as part of preceding argument)
- No partial matching (`@portable` ≠ `@port`)

## 3. All 52 Modifiers

### 3.1 Module/File Description (7)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@module` | text | Before module/mod declaration | Module description |
| `@brief` | text | module/file | Brief description |
| `@detail` | multiline text | module/file | Detailed description (terminated by blank line) |
| `@version` | `MAJOR.MINOR.PATCH` | module | Version |
| `@author` | text | module | Author |
| `@file` | text | File header | File description |
| `@license` | text | File header | License info |

### 3.2 Port/Signal Description (8)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@port` | text | input/output/inout | Port description |
| `@signal` | text | Internal signal | Signal description |
| `@clock` | `<freq><unit> [desc]` | Clock port | Clock specification (e.g., `100MHz`) |
| `@reset` | `<polarity>, <sync>` | Reset port | Reset specification (e.g., `active_low, async`) |
| `@param` | text | parameter/localparam | Parameter description |
| `@width` | integer | port/signal/memory | Explicit bit width (data bus width for memory blocks) |
| `@range` | `<min>..<max>` | port/signal | Valid value range |
| `@default` | value | port/signal | Default value |

### 3.3 Type Definition (3)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@enum` | text | typedef enum | Enum description |
| `@struct` | text | typedef struct | Struct description |
| `@member` | text | enum value/struct field | Member description |

### 3.4 Function/Behavior Description (9)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@function` | text | always_ff/always_comb | Function block description |
| `@behavior` | text | After @function | Behavior description |
| `@timing` | `<type>: <value><unit>` | After @function | Timing constraint |
| `@latency` | `<number> <unit>` | After @function | Latency (e.g., `1 cycles`) |
| `@throughput` | text | After @function | Throughput |
| `@domain` | identifier | port/signal/block/memory | Clock domain (including memory block clock domain) |
| `@protocol` | text | module/group | Protocol compliance (e.g., `AXI4-Lite`) |
| `@fsm` | `states: S1,S2,...; init: S1` | FSM definition | State machine definition |
| `@scenario` | text | Operation sequence | Scenario description |

### 3.5 Register Description (5)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@register` | identifier | Register variable | Register definition |
| `@address` | hex number (`0x` format) | register/memory | Address mapping |
| `@field` | `[bit:bit] NAME ACCESS desc` | After @register | Field definition |
| `@value` | `<value_expr> <description>` | After @port/@signal/@field | Value meaning description (multiple allowed). Unlike `@enum`+`@member`, no type definition involved |
| `@access` | `RW\|RO\|WO\|W1C\|W1S\|RC\|RS` | register/memory | Access attribute |

### 3.6 Memory Map (6)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@memory` | identifier | Memory block | Memory block definition |
| `@size` | `<number><unit>` (B/KB/MB/GB) | After @memory | Size |
| `@depth` | integer | After @memory | Depth (entry count) |
| `@addr_unit` | `<integer><bit\|byte>` | After @memory | Addressing granularity (data size per address) (e.g., `8bit`, `1byte`) |
| `@offset` | hex number (`0x` format) | After @group | Relative address offset |
| `@endian` | `little\|big` | memory/module | Endianness |

### 3.7 Verification (5)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@testbench` | text | Testbench hint | Testbench generation directive |
| `@expect` | expression/text | Expected value | Expected value specification |
| `@assert` | SVA expression | Assertion | Assertion condition |
| `@coverage` | text | Coverage | Coverage point |
| `@constraint` | expression | Constraint | Constraint condition |

### 3.8 Structural (5)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@group` | identifier | Signal group start | Group start |
| `@endgroup` | none | Signal group end | Group end |
| `@ref` | qualified name (`module.signal`) | Reference | Cross-reference |
| `@see` | text/path/URL | Related info | Related documentation |
| `@todo` | text | TODO | Unimplemented / needs improvement |

### 3.9 System Integration (4)

| Modifier | Argument | Target | Description |
|----------|----------|--------|-------------|
| `@interface` | `<protocol> <role>` | After @group | Interface role (e.g., `AXI4 master`) |
| `@cdc` | `<method>` | port/signal | CDC synchronization method (`sync_2ff`, `handshake`, `fifo`, `pulse`, `gray`) |
| `@interrupt` | `<attribute> [desc]` | port | Interrupt attribute (`level_high`, `level_low`, `edge_pos`, `edge_neg`) |
| `@reset_domain` | identifier | After @function | Reset domain specification |

## 4. Dependencies

### Required Prerequisites

| Modifier | Prerequisite |
|----------|-------------|
| `@brief`, `@detail` | `@module` or `@file` |
| `@version`, `@author` | `@module` |
| `@license` | `@file` |
| `@width` | `@port` or `@signal` or `@memory` |
| `@range`, `@default` | `@port` or `@signal` |
| `@member` | `@enum` or `@struct` |
| `@behavior`, `@timing`, `@latency`, `@throughput`, `@reset_domain` | `@function` |
| `@address`, `@access` | `@register` or `@memory` |
| `@field` | `@register` |
| `@value` | `@port` or `@signal` or `@field` |
| `@size`, `@depth`, `@addr_unit` | `@memory` |
| `@endian` | `@memory` or `@module` |
| `@offset`, `@interface` | `@group` |
| `@cdc` | `@port` or `@signal` |
| `@interrupt` | `@port` |
| `@endgroup` | `@group` |

### Mutual Exclusions

| Modifier A | Modifier B | Reason |
|------------|------------|--------|
| `@module` | `@file` | Different application scope |
| `@port` | `@signal` | Different declaration type |
| `@clock` | `@reset` | Mutually exclusive signal type |
| `@enum` | `@struct` | Different type category |
| `@memory` | `@register` | Different block type |

## 5. Examples

### SystemVerilog

```systemverilog
// @file Timer module implementation
// @license MIT

// @module Timer Controller
// @brief General-purpose timer module
// @version 1.0.0
// @author Design Team
// @detail
// Programmable countdown timer.
// Includes interrupt generation capability.
module timer_ctrl #(
    parameter DATA_WIDTH = 32  // @param Data bus width
)(
    input  logic                    clk,      // @clock 100MHz
    input  logic                    rst_n,    // @reset active_low, async

    // @group APB_IF
    // @interface APB slave
    // @protocol APB
    // @offset 0x0000
    input  logic [7:0]              paddr,    // @port Address
    input  logic                    pwrite,   // @port Write enable
    input  logic [DATA_WIDTH-1:0]   pwdata,   // @port Write data
    output logic [DATA_WIDTH-1:0]   prdata,   // @port Read data
    // @endgroup

    /// @port Timer interrupt output
    /// @interrupt level_high Timer completion interrupt
    /// @domain clk
    output logic                    irq_out
);

    /// @signal Counter value
    /// @width 32
    /// @range 0..4294967295
    /// @default 0
    logic [31:0] counter;

    /// @signal CDC-synchronized enable
    /// @domain clk
    /// @cdc sync_2ff
    logic timer_en_sync;

    // @enum Timer mode definition
    typedef enum logic [1:0] {
        MODE_ONESHOT  = 2'b00, // @member One-shot mode
        MODE_REPEAT   = 2'b01, // @member Repeat mode
        MODE_FREERUN  = 2'b10  // @member Free-run mode
    } timer_mode_t;

    // @struct Timer configuration structure
    // typedef struct packed {
    //     logic [15:0] prescaler; // @member Prescaler value
    //     logic [15:0] threshold; // @member Threshold value
    // } timer_config_t;

    // @fsm states: IDLE, RUNNING, PAUSED, DONE; init: IDLE
    // @signal State machine state
    timer_mode_t current_mode;

    // @register TIMER_CTRL
    // @address 0x00
    // @field [0]   ENABLE  RW  Timer enable
    // @field [1]   IRQ_EN  RW  Interrupt enable
    // @field [31:2] RSVD   RO  Reserved
    logic [31:0] ctrl_reg;

    // @register TIMER_COUNT
    // @address 0x04
    // @field [31:0] COUNT RW Count value
    logic [31:0] count_reg;

    // @memory Configuration ROM
    // @address 0x1000
    // @size 4KB
    // @depth 1024
    // @access RO
    // @endian little
    logic [31:0] config_rom [0:1023];

    // @function Countdown processing
    // @behavior Decrement counter on clock rising edge
    // @timing setup: 2ns, hold: 1ns
    // @latency 1 cycles
    // @throughput 1 data/cycle
    // @reset_domain rst_n
    always_ff @(posedge clk or negedge rst_n) begin
        if (!rst_n) counter <= '0;
        else if (counter > 0) counter <= counter - 1;
    end

    // @scenario Countdown sequence
    // ENABLE=1 -> Start counting -> count==0 -> IRQ triggered

    // @testbench Clock period: 10ns
    // @expect counter == 0 after timeout
    // @assert irq_out |-> ctrl_reg[1]
    // @coverage timer state transitions
    // @constraint count_reg inside {[1:1000]}

    // @todo Add watchdog functionality
    // @see docs/timer_spec.md
    // @ref timer_ctrl.TIMER_CTRL

endmodule
```

### IRIS

```
//! @file Timer module implementation
//! @license MIT

/// @module Timer Controller
/// @brief General-purpose timer module
/// @version 1.0.0
mod timer_ctrl #(
    DATA_WIDTH: int = 32  // @param Data bus width
)(
    in  clk: clock,       // @clock 100MHz
    in  rst_n: reset,     // @reset active_low, async

    // @group APB_IF
    // @interface APB slave
    // @protocol APB
    in  paddr: bit<8>,    // @port Address
    in  pwrite: bit,      // @port Write enable
    out prdata: bit<32>,  // @port Read data
    // @endgroup

    /// @port Timer interrupt
    /// @interrupt level_high
    out irq_out: bit
) {
    /// @signal Counter value
    /// @width 32
    let counter: bit<32>;

    // @register TIMER_CTRL
    // @address 0x00
    // @field [0] ENABLE RW Timer enable

    // @memory Configuration ROM
    // @address 0x1000
    // @size 4KB
    // @depth 1024
    // @access RO
    // @endian little

    // @function Countdown processing
    // @behavior Decrement counter
    // @reset_domain rst_n
}
```

## 6. CLI Commands

```bash
# Document generation
shiori gen-doc <file> [-o output.md]

# Validation
shiori check <file> [--json] [--strict]

# Testbench generation
shiori gen-tb <file> [-o output.sv] [-m <module_index>]

# Source code generation
shiori gen-src <file> -f <sv|iris> [-o output] [-m <module_index>]
```

**Supported extensions:** `.sv`, `.v`, `.svh` → SystemVerilog / `.iris` → IRIS

## 7. Common IR Structure

Shiori uses a language-independent Common Intermediate Representation (IR):

```
Source → Parser (SV/IRIS) → Common IR (JSON) → Engine (doc/check/tb/src)
```

IR main structure:
- `ShioriIR` → `source`, `file_annotations`, `modules[]`
- `Module` → `annotations`, `parameters[]`, `ports[]`, `signals[]`, `registers[]`, `memories[]`, `functions[]`, `enums[]`, `structs[]`, `fsms[]`, `scenarios[]`, `verification`, `instantiations[]`, `groups[]`, `references[]`, `todos[]`
