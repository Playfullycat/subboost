import { describe, expect, it } from "vitest";
import { buildNodeEndpointKey, getNodeEndpointError, isValidMieruPortRange } from "./node-endpoint";

const peer = { server: "local.subboost.test", port: 443, "public-key": "A".repeat(43) + "=" };

describe("alternative endpoint input boundaries", () => {
  it.each([123, "0-443", "443-65536", "65536-65537", "443-440", "443", "443-444-445"])("rejects invalid Mieru range %s", (range) => {
    expect(isValidMieruPortRange(range)).toBe(false);
  });

  it("accepts valid Mieru port ranges and builds stable endpoint keys", () => {
    expect(isValidMieruPortRange("1000-2000")).toBe(true);
    expect(buildNodeEndpointKey({ type: "ss", server: "local.subboost.test", port: 8388 })).toBe("local.subboost.test-8388");
    expect(buildNodeEndpointKey({ type: "mieru", server: "local.subboost.test", "port-range": "1000-2000" })).toContain(
      '"port-range":"1000-2000"'
    );
    expect(buildNodeEndpointKey({ type: "wireguard", peers: [peer] })).toContain('"type":"wireguard"');
    expect(buildNodeEndpointKey({ type: "direct" })).toContain('"type":"direct"');
  });

  it.each([
    { type: 123 },
    { type: "wireguard", peers: [] },
    { type: "wireguard", peers: "invalid" },
    { type: "wireguard", peers: [null] },
    { type: "wireguard", peers: [[]] },
    { type: "wireguard", peers: [{ server: "", port: 443, "public-key": "k" }] },
    { type: "wireguard", peers: [peer], server: "local.subboost.test" },
    { type: "mieru", server: "local.subboost.test", port: 443, "port-range": "1000-2000" },
    { type: "mieru", server: "local.subboost.test", "port-range": "2000-1000" },
  ])("rejects malformed or half-specified endpoints", (node) => {
    expect(getNodeEndpointError(node)).not.toBeNull();
  });

  it("accepts builtin pseudo-nodes, peer-only WireGuard, Mieru port-range, and WireGuard peers alongside a complete top-level endpoint", () => {
    expect(getNodeEndpointError({ type: "direct" })).toBeNull();
    expect(getNodeEndpointError({ type: "wireguard", peers: [peer] })).toBeNull();
    expect(getNodeEndpointError({ type: "mieru", server: "local.subboost.test", "port-range": "1000-2000" })).toBeNull();
    expect(getNodeEndpointError({ type: "wireguard", peers: [peer], server: "local.subboost.test", port: 8443 })).toBeNull();
  });
});
