import { describe, expect, it } from "vitest";
import * as yaml from "js-yaml";
import { parseClashYaml } from "@subboost/core/parser";
import { MAX_YAML_EXPANDED_NODES } from "@subboost/core/parser/limits";
import { generateClashYaml } from "@subboost/core/generator";
import {
  createDiyFieldEntry,
  deleteDiyProtocolNode,
  hasDiyProtocolFormErrors,
  newDiyProtocolFormValues,
  previewDiyProtocolNodeYaml,
  readDiyProtocolFormValues,
  validateDiyProtocolForm,
  writeDiyProtocolNode,
  type DiyProtocolFormValues,
} from "@subboost/core/subscription/diy-protocol-yaml-source";
import { readYamlSource } from "@subboost/core/subscription/yaml-source-nodes";
import { serializeSubscriptionSummaryData, validateSubscriptionNodeList } from "./crud";

type Proxy = Record<string, unknown>;

const WG_PRIVATE_KEY = `${"A".repeat(43)}=`;
const WG_PUBLIC_KEY = `${"B".repeat(43)}=`;
const WG_PEER_KEY = `${"C".repeat(43)}=`;
const WG_PSK = `${"D".repeat(43)}=`;
const SSH_PEM_PRIVATE_KEY = [
  "-----BEGIN OPENSSH PRIVATE KEY-----",
  "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW",
  "-----END OPENSSH PRIVATE KEY-----",
].join("\n");

const TEST_SUBSCRIPTION = {
  id: "sub-diy-contract",
  name: "DIY Contract",
  token: "token-diy-contract",
  isPrimary: false,
};

function runEndToEndPipeline(yamlContent: string) {
  const parsed = parseClashYaml(yamlContent);
  expect(parsed.errors).toEqual([]);

  const validated = validateSubscriptionNodeList(parsed.nodes);
  const persisted = JSON.parse(JSON.stringify(validated));
  const reloaded = validateSubscriptionNodeList(persisted);

  const summary = serializeSubscriptionSummaryData(
    TEST_SUBSCRIPTION,
    { config: { sources: [{ id: "src-1" }] }, nodes: reloaded },
    { subscriptionUrl: "https://subboost.example/s/token-diy-contract", includeCounts: true },
  );

  const generatedYaml = generateClashYaml({ nodes: reloaded, userConfig: { dnsYaml: "" } });
  const reparsed = parseClashYaml(generatedYaml);
  expect(reparsed.errors).toEqual([]);

  const output = yaml.load(generatedYaml) as { proxies: Proxy[] };
  return { parsed, reloaded, summary, generatedYaml, proxies: output.proxies };
}

function setPresetField(values: DiyProtocolFormValues, key: string, value: string): void {
  const field = values.fields.find((entry) => entry.key === key);
  if (!field) throw new Error(`Missing preset field: ${key}`);
  field.value = value;
}

