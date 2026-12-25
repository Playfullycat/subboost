import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParsedNode } from "@subboost/core/types/node";
import type { SubscriptionSource } from "@subboost/ui/store/config-store";

const mocks = vi.hoisted(() => ({
  buttons: [] as Array<Record<string, any>>,
  choiceGroups: [] as Array<Record<string, any>>,
  chips: [] as Array<Record<string, any>>,
  dropdownMenus: [] as Array<Record<string, any>>,
  dropdownItems: [] as Array<Record<string, any>>,
  icons: [] as Array<{ name: string; props: Record<string, any> }>,
  userInfoDisplay: null as { traffic?: string; expire?: string } | null,
}));

function makeIcon(name: string) {
  function MockIcon(props: Record<string, any>) {
    mocks.icons.push({ name, props });
    return React.createElement("svg", { "data-icon": name, ...props });
  }
  MockIcon.displayName = name;
  return MockIcon;
}

vi.mock("lucide-react", () => ({
  FileCode: makeIcon("FileCode"),
  HelpCircle: makeIcon("HelpCircle"),
  Link2: makeIcon("Link2"),
  Menu: makeIcon("Menu"),
  Plus: makeIcon("Plus"),
  Server: makeIcon("Server"),
  SlidersHorizontal: makeIcon("SlidersHorizontal"),
}));

vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: (props: Record<string, any>) => {
    mocks.buttons.push(props);
    return React.createElement("button", { type: props.type, className: props.className, "aria-label": props["aria-label"] }, props.children);
  },
}));

vi.mock("@subboost/ui/components/ui/choice-group", () => ({
  ChoiceGroup: (props: Record<string, any>) => {
    mocks.choiceGroups.push(props);
    return React.createElement("div", { role: "radiogroup", "aria-label": props.label, className: props.className }, props.children);
  },
  ChoiceChip: (props: Record<string, any>) => {
    mocks.chips.push(props);
    return React.createElement(
      "button",
      { type: "button", title: props.title, "data-selected": String(props.selected), className: props.className },
      props.label
    );
  },
}));

vi.mock("@subboost/ui/components/ui/dropdown-menu", () => ({
  DropdownMenu: (props: Record<string, any>) => {
    mocks.dropdownMenus.push(props);
    return React.createElement("div", { "data-open": String(props.open) }, props.children);
  },
  DropdownMenuTrigger: (props: Record<string, any>) => React.createElement("div", null, props.children),
  DropdownMenuContent: (props: Record<string, any>) => React.createElement("div", { className: props.className }, props.children),
  DropdownMenuItem: (props: Record<string, any>) => {
    mocks.dropdownItems.push(props);
    return React.createElement("div", { role: "menuitem", className: props.className }, props.children);
  },
}));

vi.mock("@subboost/ui/components/ui/popover", () => ({
  Popover: (props: Record<string, any>) => React.createElement("div", null, props.children),
  PopoverTrigger: (props: Record<string, any>) => React.createElement("div", null, props.children),
  PopoverContent: (props: Record<string, any>) => React.createElement("div", { className: props.className }, props.children),
  PopoverArrow: () => null,
}));

vi.mock("@subboost/ui/product/subscription/subscription-userinfo-display", () => ({
  getSubscriptionUserInfoDisplay: () => mocks.userInfoDisplay,
}));

import { AddSourceMenu, SourceStatusPopover, SourceTypeChoices } from "./source-controls";

function resetCaptures() {
  mocks.buttons = [];
  mocks.choiceGroups = [];
  mocks.chips = [];
  mocks.dropdownMenus = [];
  mocks.dropdownItems = [];
  mocks.icons = [];
  mocks.userInfoDisplay = null;
}

describe("SourceTypeChoices", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCaptures();
  });

  it("renders all source types, reflects active selection, and forwards changes", () => {
    const onChange = vi.fn();
    const html = renderToStaticMarkup(React.createElement(SourceTypeChoices, { value: "yaml", onChange }));

    expect(html).toContain("订阅链接");
    expect(html).toContain("YAML 配置");
    expect(html).toContain("节点链接");
    expect(mocks.choiceGroups[0]).toEqual(expect.objectContaining({ label: "导入源类型", className: "gap-1" }));
    expect(mocks.chips.map((chip) => ({ title: chip.title, selected: chip.selected }))).toEqual([
      { title: "订阅链接", selected: false },
      { title: "YAML 配置", selected: true },
      { title: "节点链接", selected: false },
    ]);

    mocks.chips[0].onClick();
    mocks.chips[2].onClick();
    expect(onChange).toHaveBeenNthCalledWith(1, "url");
    expect(onChange).toHaveBeenNthCalledWith(2, "nodes");
  });

  it("uses tighter spacing in compact mode", () => {
    renderToStaticMarkup(React.createElement(SourceTypeChoices, { value: "url", onChange: vi.fn(), compact: true }));
    expect(mocks.choiceGroups[0].className).toBe("gap-0.5");
  });
});

