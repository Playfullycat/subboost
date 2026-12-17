import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  buttonProps: null as any,
  preference: "on" as "on" | "off",
  setPreference: vi.fn(),
  effects: [] as Array<() => void | (() => void)>,
  applyTopology: vi.fn(),
  persistTopology: vi.fn(),
  currentTopology: "on" as "on" | "off",
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: () => [mocks.preference, mocks.setPreference],
    useEffect: (effect: () => void | (() => void)) => {
      mocks.effects.push(effect);
    },
  };
});

vi.mock("lucide-react", async () => {
  const ReactModule = await import("react");
  return {
    Waves: (props: any) =>
      ReactModule.createElement("svg", {
        className: props.className,
        "aria-hidden": props["aria-hidden"],
        "data-icon": "waves",
      }),
  };
});

vi.mock("@subboost/ui/components/ui/icon-button", async () => {
  const ReactModule = await import("react");
  return {
    IconButton: ({ label, title, children, ...props }: any) => {
      mocks.buttonProps = { label, title, ...props };
      return ReactModule.createElement(
        "button",
        {
          "aria-label": label,
          title,
          "aria-pressed": props["aria-pressed"],
          className: props.className,
        },
        children
      );
    },
  };
});

vi.mock("@subboost/ui/theme/topology", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@subboost/ui/theme/topology")>();
  return {
    ...actual,
    applyTopology: mocks.applyTopology,
    persistTopology: mocks.persistTopology.mockImplementation(actual.persistTopology),
    getCurrentTopology: () => mocks.currentTopology,
  };
});

import { TopologyBackground } from "./topology-background";
import { TopologyToggle } from "./topology-toggle";

function renderToggle(preference: "on" | "off") {
  mocks.preference = preference;
  mocks.effects = [];
  return renderToStaticMarkup(React.createElement(TopologyToggle));
}

function installBrowser({
  stored,
  storageFailure,
}: {
  stored?: string;
  storageFailure?: "getter" | "read" | "write";
} = {}) {
  const values = new Map(stored !== undefined ? [["subboost-topology", stored]] : []);
  const localStorage = {
    getItem: vi.fn((key: string) => {
      if (storageFailure === "read") throw new Error("blocked read");
      return values.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string) => {
      if (storageFailure === "write") throw new Error("blocked write");
      values.set(key, value);
    }),
  };
  const storageListeners = new Map<string, (event: any) => void>();
  const browser = {
    get localStorage() {
      if (storageFailure === "getter") throw new Error("blocked getter");
      return localStorage;
    },
    addEventListener: vi.fn((name: string, listener: (event: any) => void) => storageListeners.set(name, listener)),
    removeEventListener: vi.fn((name: string) => storageListeners.delete(name)),
  };
  vi.stubGlobal("window", browser);
  return {
    browser,
    localStorage,
    storageListeners,
    storageEvent: (event: any) => storageListeners.get("storage")!(event),
  };
}

function mountToggle() {
  renderToggle("on");
  return mocks.effects[0]() as () => void;
}

describe("TopologyBackground", () => {
  it("renders decorative dark and light SVG layers and merges custom className", () => {
    const html = renderToStaticMarkup(React.createElement(TopologyBackground, { className: "custom-layer" }));

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('data-testid="topology-background"');
    expect(html).toContain("topology-background custom-layer");
    expect(html).toContain('src="/topology-dark.svg"');
    expect(html).toContain('src="/topology-light.svg"');
    expect(html).toContain("topology-background__image theme-when-dark");
    expect(html).toContain("topology-background__image theme-when-light");
    expect(html).toContain('alt=""');
    expect(html).toContain('draggable="false"');
  });
});