describe("DIY custom protocol end-to-end contract", () => {
  it("round-trips an unknown protocol with string, number, boolean, array, and nested object fields verbatim", () => {
    const values: DiyProtocolFormValues = {
      name: "Edge MyProto",
      type: "myproto",
      server: "myproto.local.subboost.test",
      port: "8443",
      fields: [
        createDiyFieldEntry({ key: "mode", kind: "string", value: "turbo-v2" }, "f-str"),
        createDiyFieldEntry({ key: "keyword-str", kind: "string", value: "yes" }, "f-kw"),
        createDiyFieldEntry({ key: "numeric-str", kind: "string", value: "000123" }, "f-numstr"),
        createDiyFieldEntry({ key: "special-str", kind: "string", value: 'a: b # c [d] "e"' }, "f-special"),
        createDiyFieldEntry({ key: "retries", kind: "number", value: "5" }, "f-int"),
        createDiyFieldEntry({ key: "ratio", kind: "number", value: "0.75" }, "f-float"),
        createDiyFieldEntry({ key: "offset", kind: "number", value: "-12" }, "f-neg"),
        createDiyFieldEntry({ key: "enable-mux", kind: "boolean", value: "true" }, "f-true"),
        createDiyFieldEntry({ key: "skip-cert-verify", kind: "boolean", value: "false" }, "f-false"),
        createDiyFieldEntry({ key: "alpn", kind: "yaml", value: "[h3, h2]" }, "f-arr-str"),
        createDiyFieldEntry({ key: "backup-ports", kind: "yaml", value: "[443, 8443]" }, "f-arr-num"),
        createDiyFieldEntry(
          {
            key: "transport-opts",
            kind: "yaml",
            value: [
              "path: /myproto",
              "headers:",
              "  Host: edge.local.subboost.test",
              "max-streams: 16",
              "enabled: true",
              "tags:",
              "  - alpha",
              "  - beta",
            ].join("\n"),
          },
          "f-obj",
        ),
      ],
    };

    const written = writeDiyProtocolNode("", null, values);
    const { summary, proxies } = runEndToEndPipeline(written);

    expect(summary.nodeCount).toBe(1);
    expect(summary.protocolCounts).toEqual({ myproto: 1 });
    expect(proxies).toEqual([
      {
        name: "Edge MyProto",
        type: "myproto",
        server: "myproto.local.subboost.test",
        port: 8443,
        mode: "turbo-v2",
        "keyword-str": "yes",
        "numeric-str": "000123",
        "special-str": 'a: b # c [d] "e"',
        retries: 5,
        ratio: 0.75,
        offset: -12,
        "enable-mux": true,
        "skip-cert-verify": false,
        alpn: ["h3", "h2"],
        "backup-ports": [443, 8443],
        "transport-opts": {
          path: "/myproto",
          headers: { Host: "edge.local.subboost.test" },
          "max-streams": 16,
          enabled: true,
          tags: ["alpha", "beta"],
        },
      },
    ]);
  });

  it("canonicalizes custom protocol type casing and strips imported dialer-proxy controls", () => {
    const values: DiyProtocolFormValues = {
      name: "Mixed Case Proto",
      type: "MyProto",
      server: "myproto.local.subboost.test",
      port: "443",
      fields: [
        createDiyFieldEntry({ key: "custom-flag", kind: "boolean", value: "true" }, "f-flag"),
        createDiyFieldEntry({ key: "dialer-proxy", kind: "string", value: "Relay" }, "f-dialer"),
      ],
    };

    const written = writeDiyProtocolNode("", null, values);
    const { summary, proxies } = runEndToEndPipeline(written);

    expect(summary.nodeCount).toBe(1);
    expect(summary.protocolCounts).toEqual({ myproto: 1 });
    expect(proxies).toEqual([
      {
        name: "Mixed Case Proto",
        type: "myproto",
        server: "myproto.local.subboost.test",
        port: 443,
        "custom-flag": true,
      },
    ]);
    expect(proxies[0]).not.toHaveProperty("dialer-proxy");
  });
});

