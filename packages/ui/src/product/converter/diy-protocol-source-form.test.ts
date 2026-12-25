import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DIY_PROTOCOL_PRESETS,
  newDiyProtocolFormValues,
  type DiyProtocolFormValues,
} from "@subboost/core/subscription/diy-protocol-yaml-source";

const mocks = vi.hoisted(() => ({
  buttons: [] as any[],
  iconButtons: [] as any[],
  inputs: [] as any[],
  textareas: [] as any[],
  chips: [] as any[],
  nativeButtons: [] as any[],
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
      const value = Object.prototype.hasOwnProperty.call(stateMock.overrides, index) ? stateMock.overrides[index] : initial;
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

vi.mock("react/jsx-runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react/jsx-runtime")>();
  const capture = (type: unknown, props: Record<string, unknown> | null) => {
    if (type === "button" && props) mocks.nativeButtons.push(props);
  };
  return {
    ...actual,
    jsx: (type: unknown, props: Record<string, unknown> | null, key?: unknown) => {
      capture(type, props);
      return actual.jsx(type as any, props, key as any);
    },
    jsxs: (type: unknown, props: Record<string, unknown> | null, key?: unknown) => {
      capture(type, props);
      return actual.jsxs(type as any, props, key as any);
    },
  };
});

vi.mock("lucide-react", () => ({
  ChevronDown: () => null,
  Plus: () => null,
  Trash2: () => null,
  X: () => null,
}));

vi.mock("@subboost/ui/motion/disclosure-chevron", () => ({
  DisclosureChevron: ({ open }: { open: boolean }) => React.createElement("span", { "data-chevron-open": String(open) }),
}));

vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: (props: any) => {
    mocks.buttons.push(props);
    return React.createElement("button", { type: props.type, "data-variant": props.variant }, props.children);
  },
}));

vi.mock("@subboost/ui/components/ui/icon-button", () => ({
  IconButton: (props: any) => {
    mocks.iconButtons.push(props);
    return React.createElement("button", { type: "button", "aria-label": props.label }, props.children);
  },
}));

vi.mock("@subboost/ui/components/ui/input", () => ({
  Input: (props: any) => {
    mocks.inputs.push(props);
    return React.createElement("input", {
      value: props.value,
      placeholder: props.placeholder,
      "aria-label": props["aria-label"],
      "aria-invalid": props["aria-invalid"],
      readOnly: true,
    });
  },
}));

vi.mock("@subboost/ui/components/ui/textarea", () => ({
  Textarea: (props: any) => {
    mocks.textareas.push(props);
    return React.createElement("textarea", {
      value: props.value,
      placeholder: props.placeholder,
      "aria-label": props["aria-label"],
      "aria-invalid": props["aria-invalid"],
      readOnly: true,
    });
  },
}));

vi.mock("@subboost/ui/components/ui/choice-group", () => ({
  ChoiceGroup: (props: any) => React.createElement("div", { role: "group", "aria-label": props.label }, props.children),
  ChoiceChip: (props: any) => {
    mocks.chips.push(props);
    return React.createElement("span", { "data-selected": String(props.selected) }, props.label);
  },
}));

import { DiyProtocolSourceForm } from "./diy-protocol-source-form";

function resetMocks() {
  mocks.buttons = [];
  mocks.iconButtons = [];
  mocks.inputs = [];
  mocks.textareas = [];
  mocks.chips = [];
  mocks.nativeButtons = [];
}

function withState<T>(overrides: Record<number, unknown>, render: () => T): T {
  resetMocks();
  stateMock.enabled = true;
  stateMock.callIndex = 0;
  stateMock.overrides = overrides;
  stateMock.setters = [];
  try {
    return render();
  } finally {
    stateMock.enabled = false;
  }
}

function textOf(node: React.ReactNode): string {
  return renderToStaticMarkup(React.createElement(React.Fragment, null, node));
}

function button(label: string) {
  const found = mocks.buttons.find((props) => textOf(props.children).includes(label));
  if (!found) throw new Error(`missing button ${label}`);
  return found;
}

function chip(label: string, occurrence = 0) {
  const matches = mocks.chips.filter((props) => textOf(props.label) === label);
  const found = matches[occurrence];
  if (!found) throw new Error(`missing chip ${label} (#${occurrence})`);
  return found;
}

