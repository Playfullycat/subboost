import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reducedMotion: false as boolean | null,
  refs: [] as Array<{ current: any }>,
  motionDivProps: [] as Array<Record<string, any>>,
  motionSpanProps: [] as Array<Record<string, any>>,
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useRef: <T,>(initialValue: T) => {
      const ref = { current: initialValue };
      mocks.refs.push(ref);
      return ref;
    },
  };
});

vi.mock("motion/react", async () => {
  const ReactModule = await import("react");
  const createMotionComponent = (
    tag: "div" | "span",
    captureKey: "motionDivProps" | "motionSpanProps"
  ) => {
    const Component = ReactModule.forwardRef<HTMLElement, Record<string, any>>(
      ({ children, initial, animate, transition, layoutId, ...domProps }, ref) => {
        mocks[captureKey].push({ initial, animate, transition, layoutId, ...domProps });
        return ReactModule.createElement(tag, { ...domProps, ref }, children);
      }
    );
    Component.displayName = `Motion(${tag})`;
    return Component;
  };
  return {
    useReducedMotion: () => mocks.reducedMotion,
    motion: {
      div: createMotionComponent("div", "motionDivProps"),
      span: createMotionComponent("span", "motionSpanProps"),
    },
  };
});

import { DisclosureChevron } from "./disclosure-chevron";
import { GrowBar, TONE_FILL_CLASSES } from "./grow-bar";
import { LoadingButton } from "./loading-button";
import { SegmentedControl, type SegmentedOption } from "./segmented-control";
import { SpotlightCard, type SpotlightCardProps } from "./spotlight-card";
import {
  CHEVRON_TRANSITION,
  EASE_IN,
  EASE_OUT,
  LIST_ITEM_EXIT_TRANSITION,
  LIST_ITEM_TRANSITION,
  PILL_TRANSITION,
} from "./tokens";

function renderSpotlightElement(props: SpotlightCardProps) {
  return (SpotlightCard as unknown as { render: (p: SpotlightCardProps, ref: null) => React.ReactElement<any> }).render(
    props,
    null
  );
}

function createSpotlight(
  props: Omit<SpotlightCardProps, "children">,
  children: React.ReactNode
) {
  return React.createElement(
    SpotlightCard as unknown as React.ComponentType<Omit<SpotlightCardProps, "children">>,
    props,
    children
  );
}

describe("motion tokens", () => {
  it("exports easing curves and tween transition presets", () => {
    expect(EASE_OUT).toEqual([0.22, 1, 0.36, 1]);
    expect(EASE_IN).toEqual([0.4, 0, 1, 1]);
    expect(PILL_TRANSITION).toEqual({ type: "tween", duration: 0.22, ease: EASE_OUT });
    expect(LIST_ITEM_TRANSITION).toEqual({ duration: 0.22, ease: EASE_OUT });
    expect(LIST_ITEM_EXIT_TRANSITION).toEqual({ duration: 0.14, ease: EASE_IN });
    expect(CHEVRON_TRANSITION).toEqual({ type: "tween", duration: 0.18, ease: EASE_OUT });
  });
});

