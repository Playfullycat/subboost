import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  buttons: [] as any[],
  chips: [] as any[],
  dialogs: [] as any[],
  inputs: [] as any[],
  switches: [] as any[],
  textareas: [] as any[],
}));

vi.mock("@radix-ui/react-popover", () => ({
  Anchor: (props: any) => React.createElement("span", null, props.children),
  Arrow: () => React.createElement("span", null, "arrow"),
  Content: ({ children, sideOffset: _sideOffset, ...props }: any) => React.createElement("div", props, children),
  Close: (props: any) => React.createElement("button", null, props.children),
  Portal: (props: any) => React.createElement("div", null, props.children),
  Root: (props: any) => React.createElement("div", null, props.children),
  Trigger: (props: any) => React.createElement("div", null, props.children),
}));
vi.mock("lucide-react", () => ({
  CircleHelp: () => React.createElement("span", null, "circle-help-icon"),
  FileCode: () => React.createElement("span", null, "file-code-icon"),
  HelpCircle: () => React.createElement("span", null, "help-icon"),
  Link2: () => React.createElement("span", null, "link-icon"),
  Plus: () => React.createElement("span", null, "plus-icon"),
  Server: () => React.createElement("span", null, "server-icon"),
}));
vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: (props: any) => {
    mocks.buttons.push(props);
    return React.createElement("button", props, props.children);
  },
}));
vi.mock("@subboost/ui/components/ui/choice-group", () => ({
  ChoiceGroup: (props: any) => React.createElement("div", { "aria-label": props.label }, props.children),
  ChoiceChip: (props: any) => {
    mocks.chips.push(props);
    return React.createElement("button", { type: "button", "aria-pressed": props.selected }, props.label);
  },
}));
vi.mock("@subboost/ui/components/ui/dialog", () => ({
  Dialog: (props: any) => {
    mocks.dialogs.push(props);
    return React.createElement("div", null, props.children);
  },
  DialogContent: (props: any) => React.createElement("section", props, props.children),
  DialogBody: (props: any) => React.createElement("div", props, props.children),
  DialogHeader: (props: any) => React.createElement("header", props, props.children),
  DialogTitle: (props: any) => React.createElement("h2", props, props.children),
}));
vi.mock("@subboost/ui/components/ui/input", () => ({
  Input: (props: any) => {
    mocks.inputs.push(props);
    return React.createElement("input", props);
  },
}));
vi.mock("@subboost/ui/components/ui/switch", () => ({
  Switch: (props: any) => {
    mocks.switches.push(props);
    return React.createElement("input", { type: "checkbox", checked: props.checked, onChange: props.onCheckedChange });
  },
}));
vi.mock("@subboost/ui/components/ui/textarea", () => ({
  Textarea: (props: any) => {
    mocks.textareas.push(props);
    return React.createElement("textarea", props);
  },
}));
vi.mock("@subboost/core/node-name-template", () => ({
  DEFAULT_NODE_NAME_TEMPLATE: "{tag}-{name}",
}));
vi.mock("../constants", () => ({
  sourceTypeInfo: {
    url: { label: "订阅链接", placeholder: "https://example.com/sub" },
    yaml: { label: "YAML 配置", placeholder: "proxies:" },
    nodes: { label: "节点链接", placeholder: "ss://node" },
  },
}));

import { InputSourceEditorDialog } from "./input-source-editor-dialog";

const urlSource = {
  id: "source-url",
  type: "url",
  content: "https://example.com/sub",
  tag: "A",
  nameTemplate: "{tag}-{name}",
  useProxyProviders: false,
  userinfoUrl: "https://example.com/userinfo",
  userinfoUserAgent: "Clash.Meta",
};

function renderDialog(props: Partial<React.ComponentProps<typeof InputSourceEditorDialog>> = {}) {
  mocks.buttons = [];
  mocks.chips = [];
  mocks.dialogs = [];
  mocks.inputs = [];
  mocks.switches = [];
  mocks.textareas = [];
  const handlers = {
    source: urlSource as any,
    previewName: "A-Node",
    onClose: vi.fn(),
    onUpdateContent: vi.fn(),
    onUpdateMeta: vi.fn(),
    ...props,
  } as React.ComponentProps<typeof InputSourceEditorDialog>;
  const html = renderToStaticMarkup(React.createElement(InputSourceEditorDialog, handlers));
  return { html, handlers };
}

