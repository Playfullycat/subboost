import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stateMock = vi.hoisted(() => ({
  enabled: false,
  callIndex: 0,
  overrides: {} as Record<number, unknown>,
  setters: [] as Array<ReturnType<typeof vi.fn>>,
  refValues: [] as Array<{ current: unknown }>,
  refCallIndex: 0,
  cleanups: [] as Array<() => void>,
}));

const mocks = vi.hoisted(() => ({
  buttons: [] as any[],
  dialogs: [] as any[],
  qrProps: [] as any[],
  toast: vi.fn(),
  copyTextToClipboard: vi.fn(),
  downloadQrSvgAsPng: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      if (!stateMock.enabled) return actual.useState(initial);
      const index = stateMock.callIndex++;
      const value = Object.prototype.hasOwnProperty.call(stateMock.overrides, index)
        ? stateMock.overrides[index]
        : initial;
      const setter = vi.fn();
      stateMock.setters[index] = setter;
      return [value, setter];
    },
    useRef: (initial: unknown) => {
      if (!stateMock.enabled) return actual.useRef(initial);
      const index = stateMock.refCallIndex++;
      if (!stateMock.refValues[index]) {
        stateMock.refValues[index] = { current: initial };
      }
      return stateMock.refValues[index];
    },
    useEffect: (effect: () => void | (() => void), deps?: React.DependencyList) => {
      if (!stateMock.enabled) return actual.useEffect(effect, deps);
      const cleanup = effect();
      if (typeof cleanup === "function") {
        stateMock.cleanups.push(cleanup);
      }
    },
  };
});

vi.mock("lucide-react", () => ({
  Check: () => React.createElement("span", { "data-icon": "check" }),
  Copy: () => React.createElement("span", { "data-icon": "copy" }),
  Download: () => React.createElement("span", { "data-icon": "download" }),
  ExternalLink: () => React.createElement("span", { "data-icon": "external-link" }),
  QrCode: () => React.createElement("span", { "data-icon": "qr-code" }),
  ShieldAlert: () => React.createElement("span", { "data-icon": "shield-alert" }),
}));

vi.mock("qrcode.react", () => ({
  QRCodeSVG: React.forwardRef<SVGSVGElement, any>(function MockQRCodeSVG(props, ref) {
    mocks.qrProps.push({ ...props, ref });
    return React.createElement("svg", {
      "data-qr-value": props.value,
      "data-qr-size": props.size,
      "data-qr-margin": props.marginSize,
      "data-qr-level": props.level,
      "aria-label": props.title,
    });
  }),
}));

vi.mock("@subboost/ui/components/ui/button", () => ({
  Button: ({ asChild, children, ...props }: any) => {
    mocks.buttons.push({ asChild, children, ...props });
    if (asChild) {
      return React.createElement(React.Fragment, null, children);
    }
    return React.createElement("button", props, children);
  },
}));

vi.mock("@subboost/ui/components/ui/dialog", () => ({
  Dialog: (props: any) => {
    mocks.dialogs.push(props);
    return React.createElement(
      "div",
      { "data-dialog-open": String(props.open) },
      props.open ? props.children : null
    );
  },
  DialogContent: (props: any) => React.createElement("div", { className: props.className }, props.children),
  DialogDescription: (props: any) => React.createElement("p", null, props.children),
  DialogHeader: (props: any) => React.createElement("header", null, props.children),
  DialogTitle: (props: any) => React.createElement("h2", null, props.children),
}));

vi.mock("@subboost/ui/components/ui/toaster", () => ({
  toast: mocks.toast,
}));

vi.mock("@subboost/ui/lib/clipboard", () => ({
  copyTextToClipboard: mocks.copyTextToClipboard,
}));

vi.mock("@subboost/ui/lib/qr-download", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@subboost/ui/lib/qr-download")>();
  return {
    ...actual,
    downloadQrSvgAsPng: mocks.downloadQrSvgAsPng,
  };
});

import { SubscriptionQrButton, SubscriptionQrCode } from "./subscription-qr-code";

