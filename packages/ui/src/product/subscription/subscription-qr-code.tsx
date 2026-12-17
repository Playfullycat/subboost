"use client";

import * as React from "react";
import { Check, Copy, Download, ExternalLink, QrCode, ShieldAlert } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@subboost/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@subboost/ui/components/ui/dialog";
import { toast } from "@subboost/ui/components/ui/toaster";
import { copyTextToClipboard } from "@subboost/ui/lib/clipboard";
import { buildQrFileName, downloadQrSvgAsPng } from "@subboost/ui/lib/qr-download";

const COPY_FEEDBACK_MS = 2000;

export interface SubscriptionQrCodeProps {
  url: string;
  name?: string;
  svgRef?: React.Ref<SVGSVGElement>;
}

export function SubscriptionQrCode({ url, name, svgRef }: SubscriptionQrCodeProps) {
  const displayName = name?.trim();
  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="flex w-full items-center justify-center rounded-xl border border-ink/10 bg-ink/5 p-5">
        <div className="rounded-xl bg-white p-3.5 shadow-sm">
          <QRCodeSVG
            ref={svgRef}
            value={url}
            size={220}
            marginSize={2}
            level="M"
            title="订阅链接二维码"
            className="block h-auto max-w-full"
          />
        </div>
      </div>
      {displayName ? (
        <p className="text-center text-xs font-medium text-fg-60">{displayName}</p>
      ) : null}
    </div>
  );
}

export interface SubscriptionQrButtonProps {
  url: string;
  name?: string;
  iconOnly?: boolean;
}

export function SubscriptionQrButton({
  url,
  name,
  iconOnly = false,
}: SubscriptionQrButtonProps) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayName = name?.trim();

  const clearCopyTimer = React.useCallback(() => {
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => clearCopyTimer, [clearCopyTimer]);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      clearCopyTimer();
      setCopied(false);
    }
  };

  const handleSaveQr = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const fileName = buildQrFileName(displayName);
      const saved = await downloadQrSvgAsPng(svgRef.current, fileName);
      if (saved) {
        toast({
          title: "二维码已保存",
          description: `已下载 ${fileName}`,
          variant: "success",
        });
      } else {
        toast({
          title: "保存失败",
          description: "无法导出二维码图片，请稍后重试",
          variant: "destructive",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCopyUrl = async () => {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopied(true);
      clearCopyTimer();
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_FEEDBACK_MS);
      toast({
        title: "订阅链接已复制",
        variant: "success",
      });
    } else {
      toast({
        title: "复制失败",
        description: "请手动选中上方链接进行复制",
        variant: "destructive",
      });
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={iconOnly ? "px-2" : "gap-0 sm:gap-2"}
        title="显示订阅二维码"
        aria-label="显示订阅二维码"
        disabled={!url}
        onClick={() => setOpen(true)}
      >
        <QrCode className="h-4 w-4" />
        {!iconOnly && <span className="hidden sm:inline">二维码</span>}
      </Button>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        {open ? (
          <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md">
            <DialogHeader className="text-left">
              <div className="flex items-center gap-2.5 pr-6">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ink/10 bg-ink/5 text-fg-80">
                  <QrCode className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="text-base">分享订阅</DialogTitle>
                  {displayName ? (
                    <p className="mt-1 truncate text-xs text-fg-60" title={displayName}>
                      {displayName}
                    </p>
                  ) : null}
                </div>
              </div>
              <DialogDescription>
                用手机客户端扫描二维码，或复制链接手动导入。
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <SubscriptionQrCode url={url} svgRef={svgRef} />

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-fg-60">订阅链接</p>
                <div className="rounded-xl border border-ink/10 bg-ink/5 px-3.5 py-2.5 font-mono text-xs leading-relaxed text-fg-80 break-all select-all">
                  {url}
                </div>
              </div>

              <div className="rounded-xl border border-warning-note-border bg-warning-note-bg px-3.5 py-2.5 flex items-center gap-2 text-xs text-warning-note-fg">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>链接等同于访问凭据，拿到即可拉取订阅，请只分享给本人设备。</span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full px-3"
                  disabled={saving}
                  onClick={() => void handleSaveQr()}
                >
                  <Download className="h-4 w-4" />
                  <span>{saving ? "保存中..." : "保存二维码"}</span>
                </Button>
                <Button variant="outline" className="w-full px-3" asChild>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    <span>打开链接</span>
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="default"
                  className="w-full px-3"
                  onClick={() => void handleCopyUrl()}
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span>{copied ? "已复制" : "复制链接"}</span>
                </Button>
              </div>
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