const VALID_MIERU: DiyProtocolFormValues = {
  name: "Mieru 节点",
  type: "mieru",
  server: "edge.example.com",
  port: "",
  fields: [
    { id: "f-range", key: "port-range", kind: "string", value: "10000-10100" },
    { id: "f-mtu", key: "mtu", kind: "number", value: "1280" },
    { id: "f-udp", key: "udp", kind: "boolean", value: "true" },
    { id: "f-alpn", key: "alpn", kind: "yaml", value: "[h2, http/1.1]" },
  ],
};

function renderForm(
  initial: DiyProtocolFormValues,
  extra: Partial<React.ComponentProps<typeof DiyProtocolSourceForm>> = {},
  stateOverrides: Record<number, unknown> = {},
) {
  const handlers = {
    onApply: vi.fn(),
    toContent: vi.fn((values: DiyProtocolFormValues) => `content:${values.name}:${values.type}`),
  };
  const html = withState(stateOverrides, () =>
    renderToStaticMarkup(
      React.createElement(DiyProtocolSourceForm, {
        initial,
        takenNames: [],
        isEditing: false,
        applyLabel: "添加到 YAML",
        secondaryAction: React.createElement("button", { type: "button" }, "取消"),
        ...handlers,
        ...extra,
      }),
    ),
  );
  return { html, handlers, setters: stateMock.setters };
}