function renderQrButton(
  props: { url: string; name?: string; iconOnly?: boolean },
  options: {
    open?: boolean;
    copied?: boolean;
    saving?: boolean;
    svgNode?: SVGSVGElement | null;
    existingTimer?: ReturnType<typeof setTimeout> | null;
  } = {}
) {
  mocks.buttons = [];
  mocks.dialogs = [];
  mocks.qrProps = [];
  stateMock.enabled = true;
  stateMock.callIndex = 0;
  stateMock.overrides = {
    0: options.open ?? false,
    1: options.copied ?? false,
    2: options.saving ?? false,
  };
  stateMock.setters = [];
  stateMock.refCallIndex = 0;
  stateMock.refValues = [
    { current: options.svgNode ?? null },
    { current: options.existingTimer ?? null },
  ];
  stateMock.cleanups = [];

  try {
    const html = renderToStaticMarkup(React.createElement(SubscriptionQrButton, props));
    return {
      html,
      setOpen: stateMock.setters[0],
      setCopied: stateMock.setters[1],
      setSaving: stateMock.setters[2],
      timerRef: stateMock.refValues[1],
      cleanups: [...stateMock.cleanups],
    };
  } finally {
    stateMock.enabled = false;
  }
}

describe("SubscriptionQrCode", () => {
  beforeEach(() => {
    mocks.qrProps = [];
  });

  it("renders the white rounded QR frame inside the bordered panel with optional name", () => {
    const svgRef = React.createRef<SVGSVGElement>();
    const withNameHtml = renderToStaticMarkup(
      React.createElement(SubscriptionQrCode, {
        url: "https://sub.example.com/u/token-1",
        name: "主节点订阅",
        svgRef,
      })
    );

    expect(withNameHtml).toContain("rounded-xl border border-ink/10 bg-ink/5 p-5");
    expect(withNameHtml).toContain("rounded-xl bg-white p-3.5 shadow-sm");
    expect(withNameHtml).toContain("主节点订阅");
    expect(mocks.qrProps[0]).toMatchObject({
      value: "https://sub.example.com/u/token-1",
      size: 220,
      marginSize: 2,
      level: "M",
      title: "订阅链接二维码",
      ref: svgRef,
    });

    const withoutNameHtml = renderToStaticMarkup(
      React.createElement(SubscriptionQrCode, {
        url: "https://sub.example.com/u/token-1",
        name: "   ",
      })
    );
    expect(withoutNameHtml).not.toContain("<p");
  });
});

