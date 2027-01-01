import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const hookRuntime = vi.hoisted(() => ({
  active: false,
  slots: [] as unknown[],
  cursor: 0,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: <T,>(initial: T) => {
      if (!hookRuntime.active) return actual.useState(initial);
      const index = hookRuntime.cursor++;
      if (!(index in hookRuntime.slots)) {
        hookRuntime.slots[index] = initial;
      }
      const setState = (next: T) => {
        hookRuntime.slots[index] = next;
      };
      return [hookRuntime.slots[index] as T, setState] as const;
    },
    useRef: <T,>(initial: T) => {
      if (!hookRuntime.active) return actual.useRef(initial);
      const index = hookRuntime.cursor++;
      if (!(index in hookRuntime.slots)) {
        hookRuntime.slots[index] = { current: initial };
      }
      return hookRuntime.slots[index] as { current: T };
    },
  };
});

import {
  SourceInlineRemark,
  SourceRegionGroupsToggle,
  SourceStandaloneGroupToggle,
  type SourceInlineRemarkProps,
  type SourceRegionGroupsToggleProps,
  type SourceStandaloneGroupToggleProps,
} from "./source-inline-controls";

function mountComponent<P>(Component: (props: P) => React.ReactElement, initialProps: P) {
  const slots: unknown[] = [];
  let currentProps = initialProps;
  let tree!: React.ReactElement<Record<string, any>>;
  let html = "";

  const render = (nextProps?: P) => {
    if (nextProps !== undefined) {
      currentProps = nextProps;
    }
    hookRuntime.slots = slots;
    hookRuntime.cursor = 0;
    hookRuntime.active = true;
    try {
      tree = Component(currentProps) as React.ReactElement<Record<string, any>>;
    } finally {
      hookRuntime.active = false;
    }
    html = renderToStaticMarkup(tree);
    return { tree, html };
  };

  render();
  return {
    get tree() {
      return tree;
    },
    get html() {
      return html;
    },
    rerender: (nextProps?: P) => render(nextProps),
  };
}

describe("SourceInlineRemark", () => {
  it("renders fallback label when value is empty or whitespace and applies remark emphasis when set", () => {
    const onChange = vi.fn();
    const emptyView = mountComponent<SourceInlineRemarkProps>(SourceInlineRemark, {
      fallbackLabel: "订阅链接 #1",
      onChange,
    });

    expect(emptyView.tree.type).toBe("button");
    expect(emptyView.tree.props.title).toBe("点击编辑备注");
    expect(emptyView.tree.props["aria-label"]).toBe("编辑备注：订阅链接 #1");
    expect(emptyView.tree.props.className).toContain("text-fg-50");
    expect(emptyView.tree.props.className).toContain("max-w-[11rem]");
    expect(emptyView.html).toContain("订阅链接 #1");
    expect(emptyView.html).toContain("<svg");

    const filledView = mountComponent<SourceInlineRemarkProps>(SourceInlineRemark, {
      value: "  香港主力  ",
      fallbackLabel: "订阅链接 #1",
      onChange,
      compact: true,
      className: "ml-1",
    });

    expect(filledView.tree.props["aria-label"]).toBe("编辑备注：香港主力");
    expect(filledView.tree.props.className).toContain("font-medium");
    expect(filledView.tree.props.className).toContain("text-fg-80");
    expect(filledView.tree.props.className).toContain("max-w-[9rem]");
    expect(filledView.tree.props.className).toContain("ml-1");
    expect(filledView.html).toContain("香港主力");
  });

  it("enters edit mode on click, updates draft, and commits trimmed text on Enter without double-committing on blur", () => {
    const onChange = vi.fn();
    const view = mountComponent<SourceInlineRemarkProps>(SourceInlineRemark, {
      value: "旧备注",
      fallbackLabel: "订阅链接",
      onChange,
      compact: true,
      className: "edit-input",
    });

    view.tree.props.onClick();
    view.rerender();

    expect(view.tree.type).toBe("input");
    expect(view.tree.props.maxLength).toBe(40);
    expect(view.tree.props.value).toBe("旧备注");
    expect(view.tree.props.placeholder).toBe("订阅链接");
    expect(view.tree.props["aria-label"]).toBe("导入源备注");
    expect(view.tree.props.autoFocus).toBe(true);
    expect(view.tree.props.className).toContain("w-28");
    expect(view.tree.props.className).toContain("edit-input");

    const ignorePreventDefault = vi.fn();
    view.tree.props.onKeyDown({ key: "a", preventDefault: ignorePreventDefault });
    expect(ignorePreventDefault).not.toHaveBeenCalled();

    view.tree.props.onChange({ target: { value: "  新主力备注  " } });
    view.rerender();
    expect(view.tree.props.value).toBe("  新主力备注  ");

    const activeInput = view.tree;
    const enterPreventDefault = vi.fn();
    activeInput.props.onKeyDown({ key: "Enter", preventDefault: enterPreventDefault });
    activeInput.props.onBlur();
    view.rerender();

    expect(enterPreventDefault).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("新主力备注");
    expect(view.tree.type).toBe("button");
  });

  it("commits changed draft on blur and skips onChange when trimmed value is unchanged", () => {
    const onChange = vi.fn();
    const view = mountComponent<SourceInlineRemarkProps>(SourceInlineRemark, {
      value: "香港",
      fallbackLabel: "订阅链接",
      onChange,
    });

    view.tree.props.onClick();
    view.rerender();
    expect(view.tree.props.className).toContain("w-32");
    view.tree.props.onChange({ target: { value: "  香港  " } });
    view.rerender();
    view.tree.props.onBlur();
    view.rerender();

    expect(onChange).not.toHaveBeenCalled();
    expect(view.tree.type).toBe("button");

    view.tree.props.onClick();
    view.rerender();
    view.tree.props.onChange({ target: { value: "   " } });
    view.rerender();
    view.tree.props.onBlur();
    view.rerender();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("");
    expect(view.tree.type).toBe("button");
  });

  it("cancels editing on Escape and ignores subsequent unmount blur", () => {
    const onChange = vi.fn();
    const view = mountComponent<SourceInlineRemarkProps>(SourceInlineRemark, {
      fallbackLabel: "YAML 配置",
      onChange,
    });

    view.tree.props.onClick();
    view.rerender();
    view.tree.props.onChange({ target: { value: "未保存草稿" } });
    view.rerender();

    const unmountingInput = view.tree;
    const escapePreventDefault = vi.fn();
    unmountingInput.props.onKeyDown({ key: "Escape", preventDefault: escapePreventDefault });
    unmountingInput.props.onBlur();
    view.rerender();

    expect(escapePreventDefault).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(view.tree.type).toBe("button");
    expect(view.html).toContain("YAML 配置");
  });
});

