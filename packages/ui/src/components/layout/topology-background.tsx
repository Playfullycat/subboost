import { cn } from "@subboost/ui/lib/utils";

export function TopologyBackground({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      data-testid="topology-background"
      className={cn("topology-background", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        aria-hidden="true"
        draggable={false}
        src="/topology-dark.svg"
        className="topology-background__image theme-when-dark"
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        aria-hidden="true"
        draggable={false}
        src="/topology-light.svg"
        className="topology-background__image theme-when-light"
      />
    </div>
  );
}
