"use client";

import * as React from "react";
import { Plus, Trash2, X } from "lucide-react";
import {
  DIY_PROTOCOL_PRESETS,
  applyDiyProtocolPreset,
  createDiyFieldEntry,
  hasDiyProtocolFormErrors,
  isDiyProtocolFormDirty,
  previewDiyProtocolNodeYaml,
  validateDiyProtocolForm,
  type DiyFieldEntry,
  type DiyFieldValueKind,
  type DiyProtocolFieldErrors,
  type DiyProtocolFormErrors,
  type DiyProtocolFormValues,
} from "@subboost/core/subscription/diy-protocol-yaml-source";
import { Button } from "@subboost/ui/components/ui/button";
import { ChoiceChip, ChoiceGroup } from "@subboost/ui/components/ui/choice-group";
import { FormField } from "@subboost/ui/components/ui/form-field";
import { IconButton } from "@subboost/ui/components/ui/icon-button";
import { Input } from "@subboost/ui/components/ui/input";
import { Textarea } from "@subboost/ui/components/ui/textarea";
import { DisclosureChevron } from "@subboost/ui/motion/disclosure-chevron";
import { useUnappliedInputGuard } from "@subboost/ui/store/ui-store";

export type DiyProtocolFormLeave = { apply: (content: string) => void; discard: () => void };

export type DiyProtocolSourceFormHandle = {
  requestClose: (leave: DiyProtocolFormLeave) => void;
};

export type DiyProtocolSourceFormProps = {
  initial: DiyProtocolFormValues;
  takenNames: readonly string[];
  isEditing: boolean;
  applyLabel: string;
  toContent: (values: DiyProtocolFormValues) => string;
  onApply: (content: string) => void;
  onDelete?: () => void;
  secondaryAction?: React.ReactNode;
  ref?: React.Ref<DiyProtocolSourceFormHandle>;
};

type BaseField = "name" | "type" | "server" | "port";

const FIELD_KIND_OPTIONS: ReadonlyArray<{ value: DiyFieldValueKind; label: string }> = [
  { value: "string", label: "文本" },
  { value: "number", label: "数字" },
  { value: "boolean", label: "布尔" },
  { value: "yaml", label: "YAML" },
];

const BOOLEAN_OPTIONS: ReadonlyArray<{ value: "true" | "false"; label: string }> = [
  { value: "true", label: "true" },
  { value: "false", label: "false" },
];

function clearFieldError(
  current: DiyProtocolFormErrors,
  id: string,
  part?: keyof DiyProtocolFieldErrors,
): DiyProtocolFormErrors {
  const existing = current.fields?.[id];
  if (!existing && !current.form) return current;
  const nextFields = current.fields ? { ...current.fields } : {};
  if (existing) {
    if (!part) {
      delete nextFields[id];
    } else {
      const updated: DiyProtocolFieldErrors = { ...existing, [part]: undefined };
      if (!updated.key && !updated.value) delete nextFields[id];
      else nextFields[id] = updated;
    }
  }
  return {
    ...current,
    form: undefined,
    fields: Object.keys(nextFields).length > 0 ? nextFields : undefined,
  };
}

function FormSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-xl border border-ink/10 bg-ink/5 p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-fg-80">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function DiyFieldRow({
  entry,
  fieldError,
  stringPlaceholder,
  onChangeKey,
  onChangeKind,
  onChangeValue,
  onRemove,
}: {
  entry: DiyFieldEntry;
  fieldError?: DiyProtocolFieldErrors;
  stringPlaceholder: string;
  onChangeKey: (value: string) => void;
  onChangeKind: (kind: DiyFieldValueKind) => void;
  onChangeValue: (value: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-2 rounded-lg border border-ink/10 bg-ink/5 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="字段名"
          aria-invalid={fieldError?.key ? true : undefined}
          value={entry.key}
          onChange={(event) => onChangeKey(event.target.value)}
          placeholder="字段名，如 password / alpn / peers"
          className="min-w-0 flex-1 font-mono text-xs"
        />
        <ChoiceGroup label="字段类型" className="gap-1">
          {FIELD_KIND_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.value}
              selected={entry.kind === option.value}
              onClick={() => onChangeKind(option.value)}
              label={option.label}
              className="min-h-7 rounded-lg px-2 py-1 text-[11px]"
            />
          ))}
        </ChoiceGroup>
        <IconButton
          label="移除字段"
          variant="ghost"
          onClick={onRemove}
          className="h-7 w-7 shrink-0 text-fg-50 hover:text-red-400"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </IconButton>
      </div>
      {fieldError?.key ? (
        <p className="text-[11px] text-red-400" role="alert">
          {fieldError.key}
        </p>
      ) : null}
      {entry.kind === "boolean" ? (
        <ChoiceGroup label="布尔值" className="gap-1">
          {BOOLEAN_OPTIONS.map((option) => (
            <ChoiceChip
              key={option.value}
              selected={entry.value === option.value}
              onClick={() => onChangeValue(option.value)}
              label={option.label}
              className="min-h-7 rounded-lg px-2.5 py-1 font-mono text-xs"
            />
          ))}
        </ChoiceGroup>
      ) : entry.kind === "yaml" ? (
        <Textarea
          aria-label="字段值"
          aria-invalid={fieldError?.value ? true : undefined}
          rows={2}
          value={entry.value}
          onChange={(event) => onChangeValue(event.target.value)}
          placeholder="例如 [h2, http/1.1] 或多行嵌套 YAML"
          className="min-h-[3.5rem] font-mono text-xs"
        />
      ) : (
        <Input
          aria-label="字段值"
          aria-invalid={fieldError?.value ? true : undefined}
          value={entry.value}
          onChange={(event) => onChangeValue(event.target.value)}
          placeholder={entry.kind === "number" ? "数字，如 443 / 1280" : stringPlaceholder}
          className="font-mono text-xs"
        />
      )}
      {fieldError?.value ? (
        <p className="text-[11px] text-red-400" role="alert">
          {fieldError.value}
        </p>
      ) : null}
    </div>
  );
}

