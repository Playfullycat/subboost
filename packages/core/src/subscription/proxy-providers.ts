import { tryNormalizeSubscriptionUrlInput } from "@subboost/core/subscription/url-input";

export function getSourceProxyProviderName(sourceId: string): string {
  return `url_${sourceId.trim().replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

export function buildProxyProvidersFromConfig(
  config: Record<string, unknown>,
  opts: { testUrl: string; testInterval: number }
): Record<string, unknown> | undefined {
  const rawSources = Array.isArray(config.sources) ? config.sources : [];
  if (rawSources.length === 0) return undefined;

  const out: Record<string, unknown> = {};
  let fallbackIndex = 0;

  for (const raw of rawSources) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (item.type !== "url") continue;
    if (item.useProxyProviders !== true) continue;

    const url =
      typeof item.content === "string"
        ? (tryNormalizeSubscriptionUrlInput(item.content) ?? item.content.trim())
        : "";
    if (!url) continue;

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(parsed.protocol)) continue;

    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    const id = rawId || String(++fallbackIndex);
    const name = getSourceProxyProviderName(id);
    if (Object.prototype.hasOwnProperty.call(out, name)) continue;

    out[name] = {
      type: "http",
      url,
      interval: 3600,
      path: `./proxy_providers/${name}.yaml`,
      "health-check": {
        enable: true,
        url: opts.testUrl,
        interval: opts.testInterval,
      },
    };
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

