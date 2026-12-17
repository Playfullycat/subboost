import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  links: [] as any[],
  iconButtons: [] as any[],
  userMenuProps: [] as any[],
  motionSpanProps: [] as any[],
  reducedMotion: false as boolean | null,
  pathname: "/",
  userState: { user: null as null | { isAdmin?: boolean; isBanned?: boolean } },
  configState: { draft: "state" },
  captureAuthConfigHandoff: vi.fn(),
}));

const stateMock = vi.hoisted(() => ({
  enabled: false,
  mobileOpen: false,
  setter: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      if (!stateMock.enabled) return actual.useState(initial);
      stateMock.setter = vi.fn();
      return [stateMock.mobileOpen ?? initial, stateMock.setter];
    },
  };
});

vi.mock("next/link", async () => {
  const ReactModule = await import("react");
  return {
    default: (props: any) => {
      mocks.links.push(props);
      return ReactModule.createElement(
        "a",
        { href: props.href, className: props.className, "aria-current": props["aria-current"] },
        props.children
      );
    },
  };
});

vi.mock("motion/react", async () => {
  const ReactModule = await import("react");
  return {
    useReducedMotion: () => mocks.reducedMotion,
    motion: {
      span: ({ layoutId, transition, ...domProps }: any) => {
        mocks.motionSpanProps.push({ layoutId, transition, ...domProps });
        return ReactModule.createElement("span", { ...domProps, "data-layout-id": layoutId });
      },
    },
  };
});

vi.mock("next/image", async () => {
  const ReactModule = await import("react");
  return {
    default: (props: any) => ReactModule.createElement("img", { alt: props.alt, src: props.src }),
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
}));

vi.mock("lucide-react", () => ({
  Home: (props: any) => React.createElement("span", { className: props.className }, "home-icon"),
  LayoutDashboard: (props: any) => React.createElement("span", { className: props.className }, "dashboard-icon"),
  Library: (props: any) => React.createElement("span", { className: props.className }, "library-icon"),
  HelpCircle: (props: any) => React.createElement("span", { className: props.className }, "help-icon"),
  Menu: (props: any) => React.createElement("span", { className: props.className }, "menu-icon"),
  X: (props: any) => React.createElement("span", { className: props.className }, "x-icon"),
  LogIn: (props: any) => React.createElement("span", { className: props.className }, "login-icon"),
  Shield: (props: any) => React.createElement("span", { className: props.className }, "shield-icon"),
}));

vi.mock("@subboost/ui/components/ui/icon-button", async () => {
  const ReactModule = await import("react");
  return {
    IconButton: ({ label, children, ...props }: any) => {
      mocks.iconButtons.push({ label, ...props });
      return ReactModule.createElement(
        "button",
        {
          "aria-label": label,
          "aria-expanded": props["aria-expanded"],
          "aria-controls": props["aria-controls"],
          className: props.className,
        },
        children
      );
    },
  };
});

vi.mock("@subboost/ui/components/auth/user-menu", async () => {
  const ReactModule = await import("react");
  return {
    UserMenu: (props: any) => {
      mocks.userMenuProps.push(props);
      return ReactModule.createElement("div", null, "user-menu");
    },
  };
});

vi.mock("@subboost/ui/components/layout/theme-toggle", async () => {
  const ReactModule = await import("react");
  return {
    ThemeToggle: () => ReactModule.createElement("button", null, "theme-toggle"),
  };
});

vi.mock("@subboost/ui/components/layout/topology-toggle", async () => {
  const ReactModule = await import("react");
  return {
    TopologyToggle: () => ReactModule.createElement("button", null, "topology-toggle"),
  };
});

vi.mock("@subboost/ui/store/config-store/auth-handoff", () => ({
  captureAuthConfigHandoff: mocks.captureAuthConfigHandoff,
}));

vi.mock("@subboost/ui/store/config-store", () => ({
  useConfigStore: {
    getState: () => mocks.configState,
  },
}));

vi.mock("@subboost/ui/store/user-store", () => ({
  useUserStore: () => mocks.userState,
}));

import { PILL_TRANSITION } from "@subboost/ui/motion/tokens";
import { Header } from "./header";

