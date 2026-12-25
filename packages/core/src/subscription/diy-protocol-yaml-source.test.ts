import { describe, expect, it } from "vitest";
import * as yaml from "js-yaml";
import { MAX_YAML_EXPANDED_NODES } from "../parser/limits";
import { parseClashYaml } from "../parser/clash-yaml";
import {
  DIY_PROTOCOL_PRESETS,
  applyDiyProtocolPreset,
  createDiyFieldEntry,
  deleteDiyProtocolNode,
  hasDiyProtocolFormErrors,
  isDiyProtocolFormDirty,
  newDiyProtocolFormValues,
  previewDiyProtocolNodeYaml,
  readDiyProtocolFormValues,
  validateDiyProtocolForm,
  writeDiyProtocolNode,
  type DiyProtocolFormValues,
  type DiyProtocolNodeTarget,
} from "./diy-protocol-yaml-source";
import { readYamlSource } from "./yaml-source-nodes";

function readValues(content: string, index = 0): DiyProtocolFormValues {
  const read = readYamlSource(content);
  if (!read.ok) throw new Error(read.reason);
  const parsed = readDiyProtocolFormValues(read.document.entries[index].node);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.values;
}

function targetAt(content: string, index = 0): DiyProtocolNodeTarget {
  return { index, initial: readValues(content, index) };
}

const load = (content: string): any => yaml.load(content);

describe("DIY protocol presets and form initialization", () => {
  it("exposes all 8 protocol presets with expected metadata and fields", () => {
    expect(DIY_PROTOCOL_PRESETS.map((preset) => preset.id)).toEqual([
      "blank",
      "mieru",
      "masque",
      "sudoku",
      "trusttunnel",
      "wireguard",
      "snell",
      "ssh",
    ]);
    const mieru = DIY_PROTOCOL_PRESETS.find((preset) => preset.id === "mieru")!;
    expect(mieru.defaultPort).toBe("");
    expect(mieru.fields[0]).toMatchObject({ key: "port-range", kind: "string", placeholder: "10000-10100" });
    const trusttunnel = DIY_PROTOCOL_PRESETS.find((preset) => preset.id === "trusttunnel")!;
    expect(trusttunnel.fields.find((field) => field.key === "alpn")).toMatchObject({ kind: "yaml", value: "[h2, http/1.1]" });
  });

  it("creates field entries with sensible defaults and explicit overrides", () => {
    const empty = createDiyFieldEntry();
    const boolDefault = createDiyFieldEntry({ key: "udp", kind: "boolean" });
    const boolExplicitEmpty = createDiyFieldEntry({ key: "udp", kind: "boolean", value: "" }, "custom-id");
    expect(empty.id).not.toBe(boolDefault.id);
    expect(empty).toMatchObject({ key: "", kind: "string", value: "" });
    expect(boolDefault).toMatchObject({ key: "udp", kind: "boolean", value: "true" });
    expect(boolExplicitEmpty).toEqual({ id: "custom-id", key: "udp", kind: "boolean", value: "" });
  });

  it("builds unique default names and deterministic field ids from presets", () => {
    const blank = newDiyProtocolFormValues([]);
    expect(blank).toEqual({ name: "DIY 节点", type: "", server: "", port: "443", fields: [] });

    const blank3 = newDiyProtocolFormValues(["DIY 节点", "DIY 节点 2"], "unknown-preset");
    expect(blank3.name).toBe("DIY 节点 3");

    const mieru = newDiyProtocolFormValues(["Mieru 节点"], "mieru");
    expect(mieru.name).toBe("Mieru 节点 2");
    expect(mieru.type).toBe("mieru");
    expect(mieru.port).toBe("");
    expect(mieru.fields.map((field) => field.id)).toEqual(["field-0", "field-1", "field-2", "field-3", "field-4", "field-5"]);
  });

  it("applies presets while preserving custom name, server, and custom port", () => {
    const initial = newDiyProtocolFormValues([], "blank");
    const switchedToMieru = applyDiyProtocolPreset(initial, "mieru", []);
    expect(switchedToMieru).toMatchObject({ name: "Mieru 节点", type: "mieru", server: "", port: "" });

    const switchedToWg = applyDiyProtocolPreset(switchedToMieru, "wireguard", ["WireGuard 节点"]);
    expect(switchedToWg).toMatchObject({ name: "WireGuard 节点 2", type: "wireguard", port: "51820" });

    const switchedFromSuffixed = applyDiyProtocolPreset(switchedToWg, "snell", []);
    expect(switchedFromSuffixed).toMatchObject({ name: "Snell 节点", type: "snell", port: "443" });

    const suffixedToBlank = applyDiyProtocolPreset({ ...switchedToWg, name: "  ", port: "" }, "ssh", []);
    expect(suffixedToBlank).toMatchObject({ name: "SSH 节点", type: "ssh", port: "22" });

    const customDraft: DiyProtocolFormValues = {
      ...switchedToWg,
      name: "东京自建",
      server: "jp.example.com",
      port: "8443",
    };
    const customApplied = applyDiyProtocolPreset(customDraft, "sudoku", []);
    expect(customApplied).toMatchObject({ name: "东京自建", type: "sudoku", server: "jp.example.com", port: "8443" });
    expect(customApplied.fields.map((field) => field.key)).toEqual([
      "key",
      "aead-method",
      "padding-min",
      "padding-max",
      "table-type",
    ]);
  });
});

