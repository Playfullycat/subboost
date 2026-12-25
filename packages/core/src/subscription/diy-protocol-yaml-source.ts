import {
  COLLECTION_STYLE,
  EVENT_ID,
  SCALAR_STYLE,
  YAMLException,
  eventsToAst,
  parseEvents,
  present,
  type Document,
  type MappingNode,
  type Node,
  type ScalarNode,
} from "js-yaml";
import { MIHOMO_YAML_SCHEMA } from "../config/yaml-schema";
import { getNodeEndpointError } from "../node-endpoint";
import { parseClashYaml } from "../parser/clash-yaml";
import { loadSubscriptionYaml } from "../parser/yaml-scalars";
import { checkYamlSyntaxBudget } from "../parser/yaml-syntax-budget";
import {
  appendYamlSourceNode,
  presentYamlProxyNode,
  readYamlSource,
  removeYamlSourceNode,
  replaceYamlSourceNode,
} from "./yaml-source-nodes";

export type DiyFieldValueKind = "string" | "number" | "boolean" | "yaml";

export interface DiyFieldEntry {
  id: string;
  key: string;
  kind: DiyFieldValueKind;
  value: string;
}

export interface DiyProtocolFormValues {
  name: string;
  type: string;
  server: string;
  port: string;
  fields: DiyFieldEntry[];
}

export interface DiyProtocolFieldErrors {
  key?: string;
  value?: string;
}

export interface DiyProtocolFormErrors {
  name?: string;
  type?: string;
  server?: string;
  port?: string;
  fields?: Record<string, DiyProtocolFieldErrors>;
  form?: string;
}

export interface DiyProtocolPresetField {
  key: string;
  kind: DiyFieldValueKind;
  value: string;
  placeholder?: string;
}

export interface DiyProtocolPreset {
  id: string;
  label: string;
  type: string;
  description: string;
  defaultPort: string;
  fields: readonly DiyProtocolPresetField[];
}

export interface DiyProtocolNodeTarget {
  readonly index: number;
  readonly initial: DiyProtocolFormValues;
}

export type DiyProtocolFormRead =
  | { ok: true; values: DiyProtocolFormValues }
  | { ok: false; reason: string };

export type DiyProtocolPreviewResult =
  | { ok: true; yaml: string }
  | { ok: false; error: string };

export const DIY_PROTOCOL_PRESETS: readonly DiyProtocolPreset[] = [
  {
    id: "blank",
    label: "空白自定义",
    type: "",
    description: "自由填写任意 Clash / Mihomo 协议类型与字段",
    defaultPort: "443",
    fields: [],
  },
  {
    id: "mieru",
    label: "Mieru",
    type: "mieru",
    description: "支持端口或 port-range 范围与多路复用",
    defaultPort: "",
    fields: [
      { key: "port-range", kind: "string", value: "", placeholder: "10000-10100" },
      { key: "transport", kind: "string", value: "TCP" },
      { key: "username", kind: "string", value: "" },
      { key: "password", kind: "string", value: "" },
      { key: "multiplexing", kind: "string", value: "MULTIPLEXING_LOW" },
      { key: "udp", kind: "boolean", value: "true" },
    ],
  },
  {
    id: "masque",
    label: "MASQUE",
    type: "masque",
    description: "基于 HTTP/3 的 WireGuard/Cloudflare 隧道出站",
    defaultPort: "443",
    fields: [
      { key: "private-key", kind: "string", value: "" },
      { key: "public-key", kind: "string", value: "" },
      { key: "ip", kind: "string", value: "" },
      { key: "ipv6", kind: "string", value: "" },
      { key: "sni", kind: "string", value: "" },
      { key: "udp", kind: "boolean", value: "true" },
    ],
  },
  {
    id: "sudoku",
    label: "Sudoku",
    type: "sudoku",
    description: "Mihomo Sudoku 混淆协议出站",
    defaultPort: "443",
    fields: [
      { key: "key", kind: "string", value: "" },
      { key: "aead-method", kind: "string", value: "chacha20-poly1305" },
      { key: "padding-min", kind: "number", value: "10" },
      { key: "padding-max", kind: "number", value: "30" },
      { key: "table-type", kind: "string", value: "prefer_ascii" },
    ],
  },
  {
    id: "trusttunnel",
    label: "TrustTunnel",
    type: "trusttunnel",
    description: "基于 HTTP/2 或 HTTP/3 的隧道协议",
    defaultPort: "443",
    fields: [
      { key: "username", kind: "string", value: "" },
      { key: "password", kind: "string", value: "" },
      { key: "sni", kind: "string", value: "" },
      { key: "alpn", kind: "yaml", value: "[h2, http/1.1]" },
      { key: "skip-cert-verify", kind: "boolean", value: "false" },
    ],
  },
  {
    id: "wireguard",
    label: "WireGuard",
    type: "wireguard",
    description: "单端点或多 peers WireGuard 隧道",
    defaultPort: "51820",
    fields: [
      { key: "ip", kind: "string", value: "" },
      { key: "private-key", kind: "string", value: "" },
      { key: "public-key", kind: "string", value: "" },
      { key: "mtu", kind: "number", value: "1280" },
      { key: "udp", kind: "boolean", value: "true" },
    ],
  },
  {
    id: "snell",
    label: "Snell",
    type: "snell",
    description: "Snell v3/v4 代理协议",
    defaultPort: "443",
    fields: [
      { key: "psk", kind: "string", value: "" },
      { key: "version", kind: "number", value: "3" },
      { key: "udp", kind: "boolean", value: "true" },
    ],
  },
  {
    id: "ssh",
    label: "SSH",
    type: "ssh",
    description: "SSH 隧道代理出站",
    defaultPort: "22",
    fields: [
      { key: "username", kind: "string", value: "" },
      { key: "password", kind: "string", value: "" },
      { key: "private-key", kind: "string", value: "" },
    ],
  },
];