describe("Built-in niche protocol presets end-to-end contract", () => {
  it("round-trips mieru using port-range without port", () => {
    const values = newDiyProtocolFormValues([], "mieru");
    values.server = "mieru.local.subboost.test";
    setPresetField(values, "port-range", "10000-10100");
    setPresetField(values, "username", "alice");
    setPresetField(values, "password", "mieru-secret");

    const written = writeDiyProtocolNode("", null, values);
    const { summary, proxies } = runEndToEndPipeline(written);

    expect(summary.nodeCount).toBe(1);
    expect(summary.protocolCounts).toEqual({ mieru: 1 });
    expect(proxies).toEqual([
      {
        name: "Mieru 节点",
        type: "mieru",
        server: "mieru.local.subboost.test",
        "port-range": "10000-10100",
        transport: "TCP",
        username: "alice",
        password: "mieru-secret",
        multiplexing: "MULTIPLEXING_LOW",
        udp: true,
      },
    ]);
    expect(proxies[0]).not.toHaveProperty("port");
  });

  it("round-trips wireguard using peers YAML list without top-level server or port", () => {
    const values = newDiyProtocolFormValues([], "wireguard");
    values.name = "WireGuard Peers";
    values.server = "";
    values.port = "";
    setPresetField(values, "ip", "10.0.0.2/32");
    setPresetField(values, "private-key", WG_PRIVATE_KEY);
    setPresetField(values, "public-key", "");
    values.fields.push(
      createDiyFieldEntry(
        {
          key: "peers",
          kind: "yaml",
          value: [
            "- server: wg-peer1.local.subboost.test",
            "  port: 51820",
            `  public-key: ${WG_PEER_KEY}`,
            `  pre-shared-key: ${WG_PSK}`,
            "  allowed-ips:",
            "    - 0.0.0.0/0",
            '    - "::/0"',
            "  reserved: [1, 2, 3]",
          ].join("\n"),
        },
        "wg-peers",
      ),
    );

    const written = writeDiyProtocolNode("", null, values);
    const { summary, proxies } = runEndToEndPipeline(written);

    expect(summary.nodeCount).toBe(1);
    expect(summary.protocolCounts).toEqual({ wireguard: 1 });
    expect(proxies).toEqual([
      {
        name: "WireGuard Peers",
        type: "wireguard",
        ip: "10.0.0.2/32",
        "private-key": WG_PRIVATE_KEY,
        mtu: 1280,
        udp: true,
        peers: [
          {
            server: "wg-peer1.local.subboost.test",
            port: 51820,
            "public-key": WG_PEER_KEY,
            "pre-shared-key": WG_PSK,
            "allowed-ips": ["0.0.0.0/0", "::/0"],
            reserved: [1, 2, 3],
          },
        ],
      },
    ]);
    expect(proxies[0]).not.toHaveProperty("server");
    expect(proxies[0]).not.toHaveProperty("port");
  });

  it("round-trips standard single-endpoint wireguard", () => {
    const values = newDiyProtocolFormValues([], "wireguard");
    values.server = "wg.local.subboost.test";
    setPresetField(values, "ip", "10.0.0.3/32");
    setPresetField(values, "private-key", WG_PRIVATE_KEY);
    setPresetField(values, "public-key", WG_PUBLIC_KEY);

    const written = writeDiyProtocolNode("", null, values);
    const { summary, proxies } = runEndToEndPipeline(written);

    expect(summary.nodeCount).toBe(1);
    expect(summary.protocolCounts).toEqual({ wireguard: 1 });
    expect(proxies).toEqual([
      {
        name: "WireGuard 节点",
        type: "wireguard",
        server: "wg.local.subboost.test",
        port: 51820,
        ip: "10.0.0.3/32",
        "private-key": WG_PRIVATE_KEY,
        "public-key": WG_PUBLIC_KEY,
        mtu: 1280,
        udp: true,
      },
    ]);
  });

  it("round-trips masque, sudoku, trusttunnel, snell, and ssh presets", () => {
    const masque = newDiyProtocolFormValues([], "masque");
    masque.server = "masque.local.subboost.test";
    setPresetField(masque, "private-key", WG_PRIVATE_KEY);
    setPresetField(masque, "public-key", WG_PUBLIC_KEY);
    setPresetField(masque, "ip", "172.16.0.2");
    setPresetField(masque, "ipv6", "2606:4700:110::2");
    setPresetField(masque, "sni", "masque.local.subboost.test");

    const sudoku = newDiyProtocolFormValues([], "sudoku");
    sudoku.server = "sudoku.local.subboost.test";
    setPresetField(sudoku, "key", "sudoku-secret-key");

    const trusttunnel = newDiyProtocolFormValues([], "trusttunnel");
    trusttunnel.server = "tt.local.subboost.test";
    setPresetField(trusttunnel, "username", "tt-user");
    setPresetField(trusttunnel, "password", "tt-pass");
    setPresetField(trusttunnel, "sni", "tt.local.subboost.test");

    const snell = newDiyProtocolFormValues([], "snell");
    snell.server = "snell.local.subboost.test";
    setPresetField(snell, "psk", "snell-psk-secret");

    const sshPassword = newDiyProtocolFormValues([], "ssh");
    sshPassword.name = "SSH Password";
    sshPassword.server = "ssh.local.subboost.test";
    setPresetField(sshPassword, "username", "ops");
    setPresetField(sshPassword, "password", "ssh-secret");

    const sshPem = newDiyProtocolFormValues([], "ssh");
    sshPem.name = "SSH PEM";
    sshPem.server = "ssh-key.local.subboost.test";
    setPresetField(sshPem, "username", "ops");
    setPresetField(sshPem, "private-key", SSH_PEM_PRIVATE_KEY);

    const cases: Array<{ values: DiyProtocolFormValues; protocol: string; expected: Proxy }> = [
      {
        values: masque,
        protocol: "masque",
        expected: {
          name: "MASQUE 节点",
          type: "masque",
          server: "masque.local.subboost.test",
          port: 443,
          "private-key": WG_PRIVATE_KEY,
          "public-key": WG_PUBLIC_KEY,
          ip: "172.16.0.2",
          ipv6: "2606:4700:110::2",
          sni: "masque.local.subboost.test",
          udp: true,
        },
      },
      {
        values: sudoku,
        protocol: "sudoku",
        expected: {
          name: "Sudoku 节点",
          type: "sudoku",
          server: "sudoku.local.subboost.test",
          port: 443,
          key: "sudoku-secret-key",
          "aead-method": "chacha20-poly1305",
          "padding-min": 10,
          "padding-max": 30,
          "table-type": "prefer_ascii",
        },
      },
      {
        values: trusttunnel,
        protocol: "trusttunnel",
        expected: {
          name: "TrustTunnel 节点",
          type: "trusttunnel",
          server: "tt.local.subboost.test",
          port: 443,
          username: "tt-user",
          password: "tt-pass",
          sni: "tt.local.subboost.test",
          alpn: ["h2", "http/1.1"],
          "skip-cert-verify": false,
        },
      },
      {
        values: snell,
        protocol: "snell",
        expected: {
          name: "Snell 节点",
          type: "snell",
          server: "snell.local.subboost.test",
          port: 443,
          psk: "snell-psk-secret",
          version: 3,
          udp: true,
        },
      },
      {
        values: sshPassword,
        protocol: "ssh",
        expected: {
          name: "SSH Password",
          type: "ssh",
          server: "ssh.local.subboost.test",
          port: 22,
          username: "ops",
          password: "ssh-secret",
        },
      },
      {
        values: sshPem,
        protocol: "ssh",
        expected: {
          name: "SSH PEM",
          type: "ssh",
          server: "ssh-key.local.subboost.test",
          port: 22,
          username: "ops",
          "private-key": SSH_PEM_PRIVATE_KEY,
        },
      },
    ];

    let combinedYaml = "";
    for (const item of cases) {
      const singleYaml = writeDiyProtocolNode("", null, item.values);
      const single = runEndToEndPipeline(singleYaml);
      expect(single.summary.nodeCount).toBe(1);
      expect(single.summary.protocolCounts).toEqual({ [item.protocol]: 1 });
      expect(single.proxies).toEqual([item.expected]);

      combinedYaml = writeDiyProtocolNode(combinedYaml, null, item.values);
    }

    const combined = runEndToEndPipeline(combinedYaml);
    expect(combined.summary.nodeCount).toBe(cases.length);
    expect(combined.summary.protocolCounts).toEqual({
      ssh: 2,
      masque: 1,
      snell: 1,
      sudoku: 1,
      trusttunnel: 1,
    });
    expect(combined.proxies).toEqual(cases.map((item) => item.expected));
  });
});

