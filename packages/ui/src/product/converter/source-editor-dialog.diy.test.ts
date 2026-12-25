import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  readDiyProtocolFormValues,
  type DiyProtocolFormValues,
} from "@subboost/core/subscription/diy-protocol-yaml-source";
import { readYamlSource } from "@subboost/core/subscription/yaml-source-nodes";

const mocks = vi.hoisted(() => ({
  buttons: [] as any[],
  chips: [] as any[],
  dialogs: [] as any[],
  tabs: [] as any[],
  deleteOverride: null as null | ((content: string, index: number) => string),
}));

const stateMock = vi.hoisted(() => ({
  enabled: false,
  callIndex: 0,
  overrides: {} as Record<number, unknown>,
  setters: [] as Array<ReturnType<typeof vi.fn>>,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      if (!stateMock.enabled) return actual.useState(initial);
      const index = stateMock.callIndex++;
      const fallback = typeof initial === "function" ? (initial as () => unknown)() : initial;
      const value = Object.prototype.hasOwnProperty.call(stateMock.overrides, index)
        ? stateMock.overrides[index]
        : fallback;
      const setter = vi.fn((next: unknown) => {
        const resolved = typeof next === "function" ? (next as (prev: unknown) => unknown)(value) : next;
        (setter as any).lastValue = resolved;
        return resolved;
      });
      stateMock.setters[index] = setter;
      return [value, setter];
    },
    useImperativeHandle: (ref: any, create: () => unknown, deps?: React.DependencyList) => {
      if (!stateMock.enabled) return actual.useImperativeHandle(ref, create as any, deps);
      if (typeof ref === "function") ref(create());
      else if (ref) ref.current = create();
    },
  };
});

vi.mock("@subboost/core/subscription/diy-protocol-yaml-source", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@subboost/core/subscription/diy-protocol-yaml-source")>();
  return {
    ...actual,
    deleteDiyProtocolNode: (content: string, index: number) =>
      mocks.deleteOverride ? mocks.deleteOverride(content, index) : actual.deleteDiyProtocolNode(content, index),
  };
});

vi.mock("lucide-react", () => ({
  ChevronDown: () => null,
  CircleHelp: () => null,
  Eye: () => null,
  EyeOff: () => null,
  FileCode: () => null,
  HelpCircle: () => null,
  Link2: () => null,
  Plus: () => null,
  Server: () => null,
  Trash2: () => null,
  X: () => null,
}));

vi.mock("@subboost/ui/motion/disclosure-chevron", () => ({
  DisclosureChevron: () => null,
}));

vi.mock("@radix-ui/react-popover", () => ({
  Anchor: (props: any) => props.children,
  Arrow: () => null,
  Close: (props: any) => props.children,
  Content: (props: any) => props.children,
  Portal: (props: any) => props.children,
  Root: (props: any) => props.children,
  Trigger: (props: any) => props.children,
}));

vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: (props: any) => {
    mocks.buttons.push(props);
    return React.createElement("button", { type: props.type }, props.children);
  },
}));

vi.mock("@subboost/ui/components/ui/icon-button", () => ({
  IconButton: (props: any) => React.createElement("button", { type: "button", "aria-label": props.label }, props.children),
}));

vi.mock("@subboost/ui/components/ui/input", () => ({
  Input: (props: any) => React.createElement("input", { value: props.value, readOnly: true }),
}));

vi.mock("@subboost/ui/components/ui/textarea", () => ({
  Textarea: (props: any) => React.createElement("textarea", { value: props.value, readOnly: true }),
}));

vi.mock("@subboost/ui/components/ui/choice-group", () => ({
  ChoiceGroup: (props: any) => React.createElement("div", { "aria-label": props.label }, props.children),
  ChoiceChip: (props: any) => {
    mocks.chips.push(props);
    return React.createElement("span", { "data-selected": String(props.selected), title: props.title }, props.label);
  },
}));

vi.mock("@subboost/ui/components/ui/dialog", () => ({
  Dialog: (props: any) => {
    mocks.dialogs.push(props);
    return React.createElement("div", null, props.children);
  },
  DialogContent: (props: any) => React.createElement("section", null, props.children),
  DialogBody: (props: any) => React.createElement("div", null, props.children),
  DialogHeader: (props: any) => React.createElement("header", null, props.children),
  DialogTitle: (props: any) => React.createElement("h2", null, props.children),
}));

vi.mock("@subboost/ui/components/ui/switch", () => ({ Switch: () => null }));