const TAG_STR = "tag:yaml.org,2002:str";
const TAG_BOOL = "tag:yaml.org,2002:bool";
const TAG_INT = "tag:yaml.org,2002:int";
const TAG_FLOAT = "tag:yaml.org,2002:float";
const TAG_NULL = "tag:yaml.org,2002:null";
const TAG_MAP = "tag:yaml.org,2002:map";

const BASE_KEY_LIST = ["name", "type", "server", "port"] as const;
type BaseKey = (typeof BASE_KEY_LIST)[number];
const BASE_KEYS = new Set<string>(BASE_KEY_LIST);

const TYPE_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;
const PORT_PATTERN = /^\d+$/;
const NUMBER_PATTERN = /^-?(?:\d+\.?\d*|\.\d+)$/;
const YAML_KEYWORDS = /^(?:y|n|yes|no|on|off|true|false|null|~)$/i;

let nextFieldId = 0;

export function createDiyFieldEntry(partial?: Partial<Omit<DiyFieldEntry, "id">>, id?: string): DiyFieldEntry {
  const kind: DiyFieldValueKind = partial?.kind ?? "string";
  return {
    id: id ?? `diy-field-${++nextFieldId}`,
    key: partial?.key ?? "",
    kind,
    value: partial?.value ?? (kind === "boolean" ? "true" : ""),
  };
}

function findPreset(presetId: string): DiyProtocolPreset {
  return DIY_PROTOCOL_PRESETS.find((preset) => preset.id === presetId) ?? DIY_PROTOCOL_PRESETS[0];
}

function presetDefaultBaseName(preset: DiyProtocolPreset): string {
  return preset.id === "blank" ? "DIY 节点" : `${preset.label} 节点`;
}

function uniqueDefaultName(base: string, takenNames: readonly string[]): string {
  if (!takenNames.includes(base)) return base;
  let suffix = 2;
  while (takenNames.includes(`${base} ${suffix}`)) suffix += 1;
  return `${base} ${suffix}`;
}

function buildPresetFields(preset: DiyProtocolPreset): DiyFieldEntry[] {
  return preset.fields.map((field, index) =>
    createDiyFieldEntry({ key: field.key, kind: field.kind, value: field.value }, `field-${index}`),
  );
}

function isPresetGeneratedName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return DIY_PROTOCOL_PRESETS.some((preset) => {
    const base = presetDefaultBaseName(preset);
    return trimmed === base || (trimmed.startsWith(`${base} `) && /^\d+$/.test(trimmed.slice(base.length + 1)));
  });
}

