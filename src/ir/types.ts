/**
 * 栞（Shiori）共通中間表現（IR）型定義
 */

export interface Location {
  line: number;
  column: number;
}

export interface ModuleAnnotations {
  module: string | null;
  brief: string | null;
  detail: string | null;
  version: string | null;
  author: string | null;
}

export interface FileAnnotations {
  file: string | null;
  license: string | null;
}

export interface ValueDescription {
  value: string;
  description: string;
}

export interface PortAnnotations {
  port: string | null;
  clock: string | null;
  reset: string | null;
  domain: string | null;
  cdc: string | null;
  interrupt: string | null;
  values: ValueDescription[];
}

export interface SignalAnnotations {
  signal: string | null;
  width: string | null;
  range: string | null;
  default: string | null;
  domain: string | null;
  cdc: string | null;
  values: ValueDescription[];
}

export interface ParamAnnotations {
  param: string | null;
}

export interface RegisterAnnotations {
  register: string | null;
  address: string | null;
}

export interface FunctionAnnotations {
  function: string | null;
  behavior: string | null;
  timing: string | null;
  latency: string | null;
  throughput: string | null;
  reset_domain: string | null;
}

export interface Parameter {
  name: string;
  kind: "parameter" | "localparam";
  type: string;
  default_value: string | null;
  annotations: ParamAnnotations;
  location: Location;
}

export interface Port {
  name: string;
  direction: "input" | "output" | "inout";
  type: string;
  width: string | null;
  width_expr: string | null;
  group: string | null;
  annotations: PortAnnotations;
  location: Location;
}

export interface Signal {
  name: string;
  type: string;
  width: string | null;
  width_expr: string | null;
  annotations: SignalAnnotations;
  location: Location;
}

export interface RegisterField {
  range: string;
  name: string;
  access: string;
  description: string;
  values: ValueDescription[];
}

export interface Register {
  name: string;
  annotations: RegisterAnnotations;
  fields: RegisterField[];
  bound_signal: string | null;
  location: Location;
}

export interface FunctionBlock {
  annotations: FunctionAnnotations;
  bound_block: string | null;
  location: Location;
}

export interface EnumMember {
  name: string;
  value: string | null;
  annotations: { member: string | null };
}

export interface EnumDef {
  name: string;
  annotations: { enum: string | null };
  members: EnumMember[];
}

export interface StructMember {
  name: string;
  type: string;
  width: string | null;
  annotations: { member: string | null };
}

export interface StructDef {
  name: string;
  annotations: { struct: string | null };
  members: StructMember[];
}

export interface FSM {
  name: string;
  states: string[];
  initial_state: string | null;
  annotations: { fsm: string | null };
  location: Location;
}

export interface Scenario {
  name: string;
  description: string;
  steps: string;
}

export interface Verification {
  testbench: string | null;
  expects: string[];
  asserts: string[];
  coverages: string[];
  constraints: string[];
}

export interface Instantiation {
  module_name: string;
  instance_name: string;
  location: Location;
}

export interface GroupAnnotations {
  protocol: string | null;
  interface: string | null;
  offset: string | null;
}

export interface Group {
  name: string;
  members: string[];
  annotations: GroupAnnotations;
}

export interface MemoryAnnotations {
  memory: string | null;
  address: string | null;
  size: string | null;
  depth: string | null;
  width: string | null;
  addr_unit: string | null;
  access: string | null;
  endian: string | null;
  domain: string | null;
}

export interface MemoryBlock {
  name: string;
  annotations: MemoryAnnotations;
  bound_signal: string | null;
  location: Location;
}

export interface Module {
  name: string;
  annotations: ModuleAnnotations;
  parameters: Parameter[];
  ports: Port[];
  signals: Signal[];
  registers: Register[];
  memories: MemoryBlock[];
  functions: FunctionBlock[];
  enums: EnumDef[];
  structs: StructDef[];
  fsms: FSM[];
  scenarios: Scenario[];
  verification: Verification;
  instantiations: Instantiation[];
  groups: Group[];
  references: string[];
  todos: string[];
}

export interface ShioriIR {
  $schema: string;
  source: {
    file: string;
    language: "systemverilog" | "iris";
    shiori_version: string;
  };
  file_annotations: FileAnnotations;
  modules: Module[];
}

export const SHIORI_VERSION = "0.1.0";