describe("DiyProtocolSourceForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders presets, base fields, empty custom fields hint, and actions in create mode", () => {
    const initial = newDiyProtocolFormValues([]);
    const { html } = renderForm(initial);

    expect(html).toContain("协议骨架预设");
    for (const preset of DIY_PROTOCOL_PRESETS) {
      expect(html).toContain(preset.label);
    }
    expect(chip("空白自定义").selected).toBe(true);
    expect(html).toContain("自由填写任意 Clash / Mihomo 协议类型与字段");
    expect(html).toContain("基础信息");
    expect(html).toContain("节点名称");
    expect(html).toContain("协议类型 type");
    expect(html).toContain("服务器 server");
    expect(html).toContain("端口 port");
    expect(html).toContain("自定义协议字段");
    expect(html).toContain("暂无自定义字段，可点击「添加字段」补充任意协议参数");
    expect(html).toContain("实时 YAML 预览");
    expect(html).toContain("待完善");
    expect(html).toContain("添加到 YAML");
    expect(html).not.toContain("删除此节点");
  });

  it("hides presets and conditionally renders delete button in edit mode", () => {
    const withDelete = renderForm(VALID_MIERU, { isEditing: true, applyLabel: "应用到 YAML", onDelete: vi.fn() });
    expect(withDelete.html).not.toContain("协议骨架预设");
    expect(withDelete.html).toContain("删除此节点");
    expect(withDelete.html).toContain("应用到 YAML");

    const withoutDelete = renderForm(VALID_MIERU, { isEditing: true, applyLabel: "应用到 YAML" });
    expect(withoutDelete.html).not.toContain("删除此节点");
  });

  it("applies starter presets, clears errors, uses preset placeholders, and falls back for unknown presets", () => {
    const initial = newDiyProtocolFormValues([]);
    const { setters } = renderForm(
      initial,
      { takenNames: ["Mieru 节点"] },
      { 2: { name: "请填写节点名称" }, 3: "上次保存失败" },
    );

    chip("Mieru").onClick();
    expect(setters[1]).toHaveBeenCalledWith("mieru");
    expect((setters[0] as any).lastValue).toMatchObject({
      name: "Mieru 节点 2",
      type: "mieru",
      port: "",
    });
    expect((setters[0] as any).lastValue.fields.map((f: any) => f.key)).toContain("port-range");
    expect(setters[2]).toHaveBeenCalledWith({});
    expect(setters[3]).toHaveBeenCalledWith(null);

    const mieruValues = newDiyProtocolFormValues([], "mieru");
    const mieruView = renderForm(mieruValues, {}, { 1: "mieru" });
    expect(mieruView.html).toContain("支持端口或 port-range 范围与多路复用");
    const valueInputs = mocks.inputs.filter((props) => props["aria-label"] === "字段值");
    expect(valueInputs[0].placeholder).toBe("10000-10100");
    expect(valueInputs[1].placeholder).toBe("字符串值");

    const fallbackView = renderForm(initial, {}, { 1: "non-existent-preset" });
    expect(fallbackView.html).toContain("自由填写任意 Clash / Mihomo 协议类型与字段");
  });

  it("updates base fields and clears only the edited field error and form error", () => {
    const { setters } = renderForm(
      VALID_MIERU,
      {},
      { 2: { name: "err-name", type: "err-type", server: "err-server", port: "err-port", form: "err-form" }, 3: "apply-err" },
    );
    const [nameInput, typeInput, serverInput, portInput] = mocks.inputs;

    nameInput.onChange({ target: { value: "新节点" } });
    expect((setters[0] as any).lastValue.name).toBe("新节点");
    expect((setters[2] as any).lastValue).toEqual({
      name: undefined,
      type: "err-type",
      server: "err-server",
      port: "err-port",
      form: undefined,
    });
    expect(setters[3]).toHaveBeenCalledWith(null);

    typeInput.onChange({ target: { value: "masque" } });
    expect((setters[0] as any).lastValue.type).toBe("masque");
    serverInput.onChange({ target: { value: "1.1.1.1" } });
    expect((setters[0] as any).lastValue.server).toBe("1.1.1.1");
    portInput.onChange({ target: { value: "8443" } });
    expect((setters[0] as any).lastValue.port).toBe("8443");

    const unchanged = renderForm(VALID_MIERU, {}, { 2: { port: "端口错误" } });
    mocks.inputs[0].onChange({ target: { value: "改名称" } });
    expect((unchanged.setters[2] as any).lastValue).toEqual({ port: "端口错误" });
  });

  it("renders all four custom field kinds, edits keys/values, switches kinds, adds and removes fields", () => {
    const fieldErrors = {
      "f-range": { key: "字段名重复", value: "值错误" },
      "f-mtu": { value: "请输入有效数字" },
      "f-alpn": { value: "YAML 片段无效" },
    };
    const { html, setters } = renderForm(VALID_MIERU, {}, { 2: { fields: fieldErrors, form: "整体错误" }, 3: "保存失败" });

    expect(html).toContain("字段名重复");
    expect(html).toContain("值错误");
    expect(html).toContain("请输入有效数字");
    expect(html).toContain("YAML 片段无效");
    expect(mocks.inputs.filter((p) => p["aria-label"] === "字段值").map((p) => p.placeholder)).toEqual([
      "字符串值",
      "数字，如 443 / 1280",
    ]);
    expect(mocks.textareas).toHaveLength(1);
    expect(mocks.textareas[0].placeholder).toBe("例如 [h2, http/1.1] 或多行嵌套 YAML");
    expect(mocks.textareas[0]["aria-invalid"]).toBe(true);
    expect(chip("true").selected).toBe(true);
    expect(chip("false").selected).toBe(false);

    button("添加字段").onClick();
    expect((setters[0] as any).lastValue.fields).toHaveLength(5);
    expect(setters[3]).toHaveBeenCalledWith(null);

    const keyInputs = mocks.inputs.filter((p) => p["aria-label"] === "字段名");
    keyInputs[0].onChange({ target: { value: "range-2" } });
    expect((setters[0] as any).lastValue.fields[0].key).toBe("range-2");
    expect((setters[0] as any).lastValue.fields[1].key).toBe("mtu");
    expect((setters[2] as any).lastValue).toEqual({
      form: undefined,
      fields: {
        "f-range": { key: undefined, value: "值错误" },
        "f-mtu": { value: "请输入有效数字" },
        "f-alpn": { value: "YAML 片段无效" },
      },
    });

    const valueInputs = mocks.inputs.filter((p) => p["aria-label"] === "字段值");
    valueInputs[1].onChange({ target: { value: "1400" } });
    expect((setters[0] as any).lastValue.fields[1].value).toBe("1400");
    expect((setters[2] as any).lastValue).toEqual({
      form: undefined,
      fields: {
        "f-range": { key: "字段名重复", value: "值错误" },
        "f-alpn": { value: "YAML 片段无效" },
      },
    });

    chip("false").onClick();
    expect((setters[0] as any).lastValue.fields[2].value).toBe("false");
    mocks.textareas[0].onChange({ target: { value: "[h3]" } });
    expect((setters[0] as any).lastValue.fields[3].value).toBe("[h3]");

    chip("布尔", 0).onClick();
    expect((setters[0] as any).lastValue.fields[0]).toMatchObject({ kind: "boolean", value: "true" });
    chip("文本", 2).onClick();
    expect((setters[0] as any).lastValue.fields[2]).toMatchObject({ kind: "string", value: "true" });

    mocks.iconButtons[0].onClick();
    expect((setters[0] as any).lastValue.fields.map((f: any) => f.id)).toEqual(["f-mtu", "f-udp", "f-alpn"]);
    expect((setters[2] as any).lastValue).toEqual({
      form: undefined,
      fields: {
        "f-mtu": { value: "请输入有效数字" },
        "f-alpn": { value: "YAML 片段无效" },
      },
    });
  });

  it("handles boolean kind normalization when value is already false and edge cases in field error clearing", () => {
    const singleFalse: DiyProtocolFormValues = {
      ...VALID_MIERU,
      fields: [{ id: "f1", key: "flag", kind: "string", value: "false" }],
    };

    const formOnly = renderForm(singleFalse, {}, { 2: { form: "顶层错误" } });
    chip("布尔").onClick();
    expect((formOnly.setters[0] as any).lastValue.fields[0]).toEqual({
      id: "f1",
      key: "flag",
      kind: "boolean",
      value: "false",
    });
    expect((formOnly.setters[2] as any).lastValue).toEqual({ form: undefined, fields: undefined });

    const singleErr = renderForm(singleFalse, {}, { 2: { fields: { f1: { key: "字段名不能为空" } } } });
    mocks.iconButtons[0].onClick();
    expect((singleErr.setters[2] as any).lastValue).toEqual({ form: undefined, fields: undefined });

    const noErr = renderForm(singleFalse);
    mocks.inputs.find((p) => p["aria-label"] === "字段名").onChange({ target: { value: "flag2" } });
    expect((noErr.setters[2] as any).lastValue).toEqual({});
  });
});