export function newDiyProtocolFormValues(takenNames: readonly string[], presetId = "blank"): DiyProtocolFormValues {
  const preset = findPreset(presetId);
  return {
    name: uniqueDefaultName(presetDefaultBaseName(preset), takenNames),
    type: preset.type,
    server: "",
    port: preset.defaultPort,
    fields: buildPresetFields(preset),
  };
}

export function applyDiyProtocolPreset(
  current: DiyProtocolFormValues,
  presetId: string,
  takenNames: readonly string[],
): DiyProtocolFormValues {
  const preset = findPreset(presetId);
  const currentPort = current.port.trim();
  const shouldReplacePort = !currentPort || DIY_PROTOCOL_PRESETS.some((item) => item.defaultPort === currentPort);
  return {
    name: isPresetGeneratedName(current.name) ? uniqueDefaultName(presetDefaultBaseName(preset), takenNames) : current.name,
    type: preset.type,
    server: current.server,
    port: shouldReplacePort ? preset.defaultPort : current.port,
    fields: buildPresetFields(preset),
  };
}

function presentNodeValue(node: Node): string {
  const text = present([{ directives: [], contents: node } as Document], {
    schema: MIHOMO_YAML_SCHEMA,
    lineWidth: -1,
  }).trimEnd();
  return text || "null";
}

export function readDiyProtocolFormValues(node: Node): DiyProtocolFormRead {
  if (node.kind !== "mapping" || node.tag !== TAG_MAP) {
    return { ok: false, reason: "该节点不是有效的 YAML 对象" };
  }
  let name = "";
  let type = "";
  let server = "";
  let port = "";
  const fields: DiyFieldEntry[] = [];
  const seenKeys = new Set<string>();

  for (const item of node.items) {
    if (item.key.kind !== "scalar" || item.key.tag !== TAG_STR) {
      return { ok: false, reason: "存在非字符串字段名，请直接编辑 YAML" };
    }
    const key = item.key.value;
    if (seenKeys.has(key)) {
      return { ok: false, reason: `存在重复字段 ${key}，请直接编辑 YAML` };
    }
    seenKeys.add(key);

    if (BASE_KEYS.has(key)) {
      if (item.value.kind !== "scalar") {
        return { ok: false, reason: `基础字段 ${key} 必须是标量值，请直接编辑 YAML` };
      }
      const text = item.value.tag === TAG_NULL ? "" : item.value.value;
      if (key === "name") name = text;
      else if (key === "type") type = text;
      else if (key === "server") server = text;
      else port = text;
      continue;
    }

    const id = `field-${fields.length}`;
    if (item.value.kind === "scalar") {
      if (item.value.tag === TAG_STR) {
        fields.push({ id, key, kind: "string", value: item.value.value });
        continue;
      }
      if (item.value.tag === TAG_BOOL) {
        fields.push({ id, key, kind: "boolean", value: item.value.value.toLowerCase() === "true" ? "true" : "false" });
        continue;
      }
      if (item.value.tag === TAG_INT || item.value.tag === TAG_FLOAT) {
        fields.push({ id, key, kind: "number", value: item.value.value });
        continue;
      }
    }
    fields.push({ id, key, kind: "yaml", value: presentNodeValue(item.value) });
  }

  return { ok: true, values: { name, type, server, port, fields } };
}

export function isDiyProtocolFormDirty(initial: DiyProtocolFormValues, current: DiyProtocolFormValues): boolean {
  if (
    initial.name !== current.name ||
    initial.type !== current.type ||
    initial.server !== current.server ||
    initial.port !== current.port ||
    initial.fields.length !== current.fields.length
  ) {
    return true;
  }
  return initial.fields.some((field, index) => {
    const other = current.fields[index];
    return field.key !== other.key || field.kind !== other.kind || field.value !== other.value;
  });
}

function stringNode(value: string): ScalarNode {
  const style = YAML_KEYWORDS.test(value) ? SCALAR_STYLE.DOUBLE_QUOTED : SCALAR_STYLE.PLAIN;
  return { kind: "scalar", tag: TAG_STR, tagged: false, style, value };
}