function YamlPreviewSection({
  open,
  preview,
  onToggle,
}: {
  open: boolean;
  preview: ReturnType<typeof previewDiyProtocolNodeYaml>;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-xl border border-ink/10 bg-ink/5">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-fg-80 hover:text-fg"
      >
        <span>实时 YAML 预览</span>
        <span className="flex items-center gap-2">
          <span className={preview.ok ? "text-[11px] text-success-label-fg" : "text-[11px] text-warning-emphasis-fg"}>
            {preview.ok ? "有效" : "待完善"}
          </span>
          <DisclosureChevron open={open} />
        </span>
      </button>
      {open ? (
        preview.ok ? (
          <pre
            data-theme="dark"
            className="mx-3 mb-3 max-h-40 overflow-auto rounded-lg border border-code-panel-border bg-code-panel p-2.5 font-mono text-[11px] leading-relaxed text-fg-80"
          >
            {preview.yaml}
          </pre>
        ) : (
          <p
            className="mx-3 mb-3 rounded-lg border border-warning-note-border bg-warning-note-bg px-2.5 py-2 text-[11px] text-warning-note-fg"
            role="status"
          >
            {preview.error}
          </p>
        )
      ) : null}
    </div>
  );
}

export function DiyProtocolSourceForm({
  initial,
  takenNames,
  isEditing,
  applyLabel,
  toContent,
  onApply,
  onDelete,
  secondaryAction,
  ref,
}: DiyProtocolSourceFormProps): React.JSX.Element {
  const [values, setValues] = React.useState<DiyProtocolFormValues>(initial);
  const [presetId, setPresetId] = React.useState<string>("blank");
  const [errors, setErrors] = React.useState<DiyProtocolFormErrors>({});
  const [applyError, setApplyError] = React.useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [confirmingLeave, setConfirmingLeave] = React.useState(false);
  const [confirmingDelete, setConfirmingDelete] = React.useState(false);
  const leaveRef = React.useRef<DiyProtocolFormLeave | null>(null);

  const dirty = isDiyProtocolFormDirty(initial, values);
  useUnappliedInputGuard(dirty);

  const activePreset = DIY_PROTOCOL_PRESETS.find((preset) => preset.id === presetId) ?? DIY_PROTOCOL_PRESETS[0];
  const presetPlaceholders = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const field of activePreset.fields) {
      if (field.placeholder) map.set(field.key, field.placeholder);
    }
    return map;
  }, [activePreset]);
  const preview = React.useMemo(() => previewDiyProtocolNodeYaml(values), [values]);

  const selectPreset = (nextPresetId: string) => {
    setPresetId(nextPresetId);
    setValues((current) => applyDiyProtocolPreset(current, nextPresetId, takenNames));
    setErrors({});
    setApplyError(null);
  };

  const updateBase = (field: BaseField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => (current[field] || current.form ? { ...current, [field]: undefined, form: undefined } : current));
    setApplyError(null);
  };

  const addField = () => {
    setValues((current) => ({ ...current, fields: [...current.fields, createDiyFieldEntry()] }));
    setApplyError(null);
  };

  const removeField = (id: string) => {
    setValues((current) => ({ ...current, fields: current.fields.filter((entry) => entry.id !== id) }));
    setErrors((current) => clearFieldError(current, id));
    setApplyError(null);
  };

  const updateField = (id: string, patch: Partial<Pick<DiyFieldEntry, "key" | "value">>, part: keyof DiyProtocolFieldErrors) => {
    setValues((current) => ({
      ...current,
      fields: current.fields.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    }));
    setErrors((current) => clearFieldError(current, id, part));
    setApplyError(null);
  };

  const updateFieldKind = (id: string, kind: DiyFieldValueKind) => {
    setValues((current) => ({
      ...current,
      fields: current.fields.map((entry) => {
        if (entry.id !== id) return entry;
        const nextValue = kind === "boolean" ? (entry.value === "false" ? "false" : "true") : entry.value;
        return { ...entry, kind, value: nextValue };
      }),
    }));
    setErrors((current) => clearFieldError(current, id, "value"));
    setApplyError(null);
  };

  const serialize = (): string | null => {
    const nextErrors = validateDiyProtocolForm(values);
    setErrors(nextErrors);
    if (hasDiyProtocolFormErrors(nextErrors)) return null;
    try {
      return toContent(values);
    } catch (error) {
      setApplyError(error instanceof Error ? error.message : "无法生成自定义协议 YAML");
      return null;
    }
  };

  const handleApply = () => {
    const content = serialize();
    if (content !== null) onApply(content);
  };

  const requestClose = (leave: DiyProtocolFormLeave) => {
    if (!dirty) {
      leave.discard();
      return;
    }
    leaveRef.current = leave;
    setConfirmingDelete(false);
    setConfirmingLeave(true);
  };
  React.useImperativeHandle(ref, () => ({ requestClose }));

  const applyPending = () => {
    const content = serialize();
    if (content !== null) {
      setConfirmingLeave(false);
      leaveRef.current?.apply(content);
    }
  };

  const formError = errors.form ?? applyError;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 text-xs">
      <div className="custom-scrollbar -mr-2 min-h-0 flex-1 space-y-3 overflow-y-auto pr-2">
        {!isEditing ? (
          <FormSection title="协议骨架预设">
            <ChoiceGroup label="协议骨架预设" className="gap-1.5">
              {DIY_PROTOCOL_PRESETS.map((preset) => (
                <ChoiceChip
                  key={preset.id}
                  selected={presetId === preset.id}
                  onClick={() => selectPreset(preset.id)}
                  label={preset.label}
                  className="min-h-8 px-2.5 py-1 text-xs"
                />
              ))}
            </ChoiceGroup>
            <p className="text-[11px] leading-relaxed text-fg-55">{activePreset.description}</p>
          </FormSection>
        ) : null}

        <FormSection title="基础信息">
          <div className="grid items-start gap-3 sm:grid-cols-2">
            <FormField label="节点名称" required error={errors.name}>
              <Input
                value={values.name}
                onChange={(event) => updateBase("name", event.target.value)}
                className="text-xs"
              />
            </FormField>
            <FormField label="协议类型 type" required error={errors.type}>
              <Input
                value={values.type}
                onChange={(event) => updateBase("type", event.target.value)}
                placeholder="例如 mieru / masque / myproto"
                className="font-mono text-xs"
              />
            </FormField>
            <FormField label="服务器 server" error={errors.server}>
              <Input
                value={values.server}
                onChange={(event) => updateBase("server", event.target.value)}
                placeholder="域名或 IP（特定协议可留空）"
                className="font-mono text-xs"
              />
            </FormField>
            <FormField label="端口 port" error={errors.port}>
              <Input
                value={values.port}
                onChange={(event) => updateBase("port", event.target.value)}
                placeholder="1-65535（如配 port-range 可留空）"
                className="font-mono text-xs"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection
          title="自定义协议字段"
          action={
            <Button type="button" variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={addField}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              添加字段
            </Button>
          }
        >
          {values.fields.length === 0 ? (
            <p className="text-[11px] leading-relaxed text-fg-50">
              暂无自定义字段，可点击「添加字段」补充任意协议参数（支持文本、数字、布尔和 YAML 数组/对象）。
            </p>
          ) : (
            <div className="space-y-2">
              {values.fields.map((entry) => (
                <DiyFieldRow
                  key={entry.id}
                  entry={entry}
                  fieldError={errors.fields?.[entry.id]}
                  stringPlaceholder={presetPlaceholders.get(entry.key.trim()) ?? "字符串值"}
                  onChangeKey={(value) => updateField(entry.id, { key: value }, "key")}
                  onChangeKind={(kind) => updateFieldKind(entry.id, kind)}
                  onChangeValue={(value) => updateField(entry.id, { value }, "value")}
                  onRemove={() => removeField(entry.id)}
                />
              ))}
            </div>
          )}
        </FormSection>

        <YamlPreviewSection open={previewOpen} preview={preview} onToggle={() => setPreviewOpen((open) => !open)} />
      </div>

      {formError ? (
        <p
          className="shrink-0 rounded-xl border border-danger-note-border bg-danger-note-bg px-3 py-2 text-danger-note-fg"
          role="alert"
        >
          {formError}
        </p>
      ) : null}

      {confirmingLeave ? (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-ink/10 bg-ink/5 p-3"
          role="alert"
        >
          <span className="text-fg-70">当前修改尚未应用</span>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={applyPending}>
              应用并继续
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => leaveRef.current?.discard()}>
              放弃修改
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmingLeave(false)}>
              继续编辑
            </Button>
          </div>
        </div>
      ) : confirmingDelete && onDelete ? (
        <div
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-note-border bg-danger-note-bg p-3"
          role="alert"
        >
          <span className="text-danger-note-fg">确定从这份 YAML 源中删除该节点？其余节点与注释会保留。</span>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirmingDelete(false)}>
              取消
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={onDelete}>
              确认删除
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div>
            {isEditing && onDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 text-red-400 hover:bg-red-500/10 hover:text-red-300"
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                删除此节点
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {secondaryAction}
            <Button type="button" onClick={handleApply}>
              {applyLabel}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