describe("DiyProtocolSourceForm preview, submit, and inline confirmations", () => {
  beforeEach(() => vi.clearAllMocks());

  it("toggles live YAML preview and renders valid YAML or validation status when expanded", () => {
    const collapsed = renderForm(VALID_MIERU);
    expect(collapsed.html).toContain("有效");
    expect(collapsed.html).not.toContain("<pre");
    const toggleBtn = mocks.nativeButtons.find((props) => props["aria-expanded"] === false);
    expect(toggleBtn).toBeDefined();
    toggleBtn.onClick();
    expect((collapsed.setters[4] as any).lastValue).toBe(true);

    const expandedValid = renderForm(VALID_MIERU, {}, { 4: true });
    expect(expandedValid.html).toContain('data-theme="dark"');
    expect(expandedValid.html).toContain("name: Mieru 节点");
    expect(expandedValid.html).toContain("type: mieru");
    const closeBtn = mocks.nativeButtons.find((props) => props["aria-expanded"] === true);
    closeBtn.onClick();
    expect((expandedValid.setters[4] as any).lastValue).toBe(false);

    const expandedInvalid = renderForm({ ...VALID_MIERU, type: "" }, {}, { 4: true });
    expect(expandedInvalid.html).toContain("待完善");
    expect(expandedInvalid.html).toContain('role="status"');
    expect(expandedInvalid.html).toContain("请填写协议类型");
  });

  it("validates before applying, reports write errors, and shows form or apply error banner", () => {
    const valid = renderForm(VALID_MIERU);
    button("添加到 YAML").onClick();
    expect(valid.handlers.toContent).toHaveBeenCalledWith(VALID_MIERU);
    expect(valid.handlers.onApply).toHaveBeenCalledWith("content:Mieru 节点:mieru");

    const invalid = renderForm({ ...VALID_MIERU, name: "   " });
    button("添加到 YAML").onClick();
    expect(invalid.handlers.toContent).not.toHaveBeenCalled();
    expect(invalid.handlers.onApply).not.toHaveBeenCalled();
    expect(invalid.setters[2]).toHaveBeenCalledWith(expect.objectContaining({ name: "请填写节点名称" }));

    const thrownError = renderForm(VALID_MIERU, {
      toContent: () => {
        throw new Error("本 YAML 中已有同名节点");
      },
    });
    button("添加到 YAML").onClick();
    expect(thrownError.handlers.onApply).not.toHaveBeenCalled();
    expect(thrownError.setters[3]).toHaveBeenCalledWith("本 YAML 中已有同名节点");

    const thrownNonError = renderForm(VALID_MIERU, {
      toContent: () => {
        throw "unexpected";
      },
    });
    button("添加到 YAML").onClick();
    expect(thrownNonError.setters[3]).toHaveBeenCalledWith("无法生成自定义协议 YAML");

    const withFormErr = renderForm(VALID_MIERU, {}, { 2: { form: "导入器校验失败" }, 3: "应用失败" });
    expect(withFormErr.html).toContain("导入器校验失败");
    expect(withFormErr.html).not.toContain("应用失败");

    const withApplyErr = renderForm(VALID_MIERU, {}, { 3: "应用失败" });
    expect(withApplyErr.html).toContain("应用失败");
  });

  it("handles requestClose immediately when clean and confirms before discarding dirty edits", () => {
    const cleanRef = { current: null as any };
    const clean = renderForm(VALID_MIERU, { ref: cleanRef });
    const cleanLeave = { apply: vi.fn(), discard: vi.fn() };
    cleanRef.current.requestClose(cleanLeave);
    expect(cleanLeave.discard).toHaveBeenCalledTimes(1);
    expect(clean.setters[5]).not.toHaveBeenCalled();

    const editedValues: DiyProtocolFormValues = { ...VALID_MIERU, name: "已修改节点" };
    const dirtyRef = { current: null as any };
    const dirty = renderForm(VALID_MIERU, { ref: dirtyRef }, { 0: editedValues, 6: true });
    const dirtyLeave = { apply: vi.fn(), discard: vi.fn() };
    dirtyRef.current.requestClose(dirtyLeave);
    expect(dirtyLeave.discard).not.toHaveBeenCalled();
    expect(dirty.setters[6]).toHaveBeenCalledWith(false);
    expect(dirty.setters[5]).toHaveBeenCalledWith(true);

    const confirmingRef = { current: null as any };
    const confirming = renderForm(VALID_MIERU, { ref: confirmingRef }, { 0: editedValues, 5: true });
    expect(confirming.html).toContain("当前修改尚未应用");
    expect(confirming.html).not.toContain("添加到 YAML");

    button("应用并继续").onClick();
    button("放弃修改").onClick();
    expect(confirming.setters[5]).toHaveBeenCalledWith(false);

    const leave = { apply: vi.fn(), discard: vi.fn() };
    confirmingRef.current.requestClose(leave);

    button("应用并继续").onClick();
    expect(leave.apply).toHaveBeenCalledWith("content:已修改节点:mieru");
    expect(confirming.handlers.onApply).not.toHaveBeenCalled();

    button("放弃修改").onClick();
    expect(leave.discard).toHaveBeenCalledTimes(1);

    button("继续编辑").onClick();
    expect(confirming.setters[5]).toHaveBeenCalledWith(false);

    const invalidConfirmRef = { current: null as any };
    renderForm(VALID_MIERU, { ref: invalidConfirmRef }, { 0: { ...VALID_MIERU, name: "" }, 5: true });
    const invalidLeave = { apply: vi.fn(), discard: vi.fn() };
    invalidConfirmRef.current.requestClose(invalidLeave);
    button("应用并继续").onClick();
    expect(invalidLeave.apply).not.toHaveBeenCalled();
  });

  it("handles inline delete confirmation flow in edit mode", () => {
    const onDelete = vi.fn();
    const edit = renderForm(VALID_MIERU, { isEditing: true, applyLabel: "应用到 YAML", onDelete });
    button("删除此节点").onClick();
    expect(edit.setters[6]).toHaveBeenCalledWith(true);

    const confirming = renderForm(VALID_MIERU, { isEditing: true, applyLabel: "应用到 YAML", onDelete }, { 6: true });
    expect(confirming.html).toContain("确定从这份 YAML 源中删除该节点？其余节点与注释会保留。");
    expect(confirming.html).not.toContain("应用到 YAML");

    button("取消").onClick();
    expect(confirming.setters[6]).toHaveBeenCalledWith(false);

    button("确认删除").onClick();
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