vi.mock("@subboost/ui/components/ui/tabs", () => ({
  Tabs: (props: any) => {
    mocks.tabs.push(props);
    return React.createElement("div", null, props.children);
  },
  TabsList: (props: any) => React.createElement("div", null, props.children),
  TabsTrigger: (props: any) => React.createElement("button", null, props.children),
  TabsContent: (props: any) =>
    props.value === mocks.tabs[mocks.tabs.length - 1]?.value ? React.createElement("div", null, props.children) : null,
}));

import { SourceEditorDialog } from "./source-editor-dialog";

const MIXED_YAML = [
  "# keep comment",
  "proxies:",
  "  - name: Mieru-HK",
  "    type: mieru",
  "    server: hk.example.com",
  "    port-range: 10000-10100",
  "    transport: TCP",
  "  - name: PlainNode",
  "    type: snell",
  "    server: sg.example.com",
  "    port: 443",
  "    psk: secret",
  "",
].join("\n");

const NEW_MIERU_VALUES: DiyProtocolFormValues = {
  name: "Mieru-JP",
  type: "mieru",
  server: "jp.example.com",
  port: "",
  fields: [
    { id: "f-range", key: "port-range", kind: "string", value: "20000-20100" },
    { id: "f-transport", key: "transport", kind: "string", value: "TCP" },
  ],
};

function valuesOf(content: string, index: number): DiyProtocolFormValues {
  const read = readYamlSource(content);
  if (!read.ok) throw new Error(read.reason);
  const parsed = readDiyProtocolFormValues(read.document.entries[index].node);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.values;
}

function resetMocks() {
  mocks.buttons = [];
  mocks.chips = [];
  mocks.dialogs = [];
  mocks.tabs = [];
}

function textOf(node: React.ReactNode): string {
  return renderToStaticMarkup(React.createElement(React.Fragment, null, node));
}

function button(label: string) {
  const found = mocks.buttons.find((props) => textOf(props.children).includes(label));
  if (!found) throw new Error(`missing button ${label}`);
  return found;
}

function chip(text: string) {
  const found = mocks.chips.find((props) => textOf(props.label).includes(text));
  if (!found) throw new Error(`missing chip ${text}`);
  return found;
}

const STATE_SLOT = {
  page: 0,
  tailscaleSelection: 1,
  tailscaleDraft: 2,
  diySelection: 3,
  diyDraft: 4,
  diyNotice: 5,
  formValues: 6,
  confirmingLeave: 11,
  confirmingDelete: 12,
} as const;

type StateSlotName = keyof typeof STATE_SLOT;

function renderDialog(
  content: string,
  extra: Partial<React.ComponentProps<typeof SourceEditorDialog>> = {},
  stateOverrides: Partial<Record<StateSlotName, unknown>> = {},
) {
  resetMocks();
  stateMock.enabled = true;
  stateMock.callIndex = 0;
  stateMock.overrides = Object.fromEntries(
    Object.entries(stateOverrides).map(([name, value]) => [STATE_SLOT[name as StateSlotName], value]),
  );
  stateMock.setters = [];
  const props: React.ComponentProps<typeof SourceEditorDialog> = {
    source: { id: "diy-src", type: "yaml", content },
    previewName: "Node",
    onClose: vi.fn(),
    onUpdateContent: vi.fn(),
    onUpdateMeta: vi.fn(),
    onApplyContent: vi.fn(),
    tailscaleStateDirs: [],
    initialPage: "diy",
    ...extra,
  };
  try {
    const html = renderToStaticMarkup(React.createElement(SourceEditorDialog, props));
    const setter = (name: StateSlotName) => stateMock.setters[STATE_SLOT[name]];
    return { html, props, setter, tabs: mocks.tabs[0] };
  } finally {
    stateMock.enabled = false;
  }
}

