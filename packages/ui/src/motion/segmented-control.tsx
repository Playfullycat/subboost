"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@subboost/ui/lib/utils";
import { PILL_TRANSITION } from "./tokens";

export interface SegmentedOption<T extends string = string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  options: readonly SegmentedOption<T>[];
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  ariaLabel: string;
  size?: "sm" | "md";
  className?: string;
}

const SIZE_CLASSES: Record<"sm" | "md", string> = {
  sm: "px-2.5 py-1.5 text-xs",
  md: "px-3.5 py-2 text-sm",
};

function findNextEnabledIndex(
  enabledIndices: readonly number[],
  currentIndex: number,
  key: string
): number | null {
  if (enabledIndices.length === 0) return null;
  if (key === "Home") return enabledIndices[0];
  if (key === "End") return enabledIndices[enabledIndices.length - 1];

  const currentPos = enabledIndices.indexOf(currentIndex);
  if (key === "ArrowRight") {
    return enabledIndices[(currentPos + 1) % enabledIndices.length];
  }
  if (key === "ArrowLeft") {
    return enabledIndices[currentPos <= 0 ? enabledIndices.length - 1 : currentPos - 1];
  }
  return null;
}

export function SegmentedControl<T extends string = string>({
  options,
  activeId,
  onChange,
  layoutId,
  ariaLabel,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  const reduceMotion = Boolean(useReducedMotion());
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  const enabledIndices: number[] = [];
  let activeEnabledIndex = -1;
  options.forEach((option, index) => {
    if (!option.disabled) {
      enabledIndices.push(index);
      if (option.id === activeId) activeEnabledIndex = index;
    }
  });
  const focusableIndex = activeEnabledIndex >= 0 ? activeEnabledIndex : (enabledIndices[0] ?? -1);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    const nextIndex = findNextEnabledIndex(enabledIndices, currentIndex, event.key);
    if (nextIndex === null) return;

    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    const nextOption = options[nextIndex];
    if (nextOption && nextOption.id !== activeId) {
      onChange(nextOption.id);
    }
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-seg-track-border bg-seg-track p-1 shadow-(--seg-track-shadow) backdrop-blur-sm",
        className
      )}
    >
      {options.map((option, index) => {
        const isActive = option.id === activeId;
        return (
          <button
            key={option.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={index === focusableIndex ? 0 : -1}
            disabled={option.disabled}
            onClick={() => {
              if (!option.disabled && !isActive) {
                onChange(option.id);
              }
            }}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring disabled:pointer-events-none disabled:opacity-45",
              SIZE_CLASSES[size],
              isActive ? "text-seg-active-fg" : "text-fg-60 hover:text-fg"
            )}
          >
            {isActive ? (
              <motion.span
                layoutId={layoutId}
                aria-hidden="true"
                transition={reduceMotion ? { duration: 0 } : PILL_TRANSITION}
                className="pointer-events-none absolute inset-0 rounded-full border border-seg-active-border bg-seg-active shadow-(--seg-active-shadow)"
              />
            ) : null}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {option.icon}
              <span>{option.label}</span>
              {option.badge}
            </span>
          </button>
        );
      })}
    </div>
  );
}