describe("Multi-node YAML editing and deletion contract", () => {
  const VLESS_BLOCK = [
    "  # Standard VLESS sibling",
    "  - name: Tokyo VLESS",
    "    type: vless",
    "    server: vless.local.subboost.test",
    "    port: 443",
    "    uuid: 11111111-1111-4111-8111-111111111111",
    "    tls: true",
    "    servername: vless.local.subboost.test",
    "    network: ws",
    "    ws-opts:",
    "      path: /ws",
    "    client-fingerprint: chrome",
  ].join("\n");

  const MIERU_BLOCK = [
    "  # Niche Mieru sibling",
    "  - name: Osaka Mieru",
    "    type: mieru",
    "    server: mieru.local.subboost.test",
    "    port-range: 10000-10100",
    "    transport: TCP",
    "    username: alice",
    "    password: secret",
    "    multiplexing: MULTIPLEXING_LOW",
    "    udp: true",
  ].join("\n");

  const MULTI_NODE_YAML = [
    "# Top comment for mixed subscription",
    "proxies:",
    VLESS_BLOCK,
    "  # Custom DIY protocol node",
    "  - name: Edge MyProto",
    "    type: myproto",
    "    server: custom.local.subboost.test",
    "    port: 8443",
    "    mode: alpha",
    "    retries: 2",
    "    enable-mux: true",
    "    tags: [edge, primary]",
    "    nested-opts:",
    "      region: jp",
    "      weight: 10",
    MIERU_BLOCK,
    "# Footer comment",
    "rules:",
    "  - MATCH,DIRECT",
    "",
  ].join("\n");

  it("edits a custom node in place without altering comments or sibling nodes, then deletes it cleanly", () => {
    const read = readYamlSource(MULTI_NODE_YAML);
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error(read.reason);

    expect(read.document.entries.map((entry) => ({ name: entry.name, type: entry.type }))).toEqual([
      { name: "Tokyo VLESS", type: "vless" },
      { name: "Edge MyProto", type: "myproto" },
      { name: "Osaka Mieru", type: "mieru" },
    ]);

    const parsedForm = readDiyProtocolFormValues(read.document.entries[1].node);
    expect(parsedForm.ok).toBe(true);
    if (!parsedForm.ok) throw new Error(parsedForm.reason);

    const initial = parsedForm.values;
    const updated: DiyProtocolFormValues = {
      ...initial,
      fields: [
        ...initial.fields.map((field) => {
          if (field.key === "mode") return { ...field, value: "beta" };
          if (field.key === "retries") return { ...field, value: "5" };
          if (field.key === "enable-mux") return { ...field, value: "false" };
          if (field.key === "nested-opts") return { ...field, value: "region: sg\nweight: 25" };
          return field;
        }),
        createDiyFieldEntry({ key: "extra-list", kind: "yaml", value: "[x, y]" }, "added-list"),
      ],
    };

    const edited = writeDiyProtocolNode(MULTI_NODE_YAML, { index: 1, initial }, updated);
    expect(edited).toContain(`# Top comment for mixed subscription\nproxies:\n${VLESS_BLOCK}\n  # Custom DIY protocol node\n`);
    expect(edited).toContain(`\n${MIERU_BLOCK}\n# Footer comment\nrules:\n  - MATCH,DIRECT\n`);

    const afterEdit = runEndToEndPipeline(edited);
    expect(afterEdit.summary.nodeCount).toBe(3);
    expect(afterEdit.summary.protocolCounts).toEqual({ mieru: 1, myproto: 1, vless: 1 });
    expect(afterEdit.proxies[0]).toMatchObject({
      name: "Tokyo VLESS",
      type: "vless",
      server: "vless.local.subboost.test",
      port: 443,
      uuid: "11111111-1111-4111-8111-111111111111",
      tls: true,
      servername: "vless.local.subboost.test",
      network: "ws",
      "ws-opts": { path: "/ws" },
      "client-fingerprint": "chrome",
      udp: true,
    });
    expect(afterEdit.proxies[1]).toEqual({
      name: "Edge MyProto",
      type: "myproto",
      server: "custom.local.subboost.test",
      port: 8443,
      mode: "beta",
      retries: 5,
      "enable-mux": false,
      tags: ["edge", "primary"],
      "nested-opts": { region: "sg", weight: 25 },
      "extra-list": ["x", "y"],
    });
    expect(afterEdit.proxies[2]).toEqual({
      name: "Osaka Mieru",
      type: "mieru",
      server: "mieru.local.subboost.test",
      "port-range": "10000-10100",
      transport: "TCP",
      username: "alice",
      password: "secret",
      multiplexing: "MULTIPLEXING_LOW",
      udp: true,
    });

    const deleted = deleteDiyProtocolNode(edited, 1);
    expect(deleted).not.toContain("Edge MyProto");
    expect(deleted).not.toContain("myproto");
    expect(deleted).toContain(`# Top comment for mixed subscription\nproxies:\n${VLESS_BLOCK}\n`);
    expect(deleted).toContain(`${MIERU_BLOCK}\n# Footer comment\nrules:\n  - MATCH,DIRECT\n`);

    const afterDelete = runEndToEndPipeline(deleted);
    expect(afterDelete.summary.nodeCount).toBe(2);
    expect(afterDelete.summary.protocolCounts).toEqual({ mieru: 1, vless: 1 });
    expect(afterDelete.proxies).toEqual([afterEdit.proxies[0], afterEdit.proxies[2]]);

    const afterDeleteLast = deleteDiyProtocolNode(deleted, 1);
    expect(afterDeleteLast).not.toContain("Osaka Mieru");
    expect(afterDeleteLast).toContain(`# Top comment for mixed subscription\nproxies:\n${VLESS_BLOCK}\n`);
    expect(afterDeleteLast).toContain("# Footer comment\nrules:\n  - MATCH,DIRECT\n");

    const finalSibling = runEndToEndPipeline(afterDeleteLast);
    expect(finalSibling.summary.nodeCount).toBe(1);
    expect(finalSibling.summary.protocolCounts).toEqual({ vless: 1 });
    expect(finalSibling.proxies).toEqual([afterEdit.proxies[0]]);
  });
});