describe("SourceEditorDialog DIY protocol tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteOverride = null;
  });

  it("opens directly on the DIY tab when initialPage is diy and on Tailscale when initialPage is tailscale", () => {
    const empty = renderDialog("");
    expect(empty.tabs.value).toBe("diy");
    expect(empty.html).toContain(">YAML</button>");
    expect(empty.html).toContain(">Tailscale</button>");
    expect(empty.html).toContain(">DIY 协议</button>");
    expect(empty.html).toContain("用表单添加或修改小众或自定义协议节点");
    expect(empty.html).toContain("协议骨架预设");
    expect(empty.html).toContain("添加到 YAML");
    expect(empty.html).not.toContain("选择 DIY 协议节点");

    const ts = renderDialog(MIXED_YAML, { initialPage: "tailscale" });
    expect(ts.tabs.value).toBe("tailscale");
    expect(ts.html).toContain("添加到 YAML");
    expect(ts.html).not.toContain("无法用表单写入这份 YAML");
  });

  it("lists all YAML entries with name and protocol type chips and loads a chosen node into edit mode", () => {
    const withUnnamed = `${MIXED_YAML}  - server: bare.example.com\n    port: 443\n`;
    const creating = renderDialog(withUnnamed);

    expect(creating.html).toContain("选择 DIY 协议节点");
    expect(chip("新建节点").selected).toBe(true);
    expect(chip("Mieru-HK").selected).toBe(false);
    expect(chip("Mieru-HK").title).toBe("Mieru-HK (mieru)");
    expect(textOf(chip("Mieru-HK").label)).toContain("mieru");
    expect(chip("PlainNode").title).toBe("PlainNode (snell)");
    expect(chip("（未命名）").title).toBe("");
    expect(textOf(chip("（未命名）").label)).not.toContain("opacity-65");

    chip("新建节点").onClick();
    expect(creating.setter("diySelection")).not.toHaveBeenCalled();

    chip("Mieru-HK").onClick();
    expect(creating.setter("diySelection")).toHaveBeenCalledWith(0);
    expect(creating.setter("diyNotice")).toHaveBeenCalledWith(null);
    expect(creating.setter("diyDraft")).not.toHaveBeenCalled();

    const editing = renderDialog(MIXED_YAML, {}, { diySelection: 0 });
    expect(chip("Mieru-HK").selected).toBe(true);
    expect(editing.html).toContain("应用到 YAML");
    expect(editing.html).toContain("删除此节点");
    expect(editing.html).not.toContain("协议骨架预设");

    chip("新建节点").onClick();
    expect(editing.setter("diySelection")).toHaveBeenCalledWith("new");
    expect(editing.setter("diyDraft")).toHaveBeenCalledWith(expect.objectContaining({ name: "DIY 节点" }));
    expect(editing.setter("diyNotice")).toHaveBeenCalledWith(null);
  });

  it("adds and updates nodes, resets to a fresh draft, and shows a notice with a View YAML action", () => {
    const added = renderDialog(MIXED_YAML, {}, { formValues: NEW_MIERU_VALUES });
    button("添加到 YAML").onClick();

    expect(added.props.onUpdateContent).toHaveBeenCalledWith(
      "diy-src",
      expect.stringContaining("name: Mieru-JP"),
    );
    expect(added.setter("diySelection")).toHaveBeenCalledWith("new");
    expect(added.setter("diyDraft")).toHaveBeenCalledWith(expect.objectContaining({ name: "DIY 节点" }));
    expect(added.setter("diyNotice")).toHaveBeenCalledWith("已添加节点并写入 YAML");

    const editedNode: DiyProtocolFormValues = { ...valuesOf(MIXED_YAML, 0), server: "hk2.example.com" };
    const updated = renderDialog(MIXED_YAML, {}, { diySelection: 0, formValues: editedNode });
    button("应用到 YAML").onClick();

    expect(updated.props.onUpdateContent).toHaveBeenCalledWith(
      "diy-src",
      expect.stringContaining("server: hk2.example.com"),
    );
    expect(updated.setter("diySelection")).toHaveBeenCalledWith("new");
    expect(updated.setter("diyNotice")).toHaveBeenCalledWith("已更新节点并写入 YAML");

    const withNotice = renderDialog(MIXED_YAML, {}, { diyNotice: "已添加节点并写入 YAML" });
    expect(withNotice.html).toContain("已添加节点并写入 YAML");
    expect(withNotice.html).toContain("查看 YAML");
    button("查看 YAML").onClick();
    expect(withNotice.setter("page")).toHaveBeenCalledWith("yaml");
  });

  it("deletes an existing node and reports deletion errors in the notice banner", () => {
    const deleting = renderDialog(MIXED_YAML, {}, { diySelection: 0, confirmingDelete: true });
    button("确认删除").onClick();

    expect(deleting.props.onUpdateContent).toHaveBeenCalledWith(
      "diy-src",
      expect.not.stringContaining("Mieru-HK"),
    );
    expect(deleting.props.onUpdateContent).toHaveBeenCalledWith(
      "diy-src",
      expect.stringContaining("PlainNode"),
    );
    expect(deleting.setter("diySelection")).toHaveBeenCalledWith("new");
    expect(deleting.setter("diyDraft")).toHaveBeenCalledWith(expect.objectContaining({ name: "DIY 节点" }));
    expect(deleting.setter("diyNotice")).toHaveBeenCalledWith("已从 YAML 中删除该节点");

    mocks.deleteOverride = () => {
      throw new Error("删除校验失败");
    };
    const errDelete = renderDialog(MIXED_YAML, {}, { diySelection: 0, confirmingDelete: true });
    button("确认删除").onClick();
    expect(errDelete.props.onUpdateContent).not.toHaveBeenCalled();
    expect(errDelete.setter("diyNotice")).toHaveBeenCalledWith("删除校验失败");

    mocks.deleteOverride = () => {
      throw "unknown";
    };
    const fallbackDelete = renderDialog(MIXED_YAML, {}, { diySelection: 0, confirmingDelete: true });
    button("确认删除").onClick();
    expect(fallbackDelete.setter("diyNotice")).toHaveBeenCalledWith("无法删除该节点");
  });

  it("shows blocked reasons for inline lists, anchors, missing indices, and unreadable entries", () => {
    const inlineYaml = "proxies: [{name: Mieru-HK, type: mieru, server: hk.example.com, port: 443}]\n";

    const inlineNew = renderDialog(inlineYaml);
    expect(inlineNew.html).toContain("无法用表单写入这份 YAML");
    expect(inlineNew.html).toContain("行内列表");
    expect(mocks.buttons.some((props) => textOf(props.children).includes("添加到 YAML"))).toBe(false);
    button("完成").onClick();
    expect(inlineNew.props.onClose).toHaveBeenCalledTimes(1);

    const inlineEdit = renderDialog(inlineYaml, {}, { diySelection: 0 });
    expect(inlineEdit.html).toContain("无法用表单写入这份 YAML");
    expect(inlineEdit.html).toContain("行内列表");

    const anchored = renderDialog("x: &a v\nproxies:\n  - {name: n, type: mieru, server: *a}\n");
    expect(anchored.html).toContain("无法用表单写入这份 YAML");
    expect(anchored.html).toContain("YAML 锚点");

    const missing = renderDialog(MIXED_YAML, {}, { diySelection: 99 });
    expect(missing.html).toContain("找不到该节点");

    const unreadable = renderDialog("proxies:\n  - name: [bad]\n    type: mieru\n", {}, { diySelection: 0 });
    expect(unreadable.html).toContain("无法用表单写入这份 YAML");
    expect(unreadable.html).toContain("基础字段 name 必须是标量值");
  });

  it("guards unsaved edits when switching tabs, switching nodes, or closing the dialog", () => {
    const dirtyValues: DiyProtocolFormValues = { ...valuesOf(MIXED_YAML, 0), server: "dirty.example.com" };

    const fromYaml = renderDialog(MIXED_YAML, { initialPage: "yaml" });
    fromYaml.tabs.onValueChange("diy");
    expect(fromYaml.setter("page")).toHaveBeenCalledWith("diy");

    const clean = renderDialog(MIXED_YAML, {}, { diySelection: 0 });
    clean.tabs.onValueChange("tailscale");
    expect(clean.setter("page")).toHaveBeenCalledWith("tailscale");
    expect(clean.setter("tailscaleSelection")).toHaveBeenCalledWith("new");
    expect(clean.setter("tailscaleDraft")).toHaveBeenCalledWith(expect.objectContaining({ name: "tailscale" }));
    mocks.dialogs[0].onOpenChange(false);
    expect(clean.props.onClose).toHaveBeenCalledTimes(1);

    const dirty = renderDialog(MIXED_YAML, {}, { diySelection: 0, formValues: dirtyValues });
    dirty.tabs.onValueChange("yaml");
    chip("新建节点").onClick();
    mocks.dialogs[0].onOpenChange(false);
    button("完成").onClick();
    expect(dirty.setter("confirmingLeave")).toHaveBeenCalledTimes(4);
    expect(dirty.setter("page")).not.toHaveBeenCalled();
    expect(dirty.setter("diySelection")).not.toHaveBeenCalled();
    expect(dirty.props.onClose).not.toHaveBeenCalled();

    const applySwitch = renderDialog(MIXED_YAML, {}, { diySelection: 0, formValues: dirtyValues, confirmingLeave: true });
    applySwitch.tabs.onValueChange("tailscale");
    button("应用并继续").onClick();
    expect(applySwitch.props.onUpdateContent).toHaveBeenCalledWith(
      "diy-src",
      expect.stringContaining("server: dirty.example.com"),
    );
    expect(applySwitch.setter("page")).toHaveBeenCalledWith("tailscale");
    expect(applySwitch.setter("tailscaleSelection")).toHaveBeenCalledWith("new");

    const confirmClose = renderDialog(MIXED_YAML, {}, { diySelection: 0, formValues: dirtyValues, confirmingLeave: true });
    mocks.dialogs[0].onOpenChange(false);
    button("应用并继续").onClick();
    expect(confirmClose.props.onApplyContent).toHaveBeenCalledWith(
      expect.stringContaining("server: dirty.example.com"),
    );
    button("放弃修改").onClick();
    expect(confirmClose.props.onClose).toHaveBeenCalledTimes(1);
  });
});
