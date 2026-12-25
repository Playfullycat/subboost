import { describe, expect, it } from "vitest";
import { buildSourceDisplayLabel } from "./source-display-label";

describe("buildSourceDisplayLabel", () => {
  it("returns trimmed remark directly without order for single or multiple sources", () => {
    expect(
      buildSourceDisplayLabel({
        typeLabel: "订阅链接",
        remark: "  主力机场  ",
        tag: "HK",
        order: 1,
        total: 1,
      })
    ).toBe("主力机场");

    expect(
      buildSourceDisplayLabel({
        typeLabel: "订阅链接",
        remark: "备用节点",
        tag: "JP",
        order: 2,
        total: 3,
      })
    ).toBe("备用节点");

    expect(
      buildSourceDisplayLabel({
        typeLabel: "订阅链接",
        remark: "家宽专线",
        tag: "US",
        order: 3,
        total: 4,
        orderPlacement: "prefix",
      })
    ).toBe("家宽专线");
  });

  it("falls back to tag or typeLabel when remark is empty or whitespace-only", () => {
    expect(
      buildSourceDisplayLabel({
        typeLabel: "订阅链接",
        remark: "   ",
        tag: " HK ",
        order: 2,
        total: 3,
      })
    ).toBe("HK #2");

    expect(
      buildSourceDisplayLabel({
        typeLabel: " YAML 配置 ",
        remark: "  \t ",
        order: 2,
        total: 3,
        orderPlacement: "prefix",
      })
    ).toBe("#2 YAML 配置");
  });

  it("prefers trimmed custom tags and omits order when total is at most one or non-finite", () => {
    expect(buildSourceDisplayLabel({ typeLabel: "订阅链接", tag: " HK ", order: 3, total: 1 })).toBe("HK");
    expect(buildSourceDisplayLabel({ typeLabel: "订阅链接", order: 2, total: Number.NaN })).toBe("订阅链接");
  });

  it("falls back to type labels or a generic source label", () => {
    expect(buildSourceDisplayLabel({ typeLabel: " YAML 配置 ", order: 1, total: 2 })).toBe("YAML 配置 #1");
    expect(buildSourceDisplayLabel({ typeLabel: " ", order: 2, total: 3 })).toBe("导入源 #2");
    expect(
      buildSourceDisplayLabel({ typeLabel: undefined as unknown as string, order: 1, total: 1 })
    ).toBe("导入源");
  });

  it("normalizes invalid order values and supports prefix placement", () => {
    expect(
      buildSourceDisplayLabel({
        typeLabel: "节点链接",
        order: Number.NaN,
        total: 2.8,
        orderPlacement: "prefix",
      })
    ).toBe("#1 节点链接");
  });
});