describe("SpotlightCard", () => {
  beforeEach(() => {
    mocks.refs = [];
  });

  it("renders card surface, spotlight overlay, and children with default and custom glow config", () => {
    const defaultHtml = renderToStaticMarkup(createSpotlight({ className: "p-6" }, "Card body"));
    expect(defaultHtml).toContain("group/spotlight");
    expect(defaultHtml).toContain("border-card-border");
    expect(defaultHtml).toContain('data-testid="spotlight-layer"');
    expect(defaultHtml).toContain('aria-hidden="true"');
    expect(defaultHtml).toContain("radial-gradient(320px circle at var(--spotlight-x, 50%) var(--spotlight-y, 50%), var(--glow-primary), transparent 70%)");
    expect(defaultHtml).toContain("p-6");
    expect(defaultHtml).toContain("Card body");

    const customHtml = renderToStaticMarkup(
      createSpotlight({ glowColor: "var(--glow-warning)", radius: 240 }, "Warn body")
    );
    expect(customHtml).toContain("radial-gradient(240px circle at var(--spotlight-x, 50%) var(--spotlight-y, 50%), var(--glow-warning), transparent 70%)");
  });

  it("updates spotlight CSS variables on mouse move and leave and forwards callbacks", () => {
    const onMouseMove = vi.fn();
    const onMouseLeave = vi.fn();
    const element = renderSpotlightElement({
      children: "Interactive",
      onMouseMove,
      onMouseLeave,
    });
    const glowRef = mocks.refs.at(-1)!;
    const setProperty = vi.fn();
    glowRef.current = { style: { setProperty } };

    const moveEvent = {
      clientX: 150,
      clientY: 95,
      currentTarget: { getBoundingClientRect: () => ({ left: 50, top: 20 }) },
    } as unknown as React.MouseEvent<HTMLDivElement>;
    const leaveEvent = {} as React.MouseEvent<HTMLDivElement>;

    element.props.onMouseMove(moveEvent);
    expect(setProperty).toHaveBeenCalledWith("--spotlight-x", "100px");
    expect(setProperty).toHaveBeenCalledWith("--spotlight-y", "75px");
    expect(setProperty).toHaveBeenCalledWith("--spotlight-opacity", "1");
    expect(onMouseMove).toHaveBeenCalledWith(moveEvent);

    element.props.onMouseLeave(leaveEvent);
    expect(setProperty).toHaveBeenCalledWith("--spotlight-opacity", "0");
    expect(onMouseLeave).toHaveBeenCalledWith(leaveEvent);
  });

  it("handles mouse events safely when glow ref is detached and callbacks are omitted", () => {
    const element = renderSpotlightElement({ children: "Detached" });
    const moveEvent = {
      clientX: 10,
      clientY: 10,
      currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    } as unknown as React.MouseEvent<HTMLDivElement>;

    expect(() => element.props.onMouseMove(moveEvent)).not.toThrow();
    expect(() => element.props.onMouseLeave({} as React.MouseEvent<HTMLDivElement>)).not.toThrow();
  });
});

describe("GrowBar", () => {
  beforeEach(() => {
    mocks.reducedMotion = false;
    mocks.motionDivProps = [];
  });

  it("renders accessible progressbar semantics, tone classes, and animated scaleX", () => {
    const html = renderToStaticMarkup(
      React.createElement(GrowBar, {
        percent: 65,
        ariaLabel: "Quota usage",
        className: "h-2",
        barClassName: "bar-extra",
      })
    );

    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="65"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-label="Quota usage"');
    expect(html).toContain("h-2");
    expect(html).toContain("bar-extra");
    expect(html).toContain("from-bar-ok");
    expect(mocks.motionDivProps[0].style).toEqual({ transformOrigin: "left center" });
    expect(mocks.motionDivProps[0].initial).toEqual({ scaleX: 0 });
    expect(mocks.motionDivProps[0].animate).toEqual({ scaleX: 0.65 });
    expect(mocks.motionDivProps[0].transition).toEqual({ duration: 0.45, ease: EASE_OUT });
  });

  it("clamps out-of-range and non-finite percentages and supports all tones", () => {
    const warnHtml = renderToStaticMarkup(
      React.createElement(GrowBar, { percent: 180, tone: "warn", "aria-label": "Over" })
    );
    const errorHtml = renderToStaticMarkup(
      React.createElement(GrowBar, { percent: -15, tone: "error" })
    );
    const nanHtml = renderToStaticMarkup(
      React.createElement(GrowBar, { percent: Number.NaN })
    );
    const infHtml = renderToStaticMarkup(
      React.createElement(GrowBar, { percent: Number.POSITIVE_INFINITY })
    );

    expect(warnHtml).toContain('aria-valuenow="100"');
    expect(warnHtml).toContain('aria-label="Over"');
    expect(warnHtml).toContain(TONE_FILL_CLASSES.warn);
    expect(errorHtml).toContain('aria-valuenow="0"');
    expect(errorHtml).toContain(TONE_FILL_CLASSES.error);
    expect(nanHtml).toContain('aria-valuenow="0"');
    expect(infHtml).toContain('aria-valuenow="0"');
  });

  it("skips initial animation when reduced motion is enabled", () => {
    mocks.reducedMotion = true;
    renderToStaticMarkup(React.createElement(GrowBar, { percent: 40 }));

    expect(mocks.motionDivProps[0].initial).toEqual({ scaleX: 0.4 });
    expect(mocks.motionDivProps[0].animate).toEqual({ scaleX: 0.4 });
    expect(mocks.motionDivProps[0].transition).toEqual({ duration: 0 });
  });
});