describe("DIY protocol YAML reading and dirty tracking", () => {
  it("reads base fields and typed extra fields in exact order", () => {
    const content = `proxies:
  - name: demo
    type: trusttunnel
    server: 203.0.113.10
    port: 443
    username: alice
    retries: 3
    ratio: 0.75
    udp: True
    skip-cert-verify: FALSE
    alpn: [h2, http/1.1]
    opts:
      path: /tunnel
    explicit-null: ~
    empty-null:
`;
    const values = readValues(content);
    expect(values).toEqual({
      name: "demo",
      type: "trusttunnel",
      server: "203.0.113.10",
      port: "443",
      fields: [
        { id: "field-0", key: "username", kind: "string", value: "alice" },
        { id: "field-1", key: "retries", kind: "number", value: "3" },
        { id: "field-2", key: "ratio", kind: "number", value: "0.75" },
        { id: "field-3", key: "udp", kind: "boolean", value: "true" },
        { id: "field-4", key: "skip-cert-verify", kind: "boolean", value: "false" },
        { id: "field-5", key: "alpn", kind: "yaml", value: "[h2, http/1.1]" },
        { id: "field-6", key: "opts", kind: "yaml", value: "path: /tunnel" },
        { id: "field-7", key: "explicit-null", kind: "yaml", value: "~" },
        { id: "field-8", key: "empty-null", kind: "yaml", value: "null" },
      ],
    });

    const nullBase = readValues("- {name: a, type: direct, server: ~, port: ~}\n");
    expect(nullBase).toMatchObject({ name: "a", type: "direct", server: "", port: "", fields: [] });
  });

  it.each([
    ["non-mapping node", "- 123\n", /有效的 YAML 对象/],
    ["non-string key", "- {1: a, name: x, type: direct}\n", /非字符串字段名/],
    ["merge key", "- {<<: {udp: true}, name: x, type: direct}\n", /非字符串字段名/],
    ["duplicate key", "- {name: x, type: direct, udp: true, udp: false}\n", /重复字段/],
    ["non-scalar base field", "- {name: x, type: ss, server: [a], port: 443}\n", /基础字段 server/],
  ])("rejects %s on read", (_label, content, pattern) => {
    const read = readYamlSource(content);
    if (!read.ok) throw new Error(read.reason);
    const result = readDiyProtocolFormValues(read.document.entries[0].node);
    expect(result).toEqual({ ok: false, reason: expect.stringMatching(pattern) });
  });

  it("tracks semantic dirtiness ignoring field ids", () => {
    const base: DiyProtocolFormValues = {
      name: "n1",
      type: "sudoku",
      server: "1.2.3.4",
      port: "443",
      fields: [
        { id: "a", key: "k1", kind: "string", value: "v1" },
        { id: "b", key: "k2", kind: "number", value: "10" },
      ],
    };
    expect(isDiyProtocolFormDirty(base, {
      ...base,
      fields: [
        { id: "x", key: "k1", kind: "string", value: "v1" },
        { id: "y", key: "k2", kind: "number", value: "10" },
      ],
    })).toBe(false);
    expect(isDiyProtocolFormDirty(base, { ...base, name: "n2" })).toBe(true);
    expect(isDiyProtocolFormDirty(base, { ...base, fields: [base.fields[0]] })).toBe(true);
    expect(isDiyProtocolFormDirty(base, { ...base, fields: [base.fields[1], base.fields[0]] })).toBe(true);
    expect(isDiyProtocolFormDirty(base, {
      ...base,
      fields: [{ ...base.fields[0], value: "v2" }, base.fields[1]],
    })).toBe(true);
  });
});