describe("SourceStandaloneGroupToggle", () => {
  it("renders unchecked and checked states with checkbox ARIA attributes and toggles on click", () => {
    const onCheckedChange = vi.fn();
    const view = mountComponent<SourceStandaloneGroupToggleProps>(SourceStandaloneGroupToggle, {
      checked: false,
      onCheckedChange,
    });

    expect(view.tree.type).toBe("button");
    expect(view.tree.props.role).toBe("checkbox");
    expect(view.tree.props["aria-checked"]).toBe(false);
    expect(view.tree.props.title).toBe("单独成为一个代理分组，其他分流组与规则可直接选择该订阅分组");
    expect(view.tree.props.className).toContain("border-ink/10");
    expect(view.html).toContain("独立成组");
    expect(view.html).not.toContain("<svg");

    view.tree.props.onClick();
    expect(onCheckedChange).toHaveBeenNthCalledWith(1, true);

    view.rerender({
      checked: true,
      onCheckedChange,
      compact: true,
      className: "ml-auto",
    });

    expect(view.tree.props["aria-checked"]).toBe(true);
    expect(view.tree.props.className).toContain("border-primary-500/40");
    expect(view.tree.props.className).toContain("px-1.5");
    expect(view.tree.props.className).toContain("ml-auto");
    expect(view.html).toContain("<svg");

    view.tree.props.onClick();
    expect(onCheckedChange).toHaveBeenNthCalledWith(2, false);
  });
});

describe("SourceRegionGroupsToggle", () => {
  it("renders unchecked and checked region-groups pill with ARIA checkbox semantics and toggles on click", () => {
    const onCheckedChange = vi.fn();
    const view = mountComponent<SourceRegionGroupsToggleProps>(SourceRegionGroupsToggle, {
      checked: false,
      onCheckedChange,
    });

    expect(view.tree.type).toBe("button");
    expect(view.tree.props.role).toBe("checkbox");
    expect(view.tree.props["aria-checked"]).toBe(false);
    expect(view.tree.props.title).toBe("按该订阅已导入节点的地区自动拆分子分组（如 赔钱-美国），默认自动测速");
    expect(view.tree.props.className).toContain("border-ink/10");
    expect(view.html).toContain("地区分组");
    expect(view.html).not.toContain("<svg");

    view.tree.props.onClick();
    expect(onCheckedChange).toHaveBeenNthCalledWith(1, true);

    view.rerender({
      checked: true,
      onCheckedChange,
      compact: true,
      className: "ml-1",
    });

    expect(view.tree.props["aria-checked"]).toBe(true);
    expect(view.tree.props.className).toContain("border-primary-500/40");
    expect(view.tree.props.className).toContain("px-1.5");
    expect(view.tree.props.className).toContain("ml-1");
    expect(view.html).toContain("<svg");

    view.tree.props.onClick();
    expect(onCheckedChange).toHaveBeenNthCalledWith(2, false);
  });
});
