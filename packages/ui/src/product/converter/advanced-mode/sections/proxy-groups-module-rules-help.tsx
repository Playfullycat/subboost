"use client";

import { AlertCircle, HelpCircle } from "lucide-react";
import { HelpPopover } from "@subboost/ui/components/ui/popover";

export function ExperimentalCnRuleHelpButton() {
  return (
    <HelpPopover
      label="国内域名完整规则集说明"
      side="bottom"
      align="end"
      contentClassName="w-[420px] bg-shade/90 p-3"
    >
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <div className="text-fg font-medium">启用国内域名完整规则集（geosite/cn.mrs）</div>
            </div>
            <div className="text-fg-60 leading-relaxed">
              默认开启，与 <span className="font-mono">geolocation-cn</span> 及各外企{" "}
              <span className="font-mono">@cn</span> 规则互补，统一排在海外服务与{" "}
              <span className="font-mono">🌍 非中国</span> 规则之前，提高国内网站与 CDN 的直连命中率。
            </div>
            <div className="text-fg-60 leading-relaxed">
              如希望仅保留精简国内规则集或排查个别域名误直连，可关闭此项。
            </div>
          </div>
    </HelpPopover>
  );
}

export function CnIpNoResolveHelpButton() {
  return (
    <HelpPopover
      label="国内服务 no-resolve 说明"
      side="bottom"
      align="end"
      contentClassName="w-[360px] bg-shade/90 p-3"
    >
          <div className="space-y-2 text-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-300" aria-hidden="true" />
              <div className="text-fg font-medium">国内服务 cn-ip no-resolve</div>
            </div>
            <div className="text-fg-60 leading-relaxed space-y-1">
              <div>
                <span className="font-mono">cn-ip</span> 固定位于所有域名规则之后、{" "}
                <span className="font-mono">MATCH</span> 之前。
              </div>
              <div>
                默认关闭：仅对前面未命中任何域名规则的连接解析 IP（配合默认海外 DoH 不会向国内 DNS 泄露），可兜住未收录的国内 IP 站点。
              </div>
              <div>
                开启后将使用 <span className="font-mono">RULE-SET,cn-ip,🔒 国内服务,no-resolve</span>
                ，域名连接不再触发此步解析（仅匹配纯 IP 连接），可减少未知域名的额外解析开销。
              </div>
            </div>
            <div className="pt-2 border-t border-ink/10 text-[10px] text-fg-40">
              该开关仅影响“国内服务”的 GeoIP（cn-ip）规则，不影响其它代理组。
            </div>
          </div>
    </HelpPopover>
  );
}