describe("InputSourceEditorDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders closed state and forwards dialog close", () => {
    const { html, handlers } = renderDialog({ source: null });

    expect(html).toContain("高级编辑");
    expect(html).not.toContain("标签（tag）");

    mocks.dialogs[0].onOpenChange(true);
    mocks.dialogs[0].onOpenChange(false);
    mocks.buttons[0].onClick();

    expect(handlers.onClose).toHaveBeenCalledTimes(2);
  });

  it("edits URL source metadata, remark, group toggles, fetch User-Agent presets, and proxy-provider options", () => {
    const { html, handlers } = renderDialog();

    expect(html).toContain("高级编辑：订阅链接");
    expect(html).toContain("备注");
    expect(html).toContain("独立成为分流代理组");
    expect(html).toContain("按地区自动拆分子分组");
    expect(html).toContain("拉取订阅 User-Agent（防风控）");
    expect(html).toContain("留空默认使用 Clash Verge 单次请求；指定后严格仅用该 UA 请求 1 次，不轮询多客户端或浏览器 UA");
    expect(html).toContain("proxy-providers模式");
    expect(html).toContain("proxy-providers 模式");
    expect(html).toContain("subscription-userinfo");

    mocks.inputs[0].onChange({ target: { value: "主力机场" } });
    mocks.inputs[0].onChange({ target: { value: "" } });
    mocks.inputs[1].onChange({ target: { value: "B" } });
    mocks.inputs[2].onChange({ target: { value: "{name}" } });
    expect(mocks.inputs[3]).toEqual(expect.objectContaining({ value: "A-Node", readOnly: true }));
    mocks.inputs[4].onChange({ target: { value: "https://next.example/sub" } });
    expect(mocks.inputs[5]).toEqual(expect.objectContaining({ placeholder: "默认：clash-verge/v2.5.2（留空即可）" }));
    mocks.inputs[5].onChange({ target: { value: "CustomClash/1.0" } });
    mocks.inputs[5].onChange({ target: { value: "" } });
    mocks.inputs[6].onChange({ target: { value: "https://next.example/userinfo" } });
    mocks.inputs[7].onChange({ target: { value: "Meta" } });
    mocks.switches[0].onCheckedChange(true);
    mocks.switches[0].onCheckedChange(false);
    mocks.switches[1].onCheckedChange(true);
    mocks.switches[1].onCheckedChange(false);
    mocks.switches[2].onCheckedChange(true);

    expect(mocks.chips.map((chip) => chip.label)).toEqual([
      "默认 (Clash Verge)",
      "Mihomo",
      "Clash Meta Android",
      "FlClash",
      "v2rayN",
    ]);
    expect(mocks.chips[0].selected).toBe(true);
    mocks.chips[3].onClick();
    mocks.chips[0].onClick();

    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { remark: "主力机场" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { remark: undefined });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { tag: "B" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { nameTemplate: "{name}" });
    expect(handlers.onUpdateContent).toHaveBeenCalledWith("source-url", "https://next.example/sub");
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { userAgent: "CustomClash/1.0" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { userAgent: undefined });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { userAgent: "FlClash/v0.8.86 clash-verge" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { userinfoUrl: "https://next.example/userinfo" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { userinfoUserAgent: "Meta" });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { standaloneGroup: true });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { standaloneGroup: undefined });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { regionGroups: true });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { regionGroups: undefined });
    expect(handlers.onUpdateMeta).toHaveBeenCalledWith("source-url", { useProxyProviders: true });

    renderDialog({
      source: {
        ...urlSource,
        remark: "已有备注",
        standaloneGroup: true,
        regionGroups: true,
        userAgent: " FlClash/v0.8.86 clash-verge ",
      } as any,
    });
    expect(mocks.inputs[0]).toEqual(expect.objectContaining({ value: "已有备注" }));
    expect(mocks.switches[0]).toEqual(expect.objectContaining({ checked: true }));
    expect(mocks.switches[1]).toEqual(expect.objectContaining({ checked: true }));
    expect(mocks.chips[3].selected).toBe(true);

    const providerDialog = renderDialog({
      source: { ...urlSource, useProxyProviders: true } as any,
    });
    expect(providerDialog.html).not.toContain("拉取订阅 User-Agent（防风控）");
    expect(mocks.chips).toHaveLength(0);
  });

  it("edits yaml and node text sources with a textarea", () => {
    const yaml = renderDialog({
      source: { id: "source-yaml", type: "yaml", content: "proxies: []" } as any,
      previewName: "Node",
    });

    expect(yaml.html).toContain("高级编辑：YAML 配置");
    mocks.textareas[0].onChange({ target: { value: "proxy-groups: []" } });
    expect(yaml.handlers.onUpdateContent).toHaveBeenCalledWith("source-yaml", "proxy-groups: []");

    const nodes = renderDialog({
      source: { id: "source-nodes", type: "nodes", content: "ss://node" } as any,
      previewName: "Node",
    });
    expect(nodes.html).toContain("高级编辑：节点链接");
    mocks.textareas[0].onChange({ target: { value: "ss://next" } });
    expect(nodes.handlers.onUpdateContent).toHaveBeenCalledWith("source-nodes", "ss://next");
  });
});