function numberNode(raw: string): ScalarNode {
  const num = Number(raw.trim());
  const normalized = Object.is(num, -0) ? "0" : String(num);
  const tag = /^-?\d+$/.test(normalized) ? TAG_INT : TAG_FLOAT;
  return { kind: "scalar", tag, tagged: false, style: SCALAR_STYLE.PLAIN, value: normalized };
}

type ParsedSnippet = { ok: true; node: Node } | { ok: false; error: string };

function parseYamlSnippet(raw: string): ParsedSnippet {
  try {
    checkYamlSyntaxBudget(raw);
    const events = parseEvents(raw, {});
    for (const event of events) {
      if (event.type === EVENT_ID.ALIAS) return { ok: false, error: "YAML 片段无效：不支持 YAML 别名" };
      if ("anchorStart" in event && event.anchorStart >= 0) return { ok: false, error: "YAML 片段无效：不支持 YAML 锚点" };
      if ("tagStart" in event && event.tagStart >= 0) return { ok: false, error: "YAML 片段无效：不支持显式 YAML 标签" };
      if (event.type === EVENT_ID.DOCUMENT && (event.explicitStart || event.explicitEnd || event.directives.length > 0)) {
        return { ok: false, error: "YAML 片段无效：不支持文档标记" };
      }
    }
    const docs = eventsToAst(events, { source: raw, schema: MIHOMO_YAML_SCHEMA });
    if (docs.length !== 1 || !docs[0].contents) {
      return { ok: false, error: "YAML 片段无效：请填写单个有效 YAML 值" };
    }
    loadSubscriptionYaml(raw);
    return { ok: true, node: docs[0].contents };
  } catch (error) {
    const detail = error instanceof YAMLException ? error.reason : (error as Error).message;
    return { ok: false, error: `YAML 片段无效：${detail}` };
  }
}

function buildFieldValueNode(entry: DiyFieldEntry, parsedSnippets: Map<string, Node>): Node | null {
  if (entry.kind === "boolean") {
    return { kind: "scalar", tag: TAG_BOOL, tagged: false, style: SCALAR_STYLE.PLAIN, value: entry.value };
  }
  const trimmed = entry.value.trim();
  if (trimmed === "") return null;
  if (entry.kind === "number") return numberNode(trimmed);
  if (entry.kind === "yaml") return parsedSnippets.get(entry.id)!;
  return stringNode(entry.value);
}

function buildNewMappingNode(values: DiyProtocolFormValues, parsedSnippets: Map<string, Node>): MappingNode {
  const items: MappingNode["items"] = [
    { key: stringNode("name"), value: stringNode(values.name.trim()) },
    { key: stringNode("type"), value: stringNode(values.type.trim().toLowerCase()) },
  ];
  const server = values.server.trim();
  if (server) items.push({ key: stringNode("server"), value: stringNode(server) });
  const port = values.port.trim();
  if (port) items.push({ key: stringNode("port"), value: numberNode(port) });
  for (const entry of values.fields) {
    const key = entry.key.trim();
    if (!key) continue;
    const value = buildFieldValueNode(entry, parsedSnippets);
    if (value) items.push({ key: stringNode(key), value });
  }
  return { kind: "mapping", tag: TAG_MAP, tagged: false, style: COLLECTION_STYLE.BLOCK, items };
}

function buildBasePair(
  key: BaseKey,
  originalPair: MappingNode["items"][number] | undefined,
  initial: DiyProtocolFormValues,
  current: DiyProtocolFormValues,
): MappingNode["items"][number] | null {
  if (current[key] === initial[key] && originalPair) return originalPair;
  const trimmed = current[key].trim();
  if (!trimmed) return null;
  const value =
    key === "port" ? numberNode(trimmed)
    : key === "type" ? stringNode(trimmed.toLowerCase())
    : stringNode(trimmed);
  return { key: originalPair?.key ?? stringNode(key), value };
}