describe("SubscriptionQrButton", () => {
  const sampleUrl = "https://sub.example.com/s/secret-token-123";

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.copyTextToClipboard.mockResolvedValue(true);
    mocks.downloadQrSvgAsPng.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders trigger button variants, disables when url is empty, and opens the dialog", () => {
    const defaultRender = renderQrButton({ url: sampleUrl });
    expect(defaultRender.html).toContain(">二维码<");
    expect(mocks.buttons[0]).toMatchObject({
      disabled: false,
      title: "显示订阅二维码",
      "aria-label": "显示订阅二维码",
      className: "gap-0 sm:gap-2",
    });

    mocks.buttons[0].onClick();
    expect(defaultRender.setOpen).toHaveBeenCalledWith(true);

    const iconOnlyRender = renderQrButton({ url: "", iconOnly: true });
    expect(iconOnlyRender.html).not.toContain(">二维码<");
    expect(mocks.buttons[0]).toMatchObject({
      disabled: true,
      className: "px-2",
    });
  });

  it("renders the full share dialog layout with name, link preview, warning banner, and actions", () => {
    const { html } = renderQrButton(
      { url: sampleUrl, name: "香港主力" },
      { open: true }
    );

    expect(html).toContain("分享订阅");
    expect(html).toContain("香港主力");
    expect(html).toContain("用手机客户端扫描二维码，或复制链接手动导入。");
    expect(html).toContain("订阅链接");
    expect(html).toContain(sampleUrl);
    expect(html).toContain("border-warning-note-border bg-warning-note-bg");
    expect(html).toContain("text-warning-note-fg");
    expect(html).toContain("链接等同于访问凭据，拿到即可拉取订阅，请只分享给本人设备。");
    expect(html).toContain("保存二维码");
    expect(html).toContain("打开链接");
    expect(html).toContain("复制链接");
    expect(html).toContain(`href="${sampleUrl}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');

    const unnamed = renderQrButton({ url: sampleUrl }, { open: true });
    expect(unnamed.html).toContain("分享订阅");
    expect(unnamed.html).not.toContain("香港主力");
  });

  it("exports the QR PNG with a safe filename and reports success or failure via toast", async () => {
    const fakeSvg = { tagName: "svg" } as unknown as SVGSVGElement;
    const okRender = renderQrButton(
      { url: sampleUrl, name: "香港 / 主力" },
      { open: true, svgNode: fakeSvg }
    );

    const saveButton = mocks.buttons[1];
    await saveButton.onClick();

    expect(okRender.setSaving).toHaveBeenNthCalledWith(1, true);
    expect(mocks.downloadQrSvgAsPng).toHaveBeenCalledWith(fakeSvg, "香港-主力-qr.png");
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "二维码已保存",
      description: "已下载 香港-主力-qr.png",
      variant: "success",
    });
    expect(okRender.setSaving).toHaveBeenLastCalledWith(false);

    mocks.toast.mockClear();
    mocks.downloadQrSvgAsPng.mockResolvedValueOnce(false);
    const failRender = renderQrButton({ url: sampleUrl }, { open: true, svgNode: fakeSvg });
    await mocks.buttons[1].onClick();

    expect(mocks.downloadQrSvgAsPng).toHaveBeenCalledWith(fakeSvg, "subscription-qr.png");
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "保存失败",
      description: "无法导出二维码图片，请稍后重试",
      variant: "destructive",
    });
    expect(failRender.setSaving).toHaveBeenLastCalledWith(false);

    mocks.downloadQrSvgAsPng.mockClear();
    const busyRender = renderQrButton({ url: sampleUrl }, { open: true, saving: true });
    expect(busyRender.html).toContain("保存中...");
    expect(mocks.buttons[1].disabled).toBe(true);
    await mocks.buttons[1].onClick();
    expect(mocks.downloadQrSvgAsPng).not.toHaveBeenCalled();
  });

  it("copies the link, toggles copied feedback with timer reset, and handles copy failures", async () => {
    vi.useFakeTimers();
    const previousTimer = setTimeout(() => undefined, 5000);
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

    const okRender = renderQrButton(
      { url: sampleUrl },
      { open: true, existingTimer: previousTimer }
    );
    const copyButton = mocks.buttons[3];
    await copyButton.onClick();

    expect(mocks.copyTextToClipboard).toHaveBeenCalledWith(sampleUrl);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(previousTimer);
    expect(okRender.setCopied).toHaveBeenCalledWith(true);
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "订阅链接已复制",
      variant: "success",
    });

    vi.advanceTimersByTime(2000);
    expect(okRender.setCopied).toHaveBeenLastCalledWith(false);
    expect(okRender.timerRef.current).toBeNull();

    const copiedView = renderQrButton({ url: sampleUrl }, { open: true, copied: true });
    expect(copiedView.html).toContain("已复制");
    expect(copiedView.html).toContain('data-icon="check"');

    mocks.toast.mockClear();
    mocks.copyTextToClipboard.mockResolvedValueOnce(false);
    const failRender = renderQrButton({ url: sampleUrl }, { open: true });
    await mocks.buttons[3].onClick();

    expect(failRender.setCopied).not.toHaveBeenCalled();
    expect(mocks.toast).toHaveBeenCalledWith({
      title: "复制失败",
      description: "请手动选中上方链接进行复制",
      variant: "destructive",
    });
  });

  it("resets copied state and clears pending timers on dialog close and unmount", () => {
    vi.useFakeTimers();
    const pendingTimer = setTimeout(() => undefined, 5000);
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

    const closeRender = renderQrButton(
      { url: sampleUrl },
      { open: true, copied: true, existingTimer: pendingTimer }
    );

    mocks.dialogs[0].onOpenChange(true);
    expect(closeRender.setOpen).toHaveBeenCalledWith(true);
    expect(closeRender.setCopied).not.toHaveBeenCalled();

    mocks.dialogs[0].onOpenChange(false);
    expect(closeRender.setOpen).toHaveBeenCalledWith(false);
    expect(closeRender.setCopied).toHaveBeenCalledWith(false);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(pendingTimer);
    expect(closeRender.timerRef.current).toBeNull();

    const unmountTimer = setTimeout(() => undefined, 5000);
    const unmountRender = renderQrButton(
      { url: sampleUrl },
      { open: true, existingTimer: unmountTimer }
    );
    unmountRender.cleanups.forEach((cleanup) => cleanup());
    expect(clearTimeoutSpy).toHaveBeenCalledWith(unmountTimer);
    expect(unmountRender.timerRef.current).toBeNull();

    clearTimeoutSpy.mockClear();
    const idleUnmountRender = renderQrButton({ url: sampleUrl }, { open: true });
    idleUnmountRender.cleanups.forEach((cleanup) => cleanup());
    expect(clearTimeoutSpy).not.toHaveBeenCalled();
  });
});
