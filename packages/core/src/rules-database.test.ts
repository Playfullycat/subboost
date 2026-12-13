import { describe, expect, it } from "vitest";
import { PROXY_GROUP_MODULES } from "./generator/proxy-groups";
import { EXPERIMENTAL_CN_RULE } from "./generator/rules";
import {
  ALL_RULES,
  GEOIP_RULES,
  GEOSITE_RULES,
  RULE_CATEGORIES,
  TOTAL_RULES_COUNT,
} from "./rules-database";

describe("rules database index", () => {
  it("exports a duplicate-free merged rule index and category metadata", () => {
    expect(TOTAL_RULES_COUNT).toBe(GEOSITE_RULES.length + GEOIP_RULES.length);
    expect(ALL_RULES).toHaveLength(TOTAL_RULES_COUNT);
    expect(new Set(ALL_RULES.map((rule) => rule.id)).size).toBe(ALL_RULES.length);
    expect(RULE_CATEGORIES.ai.name).toBe("AI 服务");
    expect(GEOSITE_RULES[0]).toMatchObject({
      behavior: "domain",
      format: "mrs",
    });
    expect(GEOIP_RULES[0]).toMatchObject({
      id: "cn-ip",
      behavior: "ipcidr",
      format: "mrs",
    });
  });

  it("covers all preset module rules, fixes overseas categories, and includes verified modern rules", () => {
    const byId = new Map(ALL_RULES.map((rule) => [rule.id, rule]));

    expect(byId.has("github@ads")).toBe(false);
    expect(byId.get("netease@!cn")).toMatchObject({ nameZh: "网易海外", category: "media" });
    expect(byId.get("tencent@!cn")).toMatchObject({ nameZh: "腾讯海外", category: "common" });

    for (const expected of [
      { id: "apple@cn", nameZh: "Apple 国内", category: "cn" },
      { id: "microsoft@cn", nameZh: "微软国内", category: "cn" },
      { id: "google@cn", nameZh: "谷歌国内", category: "cn" },
      { id: "amazon@cn", nameZh: "亚马逊国内", category: "cn" },
      { id: "apple-tvplus", nameZh: "Apple TV+", category: "media" },
      { id: "google-scholar", nameZh: "谷歌学术", category: "edu" },
      { id: "cursor", nameZh: "Cursor", category: "ai" },
      { id: "deepseek", nameZh: "DeepSeek (深度求索)", category: "ai" },
      { id: "xai", nameZh: "xAI (Grok)", category: "ai" },
      { id: "huggingface", nameZh: "Hugging Face", category: "ai" },
      { id: "poe", nameZh: "Poe", category: "ai" },
      { id: "groq", nameZh: "Groq", category: "ai" },
      { id: "category-ai-cn", nameZh: "AI 服务 (中国)", category: "cn" },
      { id: "threads", nameZh: "Threads", category: "social" },
      { id: "bluesky", nameZh: "Bluesky", category: "social" },
      { id: "apple-music", nameZh: "Apple Music", category: "media" },
      { id: "tailscale", nameZh: "Tailscale", category: "tech" },
      { id: "homebrew", nameZh: "Homebrew", category: "tech" },
      { id: "python", nameZh: "Python / PyPI", category: "tech" },
      { id: "rust", nameZh: "Rust / Crates", category: "tech" },
      { id: "golang", nameZh: "Go / Golang", category: "tech" },
      { id: "okx", nameZh: "OKX (欧易)", category: "finance" },
      { id: "bybit", nameZh: "Bybit", category: "finance" },
    ]) {
      expect(byId.get(expected.id), expected.id).toMatchObject(expected);
    }

    for (const proxyModule of PROXY_GROUP_MODULES) {
      for (const presetRule of proxyModule.rules) {
        expect(byId.has(presetRule.id), `${proxyModule.id}:${presetRule.id}`).toBe(true);
      }
    }
    expect(byId.has(EXPERIMENTAL_CN_RULE.id)).toBe(true);
  });
});
