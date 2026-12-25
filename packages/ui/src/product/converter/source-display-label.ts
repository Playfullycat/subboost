export interface BuildSourceDisplayLabelParams {
  typeLabel: string;
  remark?: string;
  tag?: string;
  order: number;
  total: number;
  orderPlacement?: "prefix" | "suffix";
}

export function buildSourceDisplayLabel(params: BuildSourceDisplayLabelParams): string {
  const remark = typeof params.remark === "string" ? params.remark.trim() : "";
  if (remark.length > 0) return remark;

  const typeLabel = typeof params.typeLabel === "string" ? params.typeLabel.trim() : "";
  const fallback = typeLabel || "导入源";
  const tag = typeof params.tag === "string" ? params.tag.trim() : "";
  const base = tag || fallback;

  const total = Number.isFinite(params.total) ? Math.floor(params.total) : 0;
  if (total <= 1) return base;

  const order = Number.isFinite(params.order) ? Math.max(1, Math.floor(params.order)) : 1;
  const orderText = `#${order}`;
  return params.orderPlacement === "prefix" ? `${orderText} ${base}` : `${base} ${orderText}`;
}
