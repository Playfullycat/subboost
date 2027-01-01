"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Check, Pencil } from "lucide-react";
import { cn } from "@subboost/ui/lib/utils";

export interface SourceInlineRemarkProps {
  value?: string;
  fallbackLabel: string;
  onChange: (remark: string) => void;
  compact?: boolean;
  className?: string;
}

export function SourceInlineRemark({
  value,
  fallbackLabel,
  onChange,
  compact = false,
  className,
}: SourceInlineRemarkProps) {
  const rawValue = value ?? "";
  const trimmedValue = rawValue.trim();
  const displayLabel = trimmedValue || fallbackLabel;

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawValue);
  const skipBlurCommitRef = useRef(false);

  const startEditing = () => {
    skipBlurCommitRef.current = false;
    setDraft(rawValue);
    setEditing(true);
  };

  const commit = () => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    skipBlurCommitRef.current = true;
    const nextRemark = draft.trim();
    if (nextRemark !== trimmedValue) {
      onChange(nextRemark);
    }
    setEditing(false);
  };

  const cancel = () => {
    skipBlurCommitRef.current = true;
    setDraft(rawValue);
    setEditing(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };

  if (editing) {
    return (
      <input
        type="text"
        maxLength={40}
        value={draft}
        placeholder={fallbackLabel}
        aria-label="导入源备注"
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={handleKeyDown}
        className={cn(
          "h-6 w-32 sm:w-40 rounded border border-field-border bg-field px-1.5 py-0.5 text-xs text-fg placeholder:text-fg-40 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-focus-ring",
          compact && "w-28 sm:w-32",
          className
        )}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={startEditing}
      title="点击编辑备注"
      aria-label={`编辑备注：${displayLabel}`}
      className={cn(
        "group inline-flex max-w-[11rem] items-center gap-1 rounded px-1.5 py-0.5 text-left text-xs transition-colors hover:bg-ink/10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus-ring",
        trimmedValue ? "font-medium text-fg-80" : "text-fg-50",
        compact && "max-w-[9rem] px-1",
        className
      )}
    >
      <span className="truncate">{displayLabel}</span>
      <Pencil className="h-3 w-3 shrink-0 opacity-60 group-hover:opacity-100" aria-hidden="true" />
    </button>
  );
}

function renderSourceCheckboxPill({
  checked,
  onCheckedChange,
  label,
  title,
  compact = false,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  title: string;
  compact?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      title={title}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-focus-ring",
        checked
          ? "border-primary-500/40 bg-primary-500/15 text-primary-300"
          : "border-ink/10 bg-ink/5 text-fg-50 hover:border-ink/20 hover:bg-ink/10 hover:text-fg-70",
        compact && "gap-1 px-1.5",
        className
      )}
    >
      <span
        className={cn(
          "inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border",
          checked ? "border-primary-400 bg-primary-500 text-btn-primary-fg" : "border-ink/25 bg-transparent"
        )}
      >
        {checked ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : null}
      </span>
      <span>{label}</span>
    </button>
  );
}

export interface SourceStandaloneGroupToggleProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  compact?: boolean;
  className?: string;
}

export function SourceStandaloneGroupToggle(props: SourceStandaloneGroupToggleProps) {
  return renderSourceCheckboxPill({
    ...props,
    label: "独立成组",
    title: "单独成为一个代理分组，其他分流组与规则可直接选择该订阅分组",
  });
}

export interface SourceRegionGroupsToggleProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  compact?: boolean;
  className?: string;
}

export function SourceRegionGroupsToggle(props: SourceRegionGroupsToggleProps) {
  return renderSourceCheckboxPill({
    ...props,
    label: "地区分组",
    title: "按该订阅已导入节点的地区自动拆分子分组（如 赔钱-美国），默认自动测速",
  });
}