describe("DIY protocol validation and live preview", () => {
  it("accepts valid presets, unknown protocols, endpoint-exempt protocols, and WireGuard peers", () => {
    const mieru = newDiyProtocolFormValues([], "mieru");
    mieru.server = "mieru.example.com";
    mieru.fields[0].value = "10000-10100";
    expect(validateDiyProtocolForm(mieru)).toEqual({});
    expect(hasDiyProtocolFormErrors(validateDiyProtocolForm(mieru))).toBe(false);

    const preview = previewDiyProtocolNodeYaml(mieru);
    expect(preview).toEqual({
      ok: true,
      yaml: [
        "- name: Mieru 节点",
        "  type: mieru",
        "  server: mieru.example.com",
        "  port-range: 10000-10100",
        "  transport: TCP",
        "  multiplexing: MULTIPLEXING_LOW",
        "  udp: true",
      ].join("\n"),
    });

    const wgPeers: DiyProtocolFormValues = {
      name: "WG Peers",
      type: "wireguard",
      server: "",
      port: "",
      fields: [
        createDiyFieldEntry({ key: "ip", kind: "string", value: "10.0.0.2/32" }, "f0"),
        createDiyFieldEntry({ key: "private-key", kind: "string", value: "priv" }, "f1"),
        createDiyFieldEntry({ key: "peers", kind: "yaml", value: "- server: 198.51.100.1\n  port: 51820\n  public-key: pub" }, "f2"),
      ],
    };
    expect(validateDiyProtocolForm(wgPeers)).toEqual({});

    const customProto: DiyProtocolFormValues = {
      name: "Custom",
      type: "My_Proto-2",
      server: "custom.example.com",
      port: "8443",
      fields: [
        createDiyFieldEntry({ key: "", kind: "string", value: "" }, "ignored"),
        createDiyFieldEntry({ key: "label", kind: "string", value: "yes" }, "kw"),
        createDiyFieldEntry({ key: "zero", kind: "number", value: "-0" }, "neg0"),
        createDiyFieldEntry({ key: "delta", kind: "number", value: "-.5" }, "flt"),
        createDiyFieldEntry({ key: "empty-num", kind: "number", value: " " }, "en"),
        createDiyFieldEntry({ key: "empty-yaml", kind: "yaml", value: "" }, "ey"),
      ],
    };
    const customPreview = previewDiyProtocolNodeYaml(customProto);
    expect(customPreview.ok).toBe(true);
    if (customPreview.ok) {
      expect(load(`proxies:\n${customPreview.yaml}\n`).proxies[0]).toEqual({
        name: "Custom",
        type: "my_proto-2",
        server: "custom.example.com",
        port: 8443,
        label: "yes",
        zero: 0,
        delta: -0.5,
      });
    }

    expect(validateDiyProtocolForm({ name: "Direct", type: "direct", server: "", port: "", fields: [] })).toEqual({});
  });

  it("reports base, field, YAML snippet, endpoint, and Clash normalization errors", () => {
    const baseErrs = validateDiyProtocolForm({ name: " ", type: "", server: "", port: "70000", fields: [] });
    expect(baseErrs).toEqual({
      name: "请填写节点名称",
      type: "请填写协议类型",
      port: "端口必须是 1 到 65535 的整数",
    });
    expect(hasDiyProtocolFormErrors(baseErrs)).toBe(true);
    expect(previewDiyProtocolNodeYaml({ name: " ", type: "", server: "", port: "", fields: [] })).toEqual({
      ok: false,
      error: "请填写节点名称",
    });

    const badType: DiyProtocolFormValues = { name: "x", type: "1bad", server: "a.com", port: "443", fields: [] };
    expect(validateDiyProtocolForm(badType).type).toMatch(/小写字母/);
    expect(previewDiyProtocolNodeYaml(badType)).toEqual({ ok: false, error: expect.stringMatching(/小写字母/) });

    const nonNumericPort: DiyProtocolFormValues = { name: "x", type: "ss", server: "a.com", port: "abc", fields: [] };
    expect(validateDiyProtocolForm(nonNumericPort).port).toMatch(/1 到 65535/);

    const fieldChecks: DiyProtocolFormValues = {
      name: "x",
      type: "sudoku",
      server: "a.com",
      port: "443",
      fields: [
        createDiyFieldEntry({ key: "", kind: "string", value: "orphan" }, "e-missing-key"),
        createDiyFieldEntry({ key: "", kind: "boolean", value: "maybe" }, "e-bool"),
        createDiyFieldEntry({ key: "server", kind: "string", value: "dup-base" }, "e-base"),
        createDiyFieldEntry({ key: "dup", kind: "string", value: "1" }, "e-dup-1"),
        createDiyFieldEntry({ key: "dup", kind: "string", value: "2" }, "e-dup-2"),
        createDiyFieldEntry({ key: "bad-num", kind: "number", value: "12a" }, "e-num"),
        createDiyFieldEntry({ key: "huge-num", kind: "number", value: "9".repeat(400) }, "e-huge"),
        createDiyFieldEntry({ key: "y-syntax", kind: "yaml", value: "[a, b" }, "e-y-syn"),
        createDiyFieldEntry({ key: "y-alias", kind: "yaml", value: "*a" }, "e-y-alias"),
        createDiyFieldEntry({ key: "y-anchor", kind: "yaml", value: "&a 1" }, "e-y-anchor"),
        createDiyFieldEntry({ key: "y-tag", kind: "yaml", value: "!!str hi" }, "e-y-tag"),
        createDiyFieldEntry({ key: "y-doc", kind: "yaml", value: "---\na: 1" }, "e-y-doc"),
        createDiyFieldEntry({ key: "y-comment", kind: "yaml", value: "# only comment" }, "e-y-empty"),
        createDiyFieldEntry({ key: "y-bare", kind: "yaml", value: ": bad" }, "e-y-bare"),
        createDiyFieldEntry({ key: "y-budget", kind: "yaml", value: "[".repeat(MAX_YAML_EXPANDED_NODES) }, "e-y-budget"),
      ],
    };
    const fieldErrs = validateDiyProtocolForm(fieldChecks);
    expect(fieldErrs.fields).toEqual({
      "e-missing-key": { key: "请填写字段名" },
      "e-bool": { key: "请填写字段名", value: "请选择 true 或 false" },
      "e-base": { key: "请在上方基础字段中填写" },
      "e-dup-2": { key: "字段名重复" },
      "e-num": { value: "请输入有效数字" },
      "e-huge": { value: "请输入有效数字" },
      "e-y-syn": { value: expect.stringMatching(/^YAML 片段无效：/) },
      "e-y-alias": { value: expect.stringMatching(/别名/) },
      "e-y-anchor": { value: expect.stringMatching(/锚点/) },
      "e-y-tag": { value: expect.stringMatching(/标签/) },
      "e-y-doc": { value: expect.stringMatching(/文档标记/) },
      "e-y-empty": { value: expect.stringMatching(/单个有效 YAML 值/) },
      "e-y-bare": { value: expect.stringMatching(/^YAML 片段无效：/) },
      "e-y-budget": { value: expect.stringMatching(/结构数量/) },
    });
    expect(previewDiyProtocolNodeYaml(fieldChecks)).toEqual({ ok: false, error: "请填写字段名" });
    expect(previewDiyProtocolNodeYaml({
      name: "x",
      type: "sudoku",
      server: "a.com",
      port: "443",
      fields: [
        createDiyFieldEntry({ key: "ok-field", kind: "string", value: "v" }, "f-ok"),
        createDiyFieldEntry({ key: "bad-num", kind: "number", value: "abc" }, "f0"),
      ],
    })).toEqual({ ok: false, error: "请输入有效数字" });

    const missingServer: DiyProtocolFormValues = { name: "x", type: "sudoku", server: "", port: "443", fields: [] };
    expect(validateDiyProtocolForm(missingServer)).toEqual({ server: "缺少有效服务器地址" });
    expect(previewDiyProtocolNodeYaml(missingServer)).toEqual({ ok: false, error: "缺少有效服务器地址" });

    const missingPort: DiyProtocolFormValues = { name: "x", type: "sudoku", server: "a.com", port: "", fields: [] };
    expect(validateDiyProtocolForm(missingPort)).toEqual({ port: "端口必须是 1 到 65535 的整数" });
    expect(previewDiyProtocolNodeYaml(missingPort)).toEqual({ ok: false, error: "端口必须是 1 到 65535 的整数" });

    const mieruConflict: DiyProtocolFormValues = {
      name: "m",
      type: "mieru",
      server: "a.com",
      port: "443",
      fields: [createDiyFieldEntry({ key: "port-range", kind: "string", value: "10000-10100" }, "f0")],
    };
    expect(validateDiyProtocolForm(mieruConflict).form).toMatch(/不能同时设置/);
    expect(previewDiyProtocolNodeYaml(mieruConflict)).toEqual({ ok: false, error: expect.stringMatching(/不能同时设置/) });

    const wgBadKeepalive: DiyProtocolFormValues = {
      name: "wg",
      type: "wireguard",
      server: "1.2.3.4",
      port: "51820",
      fields: [createDiyFieldEntry({ key: "persistent-keepalive", kind: "number", value: "-1" }, "f0")],
    };
    expect(validateDiyProtocolForm(wgBadKeepalive).form).toMatch(/persistent-keepalive/);
  });
});