describe("SourceStatusPopover", () => {
  const baseSource: SubscriptionSource = {
    id: "s1",
    type: "url",
    content: "https://example.com/sub",
    parsed: true,
    nodeCount: 12,
  };
  const nodes: ParsedNode[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    resetCaptures();
  });

  it("renders nothing when the source is unparsed or lacks a node count", () => {
    expect(renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: { ...baseSource, parsed: false }, nodes }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: { ...baseSource, nodeCount: undefined }, nodes }))).toBe("");
  });

  it("renders traffic, expiry, and fallback user info details", () => {
    mocks.userInfoDisplay = { traffic: "10 GB / 100 GB", expire: "2027-01-01" };
    const fullHtml = renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: baseSource, nodes }));
    expect(fullHtml).toContain("✓ 12 节点");
    expect(fullHtml).toContain("已用流量：10 GB / 100 GB");
    expect(fullHtml).toContain("到期时间：2027-01-01");

    mocks.userInfoDisplay = { traffic: "5 GB" };
    const trafficOnlyHtml = renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: baseSource, nodes }));
    expect(trafficOnlyHtml).toContain("已用流量：5 GB");
    expect(trafficOnlyHtml).not.toContain("到期时间：");

    mocks.userInfoDisplay = { expire: "2027-06-01" };
    const expireOnlyHtml = renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: baseSource, nodes }));
    expect(expireOnlyHtml).not.toContain("已用流量：");
    expect(expireOnlyHtml).toContain("到期时间：2027-06-01");

    mocks.userInfoDisplay = null;
    const emptyHtml = renderToStaticMarkup(React.createElement(SourceStatusPopover, { source: baseSource, nodes }));
    expect(emptyHtml).toContain("暂无已用流量/到期时间信息");
  });
});

describe("AddSourceMenu", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetCaptures();
  });

  it("renders standard source types without a DIY entry when onAddDiy is omitted", () => {
    const onOpenChange = vi.fn();
    const onAdd = vi.fn();
    const html = renderToStaticMarkup(React.createElement(AddSourceMenu, { open: true, onOpenChange, onAdd }));

    expect(html).toContain("添加订阅/节点源");
    expect(html).toContain("订阅链接");
    expect(html).toContain("YAML 配置");
    expect(html).toContain("节点链接");
    expect(html).toContain("输入订阅链接，系统将自动获取节点");
    expect(html).not.toContain("DIY 协议节点");
    expect(html).not.toContain("用可视化表单添加小众或自定义协议节点");
    expect(mocks.dropdownMenus[0]).toEqual(expect.objectContaining({ open: true, onOpenChange }));
    expect(mocks.buttons[0].className).toContain("h-8");
    expect(mocks.dropdownItems).toHaveLength(3);
    expect(mocks.dropdownItems[0].className).toContain("py-2.5");

    mocks.dropdownItems[0].onSelect();
    mocks.dropdownItems[1].onSelect();
    mocks.dropdownItems[2].onSelect();
    expect(onAdd).toHaveBeenNthCalledWith(1, "url");
    expect(onAdd).toHaveBeenNthCalledWith(2, "yaml");
    expect(onAdd).toHaveBeenNthCalledWith(3, "nodes");
  });

  it("renders the DIY protocol node item below a divider and triggers onAddDiy when provided", () => {
    const onAdd = vi.fn();
    const onAddDiy = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(AddSourceMenu, { open: true, onOpenChange: vi.fn(), onAdd, onAddDiy })
    );

    expect(html).toContain("border-t border-ink/10");
    expect(html).toContain("DIY 协议节点");
    expect(html).toContain("用可视化表单添加小众或自定义协议节点");
    expect(html.indexOf("节点链接")).toBeLessThan(html.indexOf("DIY 协议节点"));
    expect(mocks.dropdownItems).toHaveLength(4);
    expect(mocks.dropdownItems[3].className).toContain("py-2.5");

    const slidersIcon = mocks.icons.find((entry) => entry.name === "SlidersHorizontal");
    expect(slidersIcon?.props).toEqual(
      expect.objectContaining({ className: "h-4 w-4 text-indigo-400", "aria-hidden": "true" })
    );

    mocks.dropdownItems[3].onSelect();
    expect(onAddDiy).toHaveBeenCalledTimes(1);
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("omits descriptions and uses compact sizing when compact is true", () => {
    const onAddDiy = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(AddSourceMenu, { open: false, onOpenChange: vi.fn(), onAdd: vi.fn(), onAddDiy, compact: true })
    );

    expect(mocks.buttons[0].className).toContain("h-7");
    expect(mocks.dropdownItems).toHaveLength(4);
    for (const item of mocks.dropdownItems) {
      expect(item.className).toContain("py-2");
      expect(item.className).not.toContain("py-2.5");
    }
    expect(html).toContain("DIY 协议节点");
    expect(html).not.toContain("输入订阅链接，系统将自动获取节点");
    expect(html).not.toContain("用可视化表单添加小众或自定义协议节点");
  });
});