describe("TopologyToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentTopology = "on";
    mocks.applyTopology.mockImplementation((pref) => {
      mocks.currentTopology = pref;
    });
    installBrowser();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders active label, pressed state, primary highlight, and waves icon when enabled", () => {
    const html = renderToggle("on");

    expect(html).toContain('aria-label="关闭拓扑背景"');
    expect(html).toContain('title="关闭拓扑背景"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("text-primary-400");
    expect(html).toContain('data-icon="waves"');
    expect(mocks.buttonProps.variant).toBe("ghost");
  });

  it("renders inactive label, unpressed state, and muted icon color when disabled", () => {
    const html = renderToggle("off");

    expect(html).toContain('aria-label="开启拓扑背景"');
    expect(html).toContain('title="开启拓扑背景"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("text-fg-60");
  });

  it("toggles between on and off, applying and persisting each choice", () => {
    renderToggle("on");
    mocks.buttonProps.onClick();
    expect(mocks.applyTopology).toHaveBeenCalledWith("off");
    expect(mocks.persistTopology).toHaveBeenCalledWith("off");
    expect(mocks.setPreference).toHaveBeenCalledWith("off");

    mocks.currentTopology = "off";
    mocks.buttonProps.onClick();
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("on");
    expect(mocks.persistTopology).toHaveBeenLastCalledWith("on");
    expect(mocks.setPreference).toHaveBeenLastCalledWith("on");
  });

  it("syncs stored preference on mount and defaults to on when empty or invalid", () => {
    installBrowser({ stored: "off" });
    const cleanup = mountToggle();
    expect(mocks.applyTopology).toHaveBeenCalledWith("off");
    expect(mocks.setPreference).toHaveBeenCalledWith("off");
    cleanup();

    installBrowser({ stored: "bogus" });
    mountToggle();
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("on");
    expect(mocks.setPreference).toHaveBeenLastCalledWith("on");
  });

  it.each(["getter", "read", "write"] as const)(
    "continues toggling in-page when storage %s fails",
    (storageFailure) => {
      installBrowser({ storageFailure });
      expect(mountToggle).not.toThrow();
      expect(mocks.currentTopology).toBe("on");
      expect(() => mocks.buttonProps.onClick()).not.toThrow();
      expect(mocks.currentTopology).toBe("off");
    }
  );

  it("syncs cross-tab storage changes, clears, and invalid values", () => {
    const browser = installBrowser();
    mountToggle();

    browser.storageEvent({ key: "subboost-topology", newValue: "off", storageArea: browser.localStorage });
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("off");
    expect(mocks.setPreference).toHaveBeenLastCalledWith("off");

    browser.storageEvent({ key: "subboost-topology", newValue: "on", storageArea: browser.localStorage });
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("on");

    browser.storageEvent({ key: "subboost-topology", newValue: "off" });
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("off");

    browser.storageEvent({ key: "subboost-topology", newValue: "invalid" });
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("on");

    browser.storageEvent({ key: "subboost-topology", newValue: "off" });
    browser.storageEvent({ key: null, newValue: null });
    expect(mocks.applyTopology).toHaveBeenLastCalledWith("on");
  });

  it("ignores unrelated keys, foreign storage areas, and storage getter failures on events", () => {
    const browser = installBrowser({ stored: "off" });
    mountToggle();
    mocks.applyTopology.mockClear();

    browser.storageEvent({ key: "subboost-theme", newValue: "on" });
    browser.storageEvent({ key: "subboost-topology", newValue: "on", storageArea: {} });
    expect(mocks.applyTopology).not.toHaveBeenCalled();

    const blocked = installBrowser({ storageFailure: "getter" });
    mountToggle();
    mocks.applyTopology.mockClear();
    blocked.storageEvent({ key: "subboost-topology", newValue: "off", storageArea: {} });
    expect(mocks.applyTopology).not.toHaveBeenCalled();
  });

  it("unregisters the storage listener on cleanup", () => {
    const browser = installBrowser();
    const cleanup = mountToggle();
    expect(browser.storageListeners.size).toBe(1);
    cleanup();
    expect(browser.browser.removeEventListener).toHaveBeenCalledWith("storage", expect.any(Function));
    expect(browser.storageListeners.size).toBe(0);
  });
});