describe("DIY protocol lossless write and delete", () => {
  it("appends new nodes to empty, config-only, and existing mixed YAML sources", () => {
    const sudoku = newDiyProtocolFormValues([], "sudoku");
    sudoku.server = "sdk.example.com";
    sudoku.fields[0].value = "secret-key";

    const created = writeDiyProtocolNode("", null, sudoku);
    expect(parseClashYaml(created).nodes).toHaveLength(1);
    expect(load(created)).toEqual({
      proxies: [
        {
          name: "Sudoku 节点",
          type: "sudoku",
          server: "sdk.example.com",
          port: 443,
          key: "secret-key",
          "aead-method": "chacha20-poly1305",
          "padding-min": 10,
          "padding-max": 30,
          "table-type": "prefer_ascii",
        },
      ],
    });

    const configOnly = "rules:\n  - MATCH,DIRECT\n";
    const withConfig = writeDiyProtocolNode(configOnly, null, {
      name: "Direct",
      type: "direct",
      server: "",
      port: "",
      fields: [createDiyFieldEntry({ key: "", kind: "string", value: "" }, "blank-row")],
    });
    expect(withConfig).toBe("rules:\n  - MATCH,DIRECT\nproxies:\n  - name: Direct\n    type: direct\n");

    const mixed = "# top\nproxies:\n  - {name: hk, type: direct}  # keep\nrules: []\n";
    const appended = writeDiyProtocolNode(mixed, null, {
      name: "tt",
      type: "trusttunnel",
      server: "tt.example.com",
      port: "443",
      fields: [
        createDiyFieldEntry({ key: "alpn", kind: "yaml", value: "[h2, http/1.1]" }, "f0"),
        createDiyFieldEntry({ key: "skip-cert-verify", kind: "boolean", value: "false" }, "f1"),
      ],
    });
    expect(appended.startsWith("# top\nproxies:\n  - {name: hk, type: direct}  # keep\n")).toBe(true);
    expect(appended.endsWith("rules: []\n")).toBe(true);
    expect(parseClashYaml(appended).nodes).toHaveLength(2);
  });

  it("edits existing nodes losslessly while preserving untouched field ordering and siblings", () => {
    const source = `# header
proxies:
  - {name: hk, type: direct}  # stay
  - custom-first: kept
    name: wg
    type: wireguard
    server: 198.51.100.1
    port: 51820
    password: ""
    mtu: 1280
    udp: true
rules: [MATCH,DIRECT]
`;
    const target = targetAt(source, 1);
    expect(writeDiyProtocolNode(source, target, { ...target.initial })).toBe(source);

    const edited = writeDiyProtocolNode(source, target, {
      ...target.initial,
      server: "198.51.100.2",
      fields: [
        target.initial.fields[0],
        target.initial.fields[1],
        { ...target.initial.fields[2], value: "1360" },
        createDiyFieldEntry({ key: "ip", kind: "string", value: "10.0.0.2/32" }, "added"),
        createDiyFieldEntry({ key: "optional-empty", kind: "string", value: "   " }, "omitted"),
        createDiyFieldEntry({ key: "", kind: "string", value: "" }, "ignored"),
      ],
    });
    expect(edited.startsWith("# header\nproxies:\n  - {name: hk, type: direct}  # stay\n")).toBe(true);
    expect(edited.endsWith("rules: [MATCH,DIRECT]\n")).toBe(true);
    const parsedProxy = load(edited).proxies[1];
    expect(Object.keys(parsedProxy)).toEqual(["custom-first", "name", "type", "server", "port", "password", "mtu", "ip"]);
    expect(parsedProxy).toEqual({
      "custom-first": "kept",
      name: "wg",
      type: "wireguard",
      server: "198.51.100.2",
      port: 51820,
      password: "",
      mtu: 1360,
      ip: "10.0.0.2/32",
    });

    const directToSocks = "proxies:\n  - name: d1\n    type: direct\n    udp: true\n";
    const converted = writeDiyProtocolNode(directToSocks, targetAt(directToSocks, 0), {
      ...readValues(directToSocks, 0),
      type: "socks5",
      server: "203.0.113.5",
      port: "1080",
      fields: [readValues(directToSocks, 0).fields[0], createDiyFieldEntry({ key: "username", kind: "string", value: "u" }, "u1")],
    });
    expect(Object.keys(load(converted).proxies[0])).toEqual(["name", "type", "server", "port", "udp", "username"]);

    const backToDirect = writeDiyProtocolNode(converted, targetAt(converted, 0), {
      ...readValues(converted, 0),
      type: "direct",
      server: "",
      port: "",
      fields: [],
    });
    expect(load(backToDirect).proxies[0]).toEqual({ name: "d1", type: "direct" });

    const brokenSource = "proxies:\n  - name: fixme\n    type: ss\n";
    const fixed = writeDiyProtocolNode(brokenSource, targetAt(brokenSource, 0), {
      ...readValues(brokenSource, 0),
      server: "203.0.113.9",
      port: "8388",
    });
    expect(parseClashYaml(fixed).nodes).toHaveLength(1);
  });

  it("rejects invalid drafts, unreadable YAML, duplicate names, and stale targets", () => {
    const source = "proxies:\n  - {name: hk, type: direct}\n  - {name: jp, type: direct}\n";
    const target = targetAt(source, 1);

    expect(() => writeDiyProtocolNode(source, null, { name: "", type: "direct", server: "", port: "", fields: [] })).toThrow(/节点名称/);
    expect(() => writeDiyProtocolNode("proxies: [\n", null, { name: "a", type: "direct", server: "", port: "", fields: [] })).toThrow();
    expect(() => writeDiyProtocolNode(source, target, { ...target.initial, name: "hk" })).toThrow(/同名/);
    expect(() => writeDiyProtocolNode(source, null, { name: "jp", type: "direct", server: "", port: "", fields: [] })).toThrow(/同名/);
    expect(() => writeDiyProtocolNode(source.replace("jp", "sg"), target, { ...target.initial, name: "jp2" })).toThrow(/已变化/);
    expect(() => writeDiyProtocolNode(source, { ...target, index: 5 }, { ...target.initial, name: "jp2" })).toThrow(/已变化/);
    expect(() => writeDiyProtocolNode("proxies: [{name: a, type: direct}]\n", targetAt("proxies: [{name: a, type: direct}]\n"), { name: "b", type: "direct", server: "", port: "", fields: [] })).toThrow(/行内列表/);
  });

  it("deletes nodes cleanly and surfaces errors for unreadable or invalid targets", () => {
    const multi = "# note\nproxies:\n  - name: a\n    type: direct\n  - name: b\n    type: direct\nrules: []\n";
    expect(deleteDiyProtocolNode(multi, 0)).toBe("# note\nproxies:\n  - name: b\n    type: direct\nrules: []\n");
    expect(deleteDiyProtocolNode("proxies:\n  - name: a\n    type: direct\nrules: []\n", 0)).toBe("proxies:\nrules: []\n");
    expect(deleteDiyProtocolNode("name: solo\ntype: direct\n", 0)).toBe("");
    expect(() => deleteDiyProtocolNode("proxies: [\n", 0)).toThrow();
    expect(() => deleteDiyProtocolNode("proxies: [{name: a, type: direct}]\n", 0)).toThrow(/行内列表/);
    expect(() => deleteDiyProtocolNode(multi, 9)).toThrow(/找不到要删除/);
  });
});
