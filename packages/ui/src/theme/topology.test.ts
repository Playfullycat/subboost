import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyTopology,
  DEFAULT_TOPOLOGY,
  getCurrentTopology,
  parseTopology,
  persistTopology,
  readStoredTopology,
  TOPOLOGY_ATTRIBUTE,
  TOPOLOGY_INIT_SCRIPT,
  TOPOLOGY_STORAGE_KEY,
} from "./topology";

type FakeElement = {
  attributes: Map<string, string>;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
};

function fakeElement(): FakeElement {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name, value) => void attributes.set(name, value),
    getAttribute: (name) => attributes.get(name) ?? null,
  };
}

function installDom() {
  const root = fakeElement();
  vi.stubGlobal("document", { documentElement: root });
  return { root };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void values.set(key, value)),
  };
}

function installStorage(storage: Partial<Storage> | "throws" | "blocked-getter") {
  if (storage === "blocked-getter") {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked getter");
      },
    });
    return;
  }
  const localStorage =
    storage === "throws"
      ? {
          getItem: () => {
            throw new Error("blocked read");
          },
          setItem: () => {
            throw new Error("blocked write");
          },
        }
      : storage;
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("window", { localStorage });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("topology helpers", () => {
  it("accepts only on and off", () => {
    expect(parseTopology("on")).toBe("on");
    expect(parseTopology("off")).toBe("off");
    for (const value of ["", "ON", "Off", "true", "false", null, undefined, 1, {}]) {
      expect(parseTopology(value)).toBeNull();
    }
  });

  it("reads and persists the stored preference", () => {
    const storage = memoryStorage({ [TOPOLOGY_STORAGE_KEY]: "off" });
    installStorage(storage);
    expect(readStoredTopology()).toBe("off");

    persistTopology("on");
    expect(storage.setItem).toHaveBeenCalledWith(TOPOLOGY_STORAGE_KEY, "on");
    expect(readStoredTopology()).toBe("on");
  });

  it("treats invalid or unavailable storage as null without throwing", () => {
    installStorage(memoryStorage({ [TOPOLOGY_STORAGE_KEY]: "auto" }));
    expect(readStoredTopology()).toBeNull();

    installStorage("throws");
    expect(readStoredTopology()).toBeNull();
    expect(() => persistTopology("off")).not.toThrow();

    installStorage("blocked-getter");
    expect(readStoredTopology()).toBeNull();
    expect(() => persistTopology("on")).not.toThrow();
  });

  it("applies and reads back the root topology attribute with default fallback", () => {
    const { root } = installDom();
    expect(getCurrentTopology()).toBe(DEFAULT_TOPOLOGY);

    applyTopology("off");
    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe("off");
    expect(getCurrentTopology()).toBe("off");

    applyTopology("on");
    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe("on");
    expect(getCurrentTopology()).toBe("on");

    root.setAttribute(TOPOLOGY_ATTRIBUTE, "invalid");
    expect(getCurrentTopology()).toBe(DEFAULT_TOPOLOGY);
  });
});

describe("TOPOLOGY_INIT_SCRIPT", () => {
  const run = () => new Function(TOPOLOGY_INIT_SCRIPT)();

  it.each([
    ["on", "on"],
    ["off", "off"],
    ["invalid", DEFAULT_TOPOLOGY],
    ["", DEFAULT_TOPOLOGY],
  ] as const)("resolves stored %j to %s without writing back", (stored, expected) => {
    const { root } = installDom();
    const storage = memoryStorage({ [TOPOLOGY_STORAGE_KEY]: stored });
    installStorage(storage);

    run();

    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe(expected);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it("defaults to on when nothing is stored or storage fails", () => {
    const { root } = installDom();
    installStorage(memoryStorage());
    run();
    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe(DEFAULT_TOPOLOGY);

    root.setAttribute(TOPOLOGY_ATTRIBUTE, "off");
    installStorage("throws");
    expect(run).not.toThrow();
    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe(DEFAULT_TOPOLOGY);

    root.setAttribute(TOPOLOGY_ATTRIBUTE, "off");
    installStorage("blocked-getter");
    expect(run).not.toThrow();
    expect(root.getAttribute(TOPOLOGY_ATTRIBUTE)).toBe(DEFAULT_TOPOLOGY);
  });

  it("fails silently if documentElement is unavailable", () => {
    installStorage(memoryStorage({ [TOPOLOGY_STORAGE_KEY]: "off" }));
    vi.stubGlobal("document", {});
    expect(run).not.toThrow();
  });
});