function buildUpdatedMappingNode(
  original: MappingNode,
  initial: DiyProtocolFormValues,
  current: DiyProtocolFormValues,
  parsedSnippets: Map<string, Node>,
): MappingNode {
  const originalByKey = new Map<string, MappingNode["items"][number]>();
  for (const item of original.items) originalByKey.set((item.key as ScalarNode).value, item);
  const initialFieldsByKey = new Map<string, DiyFieldEntry>();
  for (const field of initial.fields) initialFieldsByKey.set(field.key, field);

  const extraQueue: MappingNode["items"] = [];
  for (const entry of current.fields) {
    const key = entry.key.trim();
    if (!key) continue;
    const initField = initialFieldsByKey.get(key);
    const origPair = originalByKey.get(key);
    if (initField && origPair && initField.kind === entry.kind && initField.value === entry.value) {
      extraQueue.push(origPair);
      continue;
    }
    const value = buildFieldValueNode(entry, parsedSnippets);
    if (value) extraQueue.push({ key: origPair?.key ?? stringNode(key), value });
  }

  const items: MappingNode["items"] = [];
  const emittedBase = new Set<BaseKey>();
  let lastBaseInsertIndex = 0;

  for (const orig of original.items) {
    const origKey = (orig.key as ScalarNode).value;
    if (BASE_KEYS.has(origKey)) {
      const baseKey = origKey as BaseKey;
      emittedBase.add(baseKey);
      const pair = buildBasePair(baseKey, orig, initial, current);
      if (pair) {
        items.push(pair);
        lastBaseInsertIndex = items.length;
      }
      continue;
    }
    const nextExtra = extraQueue.shift();
    if (nextExtra) items.push(nextExtra);
  }

  const newBasePairs: MappingNode["items"] = [];
  for (const baseKey of BASE_KEY_LIST) {
    if (emittedBase.has(baseKey)) continue;
    const pair = buildBasePair(baseKey, undefined, initial, current);
    if (pair) newBasePairs.push(pair);
  }
  if (newBasePairs.length > 0) items.splice(lastBaseInsertIndex, 0, ...newBasePairs);
  if (extraQueue.length > 0) items.push(...extraQueue);

  return { ...original, items };
}

export function hasDiyProtocolFormErrors(errors: DiyProtocolFormErrors): boolean {
  if (errors.name || errors.type || errors.server || errors.port || errors.form) return true;
  return Boolean(errors.fields && Object.keys(errors.fields).length > 0);
}

function firstFormError(errors: DiyProtocolFormErrors, fields: readonly DiyFieldEntry[]): string {
  if (errors.name) return errors.name;
  if (errors.type) return errors.type;
  if (errors.server) return errors.server;
  if (errors.port) return errors.port;
  if (errors.fields) {
    for (const entry of fields) {
      const fieldError = errors.fields[entry.id];
      if (fieldError?.key) return fieldError.key;
      if (fieldError?.value) return fieldError.value;
    }
  }
  return errors.form!;
}

interface ValidationBundle {
  errors: DiyProtocolFormErrors;
  parsedSnippets: Map<string, Node>;
  yaml: string | null;
}