const adminPath = "/" + "admin";
const adminSettingsPath = `${adminPath}/settings`;

function renderHeader(options: React.ComponentProps<typeof Header> = {}, mobileOpen = false) {
  mocks.links = [];
  mocks.iconButtons = [];
  mocks.userMenuProps = [];
  mocks.motionSpanProps = [];
  stateMock.enabled = true;
  stateMock.mobileOpen = mobileOpen;
  try {
    return renderToStaticMarkup(React.createElement(Header, options));
  } finally {
    stateMock.enabled = false;
  }
}

describe("Header", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = "/";
    mocks.reducedMotion = false;
    mocks.userState = { user: null };
    mocks.configState = { draft: "state" };
  });

  it("renders guest default navigation without authenticated links", () => {
    const html = renderHeader();

    expect(html).toContain("SubBoost");
    expect(html).toContain("online");
    expect(html).toContain("在线入口");
    expect(html).toContain("首页");
    expect(html).toContain("模板库");
    expect(html).toContain("FAQ");
    expect(html).not.toContain("我的订阅");
    expect(html).toContain("menu-icon");
    expect(mocks.userMenuProps[0]).toEqual({ privilegedMenuItem: undefined, compactAtTablet: true });

    mocks.iconButtons[0].onClick();
    expect(stateMock.setter).toHaveBeenCalledWith(true);
  });

  it("places the theme toggle before the user menu unless the shell hides it", () => {
    const html = renderHeader();
    expect(html.indexOf("theme-toggle")).toBeGreaterThan(-1);
    expect(html.indexOf("theme-toggle")).toBeLessThan(html.indexOf("user-menu"));
    expect(html).not.toContain("topology-toggle");
    expect(mocks.userMenuProps[0].compactAtTablet).toBe(true);

    expect(renderHeader({ themeToggle: false })).not.toContain("theme-toggle");
    expect(mocks.userMenuProps[0].compactAtTablet).toBe(false);
  });

  it("renders the topology toggle next to the theme toggle only when opted in", () => {
    const html = renderHeader({ topologyToggle: true });
    expect(html.indexOf("theme-toggle")).toBeGreaterThan(-1);
    expect(html.indexOf("topology-toggle")).toBeGreaterThan(html.indexOf("theme-toggle"));
    expect(html.indexOf("topology-toggle")).toBeLessThan(html.indexOf("user-menu"));
    expect(mocks.userMenuProps[0].compactAtTablet).toBe(true);

    const topologyOnlyHtml = renderHeader({ themeToggle: false, topologyToggle: true });
    expect(topologyOnlyHtml).not.toContain("theme-toggle");
    expect(topologyOnlyHtml).toContain("topology-toggle");
    expect(mocks.userMenuProps[0].compactAtTablet).toBe(true);
  });

  it("renders a shared sliding pill and high-contrast active styling on desktop nav", () => {
    mocks.pathname = "/templates";
    const html = renderHeader();

    expect(html).toContain('aria-label="主导航"');
    expect(html).toContain('aria-current="page"');
    expect(mocks.motionSpanProps).toHaveLength(1);
    expect(mocks.motionSpanProps[0]).toMatchObject({
      layoutId: "desktop-nav-pill",
      "aria-hidden": "true",
      transition: PILL_TRANSITION,
    });
    expect(mocks.motionSpanProps[0].className).toContain("border-seg-active-border");
    expect(mocks.motionSpanProps[0].className).toContain("bg-seg-active");
    expect(mocks.motionSpanProps[0].className).toContain("shadow-(--seg-active-shadow)");
    expect(html).toContain('class="h-3.5 w-3.5 text-seg-active-fg">library-icon');
    expect(html).toContain('class="h-3.5 w-3.5 text-fg-45">home-icon');

    mocks.reducedMotion = true;
    renderHeader();
    expect(mocks.motionSpanProps[0].transition).toEqual({ duration: 0 });
  });

  it("renders local navigation without default-only privileged links", () => {
    mocks.userState = { user: { isAdmin: true, isBanned: false } };
    mocks.pathname = "/dashboard";

    const html = renderHeader({ mode: "local", privilegedMenuItem: { href: adminPath, label: "管理" } as any }, true);

    expect(html).toContain("self-host");
    expect(html).toContain("自部署入口");
    expect(html).toContain("我的订阅");
    expect(html).not.toContain("FAQ");
    expect(html).not.toContain("管理");
    expect(mocks.links.some((link) => link.href === adminPath)).toBe(false);
  });

  it("renders a linked new release badge outside the home link", () => {
    const releaseUrl = "https://github.com/SubBoost/subboost/releases/tag/v9.8.7";
    const html = renderHeader({
      mode: "local",
      extraBrandBadge: {
        label: "new",
        href: releaseUrl,
        external: true,
        title: "SubBoost v9.8.7 已发布",
      },
    });

    expect(html).toContain("new");
    expect(html).toContain("self-host");
    expect(html).toContain(`href="${releaseUrl}"`);
    expect(html).toContain('target="_blank"');

    const releaseLinkIndex = html.indexOf(`href="${releaseUrl}"`);
    const homeLinkIndex = html.lastIndexOf('href="/"', releaseLinkIndex);
    const homeLinkCloseIndex = html.lastIndexOf("</a>", releaseLinkIndex);
    expect(homeLinkCloseIndex).toBeGreaterThan(homeLinkIndex);
  });

  it("renders internal brand badge links without external target attributes", () => {
    const html = renderHeader({
      extraBrandBadge: {
        label: "preview",
        href: "/preview",
      },
    });

    expect(html).toContain("preview");
    expect(html).toContain('href="/preview"');
    expect(html).not.toContain('target="_blank"');
  });

  it("renders and closes mobile privileged navigation for admins", () => {
    mocks.userState = { user: { isAdmin: true, isBanned: false } };
    mocks.pathname = adminSettingsPath;

    const html = renderHeader({ privilegedMenuItem: { href: adminPath, label: "管理" } as any }, true);

    expect(html).toContain("x-icon");
    expect(html).toContain("管理");
    const mobileDashboard = mocks.links.find((link) => link.href === "/dashboard" && typeof link.onClick === "function");
    const mobileAdmin = mocks.links.find((link) => link.href === adminPath && typeof link.onClick === "function");

    mobileDashboard.onClick();
    mobileAdmin.onClick();

    expect(stateMock.setter).toHaveBeenCalledWith(false);
  });

  it.each([
    { mode: "default", user: { isAdmin: true }, tabletMenu: true },
    { mode: "default", user: { isAdmin: false }, tabletMenu: false },
    { mode: "default", user: { isAdmin: true, isBanned: true }, tabletMenu: false },
    { mode: "local", user: { isAdmin: true }, tabletMenu: false },
    { mode: "default", user: null, tabletMenu: false },
  ] as const)("uses the tablet menu only for visible privileged navigation: $mode / $user", ({ mode, user, tabletMenu }) => {
    mocks.userState = { user };
    const html = renderHeader({ mode, privilegedMenuItem: { href: adminPath, label: "管理" } as any }, true);
    const desktop = html.match(/<nav[^>]*class="([^"]+)"/)?.[1];
    const mobile = html.match(/id="subboost-mobile-navigation" class="([^"]+)"/)?.[1];
    expect(desktop).toContain(tabletMenu ? "lg:flex" : "md:flex");
    expect(desktop).not.toContain(tabletMenu ? "md:flex" : "lg:flex");
    expect(mobile).toContain(tabletMenu ? "lg:hidden" : "md:hidden");
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="subboost-mobile-navigation"');
    if (tabletMenu) expect(mocks.links.some(link => link.href === adminPath && typeof link.onClick === "function")).toBe(true);
  });

  it("captures guest draft state before mobile login navigation", () => {
    const html = renderHeader({}, true);

    expect(html).toContain("登录");
    const loginLink = mocks.links.find((link) => link.href === "/login");
    loginLink.onClick();

    expect(mocks.captureAuthConfigHandoff).toHaveBeenCalledWith({ draft: "state" });
    expect(stateMock.setter).toHaveBeenCalledWith(false);
  });
});
