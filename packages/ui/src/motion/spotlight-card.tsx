"use client";

import * as React from "react";
import { cn } from "@subboost/ui/lib/utils";

export type SpotlightCardProps = Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & {
  children: React.ReactNode;
  glowColor?: string;
  radius?: number;
};

export const SpotlightCard = React.forwardRef<HTMLDivElement, SpotlightCardProps>(
  (
    {
      children,
      className,
      glowColor = "var(--glow-primary)",
      radius = 320,
      onMouseMove,
      onMouseLeave,
      ...props
    },
    ref
  ) => {
    const glowRef = React.useRef<HTMLDivElement>(null);

    const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
      const glowEl = glowRef.current;
      if (glowEl) {
        const rect = event.currentTarget.getBoundingClientRect();
        glowEl.style.setProperty("--spotlight-x", `${event.clientX - rect.left}px`);
        glowEl.style.setProperty("--spotlight-y", `${event.clientY - rect.top}px`);
        glowEl.style.setProperty("--spotlight-opacity", "1");
      }
      onMouseMove?.(event);
    };

    const handleMouseLeave = (event: React.MouseEvent<HTMLDivElement>) => {
      const glowEl = glowRef.current;
      if (glowEl) {
        glowEl.style.setProperty("--spotlight-opacity", "0");
      }
      onMouseLeave?.(event);
    };

    return (
      /* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- decorative hover spotlight tracking only */
      <div
        ref={ref}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className={cn(
          "group/spotlight relative overflow-hidden rounded-2xl border border-card-border bg-surface shadow-(--surface-shadow) transition-[border-color] duration-200 hover:border-primary-500/40",
          className
        )}
        {...props}
      >
        <div
          ref={glowRef}
          aria-hidden="true"
          data-testid="spotlight-layer"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: "var(--spotlight-opacity, 0)",
            background: `radial-gradient(${radius}px circle at var(--spotlight-x, 50%) var(--spotlight-y, 50%), ${glowColor}, transparent 70%)`,
          }}
        />
        <div className="relative z-10">{children}</div>
      </div>
    );
  }
);
SpotlightCard.displayName = "SpotlightCard";