function validateAndBuild(values: DiyProtocolFormValues): ValidationBundle {
  const errors: DiyProtocolFormErrors = {};
  if (!values.name.trim()) errors.name = "请填写节点名称";

  const normalizedType = values.type.trim().toLowerCase();
  if (!normalizedType) errors.type = "请填写协议类型";
  else if (!TYPE_PATTERN.test(normalizedType)) errors.type = "协议类型需以小写字母开头，仅含字母、数字、- 或 _";

  const portText = values.port.trim();
  if (portText) {
    const portNum = PORT_PATTERN.test(portText) ? Number(portText) : NaN;
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      errors.port = "端口必须是 1 到 65535 的整数";
    }
  }

  const fieldErrors: Record<string, DiyProtocolFieldErrors> = {};
  const seenKeys = new Set<string>();
  const parsedSnippets = new Map<string, Node>();

  for (const entry of values.fields) {
    const key = entry.key.trim();
    const valueTrimmed = entry.value.trim();
    if (key === "" && valueTrimmed === "" && entry.kind !== "boolean") continue;

    const entryError: DiyProtocolFieldErrors = {};
    if (key === "") {
      entryError.key = "请填写字段名";
    } else if (BASE_KEYS.has(key)) {
      entryError.key = "请在上方基础字段中填写";
    } else if (seenKeys.has(key)) {
      entryError.key = "字段名重复";
    } else {
      seenKeys.add(key);
    }

    if (entry.kind === "number" && valueTrimmed !== "") {
      if (!NUMBER_PATTERN.test(valueTrimmed) || !Number.isFinite(Number(valueTrimmed))) {
        entryError.value = "请输入有效数字";
      }
    } else if (entry.kind === "boolean") {
      if (entry.value !== "true" && entry.value !== "false") {
        entryError.value = "请选择 true 或 false";
      }
    } else if (entry.kind === "yaml" && valueTrimmed !== "") {
      const snippet = parseYamlSnippet(entry.value);
      if (!snippet.ok) entryError.value = snippet.error;
      else parsedSnippets.set(entry.id, snippet.node);
    }

    if (entryError.key || entryError.value) fieldErrors[entry.id] = entryError;
  }

  if (Object.keys(fieldErrors).length > 0) errors.fields = fieldErrors;
  if (hasDiyProtocolFormErrors(errors)) return { errors, parsedSnippets, yaml: null };

  const ast = buildNewMappingNode(values, parsedSnippets);
  const yaml = presentYamlProxyNode(ast);
  const singleNodeYaml = `proxies:\n${yaml}\n`;
  const loaded = loadSubscriptionYaml(singleNodeYaml) as { proxies: Record<string, unknown>[] };
  const endpointError = getNodeEndpointError(loaded.proxies[0]);
  if (endpointError) {
    if (endpointError === "缺少有效服务器地址") errors.server = endpointError;
    else if (endpointError === "端口必须是 1 到 65535 的整数") errors.port = endpointError;
    else errors.form = endpointError;
    return { errors, parsedSnippets, yaml: null };
  }

  const parsed = parseClashYaml(singleNodeYaml);
  if (parsed.errors.length > 0) {
    errors.form = parsed.errors[0];
    return { errors, parsedSnippets, yaml: null };
  }

  return { errors, parsedSnippets, yaml };
}

export function validateDiyProtocolForm(values: DiyProtocolFormValues): DiyProtocolFormErrors {
  return validateAndBuild(values).errors;
}

export function previewDiyProtocolNodeYaml(values: DiyProtocolFormValues): DiyProtocolPreviewResult {
  const { errors, yaml } = validateAndBuild(values);
  if (hasDiyProtocolFormErrors(errors) || yaml === null) {
    return { ok: false, error: firstFormError(errors, values.fields) };
  }
  return { ok: true, yaml };
}

export function writeDiyProtocolNode(
  content: string,
  target: DiyProtocolNodeTarget | null,
  values: DiyProtocolFormValues,
): string {
  const { errors, parsedSnippets } = validateAndBuild(values);
  if (hasDiyProtocolFormErrors(errors)) throw new Error(firstFormError(errors, values.fields));
  if (target && !isDiyProtocolFormDirty(target.initial, values)) return content;

  const read = readYamlSource(content);
  if (!read.ok) throw new Error(read.reason);
  const { document } = read;
  const targetName = values.name.trim();
  if (document.entries.some((entry) => entry.index !== target?.index && entry.name === targetName)) {
    throw new Error("本 YAML 中已有同名节点");
  }

  let output: string;
  if (target) {
    const entry = document.entries[target.index];
    const current = entry ? readDiyProtocolFormValues(entry.node) : null;
    if (!current?.ok || isDiyProtocolFormDirty(current.values, target.initial)) {
      throw new Error("YAML 内容已变化，请返回后重新打开该节点");
    }
    const updated = buildUpdatedMappingNode(entry.node as MappingNode, target.initial, values, parsedSnippets);
    output = replaceYamlSourceNode(document, target.index, updated);
  } else {
    output = appendYamlSourceNode(document, buildNewMappingNode(values, parsedSnippets));
  }

  const before = parseClashYaml(content);
  const after = parseClashYaml(output);
  const expectedMinNodes = before.nodes.length + (target ? 0 : 1);
  if (after.errors.length > before.errors.length || after.nodes.length < expectedMinNodes) {
    throw new Error(after.errors[0] || "导入器无法识别写入后的节点");
  }
  return output;
}

export function deleteDiyProtocolNode(content: string, index: number): string {
  const read = readYamlSource(content);
  if (!read.ok) throw new Error(read.reason);
  return removeYamlSourceNode(read.document, index);
}
