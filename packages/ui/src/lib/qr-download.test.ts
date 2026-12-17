import { afterEach, describe, expect, it, vi } from "vitest";
import { buildQrFileName, downloadQrSvgAsPng, toSafeFileSlug } from "./qr-download";

type StubEnvOptions = {
  imageOutcome?: "load" | "error";
  contextAvailable?: boolean;
  withObjectUrl?: boolean;
  throwOnSerialize?: boolean;
  throwOnClick?: boolean;
};

function stubBrowserExportEnv(options: StubEnvOptions = {}) {
  const {
    imageOutcome = "load",
    contextAvailable = true,
    withObjectUrl = true,
    throwOnSerialize = false,
    throwOnClick = false,
  } = options;

  const ctx = {
    fillStyle: "",
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  };

  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => (contextAvailable ? ctx : null)),
    toDataURL: vi.fn(() => "data:image/png;base64,QUJD"),
  };

  const anchor = {
    href: "",
    download: "",
    rel: "",
    click: vi.fn(() => {
      if (throwOnClick) throw new Error("click blocked");
    }),
    remove: vi.fn(),
  };

  const appendChild = vi.fn();
  const createElement = vi.fn((tagName: string) => {
    if (tagName === "canvas") return canvas;
    if (tagName === "a") return anchor;
    throw new Error(`Unexpected tag: ${tagName}`);
  });

  const serializeToString = vi.fn(() => {
    if (throwOnSerialize) throw new Error("serialize failed");
    return '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>';
  });

  class FakeXMLSerializer {
    serializeToString = serializeToString;
  }

  const loadedSrcs: string[] = [];
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = "";

    get src() {
      return this._src;
    }

    set src(value: string) {
      this._src = value;
      loadedSrcs.push(value);
      queueMicrotask(() => {
        if (imageOutcome === "load") {
          this.onload?.();
        } else {
          this.onerror?.();
        }
      });
    }
  }

  const createObjectURL = vi.fn(() => "blob:https://subboost.test/qr-1");
  const revokeObjectURL = vi.fn();

  vi.stubGlobal("document", {
    createElement,
    body: { appendChild },
  });
  vi.stubGlobal("XMLSerializer", FakeXMLSerializer);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal(
    "URL",
    withObjectUrl ? { createObjectURL, revokeObjectURL } : {}
  );

  return {
    ctx,
    canvas,
    anchor,
    appendChild,
    createElement,
    serializeToString,
    loadedSrcs,
    createObjectURL,
    revokeObjectURL,
  };
}

describe("toSafeFileSlug", () => {
  it("strips unsafe characters and control bytes while collapsing whitespace", () => {
    expect(toSafeFileSlug('  My <Sub>: "Main"/\\|?*\u0000\u001f  Node  ')).toBe("My-Sub-Main-Node");
    expect(toSafeFileSlug("主订阅   家宽   节点")).toBe("主订阅-家宽-节点");
  });

  it("trims outer dots, hyphens, and spaces while keeping inner dots", () => {
    expect(toSafeFileSlug("...-- sub.v2 --...")).toBe("sub.v2");
  });

  it("caps slug length at 64 characters without trailing dots or hyphens", () => {
    const boundary = `${"a".repeat(63)}.extra`;
    expect(toSafeFileSlug(boundary)).toBe("a".repeat(63));

    const longName = "x".repeat(80);
    expect(toSafeFileSlug(longName)).toHaveLength(64);
  });

  it("returns the fallback when the sanitized result is empty", () => {
    expect(toSafeFileSlug("")).toBe("subscription");
    expect(toSafeFileSlug("   ...---   ")).toBe("subscription");
    expect(toSafeFileSlug('<>:"/\\|?*\u0007', "custom-fallback")).toBe("custom-fallback");
  });
});

describe("buildQrFileName", () => {
  it("builds a PNG file name from the sanitized subscription name", () => {
    expect(buildQrFileName("主订阅 / Clash")).toBe("主订阅-Clash-qr.png");
    expect(buildQrFileName(undefined)).toBe("subscription-qr.png");
    expect(buildQrFileName("   ")).toBe("subscription-qr.png");
  });
});