describe("DIY protocol security and invalid input rejection", () => {
  const validMyProto = (overrides: Partial<DiyProtocolFormValues> = {}): DiyProtocolFormValues => ({
    name: "Custom Node",
    type: "myproto",
    server: "custom.local.subboost.test",
    port: "8443",
    fields: [],
    ...overrides,
  });

  it.each([
    ["YAML alias", "*boom", /别名/],
    ["YAML anchor", "&anchor [1, 2]", /锚点/],
    ["YAML explicit JS tag", '!!js/function "() => {}"', /标签/],
    ["YAML explicit core tag", "!!str injected", /标签/],
    ["YAML verbatim tag", "!<tag:yaml.org,2002:str> injected", /标签/],
    ["YAML document marker", "---\na: 1", /文档标记/],
    ["YAML syntax budget bomb", "[".repeat(MAX_YAML_EXPANDED_NODES), /结构数量/],
  ])("rejects malicious %s in a yaml field before writing", (_label, payload, pattern) => {
    const values = validMyProto({
      fields: [createDiyFieldEntry({ key: "opts", kind: "yaml", value: payload }, "evil")],
    });

    const errors = validateDiyProtocolForm(values);
    expect(hasDiyProtocolFormErrors(errors)).toBe(true);
    expect(errors.fields?.evil?.value).toMatch(pattern);
    expect(previewDiyProtocolNodeYaml(values)).toEqual({ ok: false, error: expect.stringMatching(pattern) });
    expect(() => writeDiyProtocolNode("", null, values)).toThrow(pattern);
  });

  it.each(["", "   "])("rejects unknown protocol missing server (%j)", (server) => {
    const values = validMyProto({ server });
    const errors = validateDiyProtocolForm(values);
    expect(errors.server).toBe("缺少有效服务器地址");
    expect(() => writeDiyProtocolNode("", null, values)).toThrow(/缺少有效服务器地址/);
    expect(() => validateSubscriptionNodeList([{ name: "Custom Node", type: "myproto", server, port: 8443 }])).toThrow(
      /缺少有效服务器地址/,
    );
  });

  it.each(["", "0", "65536", "-1", "abc", "443.5"])("rejects unknown protocol invalid port (%j)", (port) => {
    const values = validMyProto({ port });
    const errors = validateDiyProtocolForm(values);
    expect(errors.port).toBe("端口必须是 1 到 65535 的整数");
    expect(() => writeDiyProtocolNode("", null, values)).toThrow(/端口必须是 1 到 65535 的整数/);
  });

  it("rejects unknown protocol invalid ports in persistence validation as well", () => {
    for (const badPort of [undefined, 0, 65536, -1, 443.5, "443"]) {
      expect(() =>
        validateSubscriptionNodeList([{ name: "Custom Node", type: "myproto", server: "custom.local.subboost.test", port: badPort }]),
      ).toThrow(/端口必须是 1 到 65535 的整数/);
    }
  });

  it("rejects invalid mieru port-range and invalid wireguard peers before writing", () => {
    const mieruBoth = validMyProto({
      type: "mieru",
      port: "443",
      fields: [createDiyFieldEntry({ key: "port-range", kind: "string", value: "10000-10100" }, "pr")],
    });
    expect(validateDiyProtocolForm(mieruBoth).form).toMatch(/不能同时设置/);
    expect(() => writeDiyProtocolNode("", null, mieruBoth)).toThrow(/不能同时设置/);

    const mieruInverted = validMyProto({
      type: "mieru",
      port: "",
      fields: [createDiyFieldEntry({ key: "port-range", kind: "string", value: "20000-10000" }, "pr")],
    });
    expect(validateDiyProtocolForm(mieruInverted).form).toMatch(/递增范围/);
    expect(() => writeDiyProtocolNode("", null, mieruInverted)).toThrow(/递增范围/);

    const wgEmptyPeers = validMyProto({
      type: "wireguard",
      server: "",
      port: "",
      fields: [
        createDiyFieldEntry({ key: "private-key", kind: "string", value: WG_PRIVATE_KEY }, "pk"),
        createDiyFieldEntry({ key: "peers", kind: "yaml", value: "[]" }, "peers"),
      ],
    });
    expect(validateDiyProtocolForm(wgEmptyPeers).form).toMatch(/peers/);
    expect(() => writeDiyProtocolNode("", null, wgEmptyPeers)).toThrow(/peers/);
  });
});
