"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@subboost/ui/lib/utils";
import { CHEVRON_TRANSITION } from "./tokens";

export interface DisclosureChevronProps {
  open: boolean;
  className?: string;
}

export function DisclosureChevron({ open, className }: DisclosureChevronProps) {
  const reduceMotion = Boolean(useReducedMotion());

  return (
    <motion.span
      aria-hidden="true"
      className={cn("inline-flex h-4 w-4 shrink-0 items-center justify-center", className)}
      initial={false}
      animate={{ rotate: open ? 180 : 0 }}
      transition={reduceMotion ? { duration: 0 } : CHEVRON_TRANSITION}
    >
      <ChevronDown className="h-full w-full" />
    </motion.span>
  );
}
