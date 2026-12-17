"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@subboost/ui/lib/utils";
import { EASE_OUT } from "./tokens";

export type GrowBarTone = "ok" | "warn" | "error";

export const TONE_FILL_CLASSES: Record<GrowBarTone, string> = {
  ok: "bg-gradient-to-r from-bar-ok to-bar-ok-accent",
  warn: "bg-gradient-to-r from-bar-warn to-bar-warn-accent",
  error: "bg-bar-error",
};

export interface GrowBarProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  percent: number;
  tone?: GrowBarTone;
  ariaLabel?: string;
  barClassName?: string;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function GrowBar({
  percent,
  tone = "ok",
  ariaLabel,
  className,
  barClassName,
  "aria-label": ariaLabelAttr,
  ...props
}: GrowBarProps) {
  const clamped = clampPercent(percent);
  const ratio = clamped / 100;
  const reduceMotion = Boolean(useReducedMotion());

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel ?? ariaLabelAttr}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-ink/10", className)}
      {...props}
    >
      <motion.div
        className={cn("h-full w-full rounded-full", TONE_FILL_CLASSES[tone], barClassName)}
        style={{ transformOrigin: "left center" }}
        initial={{ scaleX: reduceMotion ? ratio : 0 }}
        animate={{ scaleX: ratio }}
        transition={reduceMotion ? { duration: 0 } : { duration: 0.45, ease: EASE_OUT }}
      />
    </div>
  );
}