describe("downloadQrSvgAsPng", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns false when svg is null or browser APIs are unavailable", async () => {
    const fakeSvg = {} as SVGSVGElement;

    await expect(downloadQrSvgAsPng(null, "sub-qr.png")).resolves.toBe(false);

    vi.stubGlobal("document", undefined);
    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);

    vi.stubGlobal("document", { createElement: vi.fn(), body: null });
    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);

    vi.stubGlobal("document", { createElement: vi.fn(), body: { appendChild: vi.fn() } });
    vi.stubGlobal("XMLSerializer", undefined);
    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);
  });

  it("renders the serialized SVG onto a padded canvas and triggers a PNG download", async () => {
    const env = stubBrowserExportEnv();
    const fakeSvg = {} as SVGSVGElement;

    await expect(downloadQrSvgAsPng(fakeSvg, "primary-qr.png")).resolves.toBe(true);

    expect(env.serializeToString).toHaveBeenCalledWith(fakeSvg);
    expect(env.createObjectURL).toHaveBeenCalledTimes(1);
    expect(env.loadedSrcs).toEqual(["blob:https://subboost.test/qr-1"]);
    expect(env.canvas.width).toBe(528);
    expect(env.canvas.height).toBe(528);
    expect(env.ctx.fillStyle).toBe("#ffffff");
    expect(env.ctx.fillRect).toHaveBeenCalledWith(0, 0, 528, 528);
    expect(env.ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 24, 24, 480, 480);
    expect(env.canvas.toDataURL).toHaveBeenCalledWith("image/png");
    expect(env.anchor.href).toBe("data:image/png;base64,QUJD");
    expect(env.anchor.download).toBe("primary-qr.png");
    expect(env.anchor.rel).toBe("noopener");
    expect(env.appendChild).toHaveBeenCalledWith(env.anchor);
    expect(env.anchor.click).toHaveBeenCalledTimes(1);
    expect(env.anchor.remove).toHaveBeenCalledTimes(1);
    expect(env.revokeObjectURL).toHaveBeenCalledWith("blob:https://subboost.test/qr-1");
  });

  it("applies custom size, padding, and background options", async () => {
    const env = stubBrowserExportEnv();
    const fakeSvg = {} as SVGSVGElement;

    await expect(
      downloadQrSvgAsPng(fakeSvg, "custom-qr.png", {
        size: 300,
        padding: 10,
        background: "#f8fafc",
      })
    ).resolves.toBe(true);

    expect(env.canvas.width).toBe(320);
    expect(env.canvas.height).toBe(320);
    expect(env.ctx.fillStyle).toBe("#f8fafc");
    expect(env.ctx.fillRect).toHaveBeenCalledWith(0, 0, 320, 320);
    expect(env.ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 10, 10, 300, 300);
  });

  it("falls back to an SVG data URL when URL.createObjectURL is unavailable", async () => {
    const env = stubBrowserExportEnv({ withObjectUrl: false });
    const fakeSvg = {} as SVGSVGElement;

    await expect(downloadQrSvgAsPng(fakeSvg, "fallback-qr.png")).resolves.toBe(true);

    expect(env.loadedSrcs[0]).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(env.anchor.click).toHaveBeenCalledTimes(1);
    expect(env.revokeObjectURL).not.toHaveBeenCalled();
  });

  it("returns false and revokes the object URL when 2D canvas context is unavailable", async () => {
    const env = stubBrowserExportEnv({ contextAvailable: false });
    const fakeSvg = {} as SVGSVGElement;

    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);

    expect(env.anchor.click).not.toHaveBeenCalled();
    expect(env.revokeObjectURL).toHaveBeenCalledWith("blob:https://subboost.test/qr-1");
  });

  it("returns false and revokes the object URL when image loading fails", async () => {
    const env = stubBrowserExportEnv({ imageOutcome: "error" });
    const fakeSvg = {} as SVGSVGElement;

    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);

    expect(env.canvas.toDataURL).not.toHaveBeenCalled();
    expect(env.revokeObjectURL).toHaveBeenCalledWith("blob:https://subboost.test/qr-1");
  });

  it("returns false without throwing when serialization or click fails", async () => {
    const fakeSvg = {} as SVGSVGElement;

    const serializeEnv = stubBrowserExportEnv({ throwOnSerialize: true });
    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);
    expect(serializeEnv.revokeObjectURL).not.toHaveBeenCalled();

    const clickEnv = stubBrowserExportEnv({ throwOnClick: true });
    await expect(downloadQrSvgAsPng(fakeSvg, "sub-qr.png")).resolves.toBe(false);
    expect(clickEnv.anchor.remove).toHaveBeenCalledTimes(1);
    expect(clickEnv.revokeObjectURL).toHaveBeenCalledWith("blob:https://subboost.test/qr-1");
  });
});