describe("SegmentedControl", () => {
  const options: SegmentedOption<"a" | "b" | "c" | "d">[] = [
    { id: "a", label: "Alpha", icon: React.createElement("i", null, "A") },
    { id: "b", label: "Beta", disabled: true },
    { id: "c", label: "Gamma", badge: React.createElement("span", null, "3") },
    { id: "d", label: "Delta" },
  ];

  beforeEach(() => {
    mocks.reducedMotion = false;
    mocks.refs = [];
    mocks.motionSpanProps = [];
  });

  it("renders tablist, selected tab pill, roving tabIndex, icons, badges, and sizes", () => {
    const html = renderToStaticMarkup(
      React.createElement(SegmentedControl, {
        options,
        activeId: "c",
        onChange: vi.fn(),
        layoutId: "mode-pill",
        ariaLabel: "Mode switcher",
        size: "sm",
        className: "seg-extra",
      })
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Mode switcher"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("seg-extra");
    expect(html).toContain("text-xs");
    expect(html).toContain("Alpha");
    expect(html).toContain("3");
    expect(mocks.motionSpanProps).toHaveLength(1);
    expect(mocks.motionSpanProps[0].layoutId).toBe("mode-pill");
    expect(mocks.motionSpanProps[0].transition).toEqual(PILL_TRANSITION);
    expect(mocks.motionSpanProps[0].className).toContain("border-seg-active-border");
    expect(mocks.motionSpanProps[0].className).toContain("bg-seg-active");
    expect(mocks.motionSpanProps[0].className).toContain("shadow-(--seg-active-shadow)");
  });

  it("uses zero-duration pill transition under reduced motion and falls back roving tabIndex", () => {
    mocks.reducedMotion = true;
    const html = renderToStaticMarkup(
      React.createElement(SegmentedControl, {
        options,
        activeId: "b",
        onChange: vi.fn(),
        layoutId: "reduced-pill",
        ariaLabel: "Reduced switcher",
      })
    );

    expect(mocks.motionSpanProps[0].transition).toEqual({ duration: 0 });
    expect(html).toContain("text-sm");
    const tabMatches = [...html.matchAll(/<button[^>]*>/g)].map((match) => match[0]);
    expect(tabMatches[0]).toContain('tabindex="0"');
    expect(tabMatches[1]).toContain('tabindex="-1"');
  });

  it("handles click selection and keyboard navigation skipping disabled options", () => {
    const onChange = vi.fn();
    const tree = SegmentedControl({
      options,
      activeId: "a",
      onChange,
      layoutId: "nav-pill",
      ariaLabel: "Keyboard switcher",
    }) as React.ReactElement<any>;
    const buttons = React.Children.toArray(tree.props.children) as React.ReactElement<any>[];
    const focusSpies = buttons.map(() => vi.fn());
    buttons.forEach((button, index) => {
      button.props.ref({ focus: focusSpies[index] });
    });

    buttons[0].props.onClick();
    buttons[1].props.onClick();
    expect(onChange).not.toHaveBeenCalled();

    buttons[2].props.onClick();
    expect(onChange).toHaveBeenCalledWith("c");
    onChange.mockClear();

    const makeKeyEvent = (key: string) =>
      ({ key, preventDefault: vi.fn() }) as unknown as React.KeyboardEvent<HTMLButtonElement>;

    const rightEvent = makeKeyEvent("ArrowRight");
    buttons[0].props.onKeyDown(rightEvent);
    expect(rightEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(focusSpies[2]).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("c");

    const leftWrapEvent = makeKeyEvent("ArrowLeft");
    buttons[0].props.onKeyDown(leftWrapEvent);
    expect(leftWrapEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(focusSpies[3]).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith("d");

    const leftFromEndEvent = makeKeyEvent("ArrowLeft");
    buttons[3].props.onKeyDown(leftFromEndEvent);
    expect(focusSpies[2]).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith("c");

    const rightWrapEvent = makeKeyEvent("ArrowRight");
    buttons[3].props.onKeyDown(rightWrapEvent);
    expect(focusSpies[0]).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledTimes(3);

    const endEvent = makeKeyEvent("End");
    buttons[0].props.onKeyDown(endEvent);
    expect(focusSpies[3]).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith("d");

    onChange.mockClear();
    const homeEvent = makeKeyEvent("Home");
    buttons[2].props.onKeyDown(homeEvent);
    expect(homeEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(focusSpies[0]).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();

    const ignoredEvent = makeKeyEvent("Enter");
    buttons[0].props.onKeyDown(ignoredEvent);
    expect(ignoredEvent.preventDefault).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("handles all-disabled options without focusable tabs or keyboard errors", () => {
    const onChange = vi.fn();
    const allDisabled: SegmentedOption<"x" | "y">[] = [
      { id: "x", label: "X", disabled: true },
      { id: "y", label: "Y", disabled: true },
    ];
    const tree = SegmentedControl({
      options: allDisabled,
      activeId: "x",
      onChange,
      layoutId: "disabled-pill",
      ariaLabel: "Disabled switcher",
    }) as React.ReactElement<any>;
    const buttons = React.Children.toArray(tree.props.children) as React.ReactElement<any>[];

    expect(buttons[0].props.tabIndex).toBe(-1);
    expect(buttons[1].props.tabIndex).toBe(-1);

    const event = { key: "ArrowRight", preventDefault: vi.fn() } as unknown as React.KeyboardEvent<HTMLButtonElement>;
    buttons[0].props.onKeyDown(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("LoadingButton", () => {
  it("renders normal, disabled, and loading states with optional loadingLabel", () => {
    const idleHtml = renderToStaticMarkup(
      React.createElement(LoadingButton, { variant: "outline", size: "sm" }, "Save")
    );
    expect(idleHtml).toContain("Save");
    expect(idleHtml).not.toContain("animate-spin");
    expect(idleHtml).not.toContain('disabled=""');
    expect(idleHtml).not.toContain("aria-busy");

    const disabledHtml = renderToStaticMarkup(
      React.createElement(LoadingButton, { disabled: true }, "Disabled")
    );
    expect(disabledHtml).toContain('disabled=""');
    expect(disabledHtml).not.toContain("animate-spin");

    const loadingHtml = renderToStaticMarkup(
      React.createElement(LoadingButton, { loading: true }, "Save")
    );
    expect(loadingHtml).toContain('disabled=""');
    expect(loadingHtml).toContain('aria-busy="true"');
    expect(loadingHtml).toContain("animate-spin");
    expect(loadingHtml).toContain("Save");

    const loadingLabelHtml = renderToStaticMarkup(
      React.createElement(
        LoadingButton,
        { loading: true, loadingLabel: "Saving..." },
        "Save"
      )
    );
    expect(loadingLabelHtml).toContain('disabled=""');
    expect(loadingLabelHtml).toContain("animate-spin");
    expect(loadingLabelHtml).toContain("Saving...");
    expect(loadingLabelHtml).not.toContain(">Save<");
  });
});

describe("DisclosureChevron", () => {
  beforeEach(() => {
    mocks.reducedMotion = false;
    mocks.motionSpanProps = [];
  });

  it("rotates between closed and open angles and respects reduced motion", () => {
    const closedHtml = renderToStaticMarkup(
      React.createElement(DisclosureChevron, { open: false, className: "chevron-extra" })
    );
    expect(closedHtml).toContain('aria-hidden="true"');
    expect(closedHtml).toContain("chevron-extra");
    expect(closedHtml).toContain("<svg");
    expect(mocks.motionSpanProps[0].animate).toEqual({ rotate: 0 });
    expect(mocks.motionSpanProps[0].transition).toEqual(CHEVRON_TRANSITION);

    renderToStaticMarkup(React.createElement(DisclosureChevron, { open: true }));
    expect(mocks.motionSpanProps[1].animate).toEqual({ rotate: 180 });
    expect(mocks.motionSpanProps[1].transition).toEqual(CHEVRON_TRANSITION);

    mocks.reducedMotion = true;
    renderToStaticMarkup(React.createElement(DisclosureChevron, { open: true }));
    expect(mocks.motionSpanProps[2].animate).toEqual({ rotate: 180 });
    expect(mocks.motionSpanProps[2].transition).toEqual({ duration: 0 });
  });
});
