/**
 * 分流代理组生成器
 * 合并代理组和分流规则为统一的"分流代理组"概念
 */

import type { ParsedNode } from "@subboost/core/types/node";
import { DEFAULT_LOAD_BALANCE_STRATEGY } from "@subboost/core/types/config";
import type {
  BuiltinRuleEdits,
  CustomProxyGroup,
  CustomRule,
  CustomRuleSet,
  LoadBalanceStrategy,
  ProxyGroup,
  ProxyGroupAdvancedConfig,
  ProxyGroupGroupType,
  RuleProvider,
} from "@subboost/core/types/config";
import { resolveProxyGroupMembers } from "@subboost/core/proxy-group-advanced";
import { isSubscriptionInfoNodeName } from "@subboost/core/subscription/info-node-name";
import { getSourceProxyProviderName } from "@subboost/core/subscription/proxy-providers";
import {
  getSourceIdFromProxyGroup,
  getSourceRegionFromProxyGroup,
  isSourceBoundProxyGroup,
} from "@subboost/core/subscription/source-proxy-group";

import { PROXY_GROUP_MODULES, type ProxyGroupModule, type ProxyGroupRule } from "./proxy-group-modules";
import {
  EXPERIMENTAL_CN_RULE,
  generateRules,
  resolveModuleName,
  resolveModuleNameFromModule,
} from "./rules";
import { createRuleTargetActivation } from "./rule-target-activation";
import { buildRuleSetUrlFromPath } from "@subboost/core/rules/rule-model";
import { collectLogicRuleSetIds } from "@subboost/core/rules/custom-rule-value";
import { buildTypedProxyGroup } from "./proxy-group-type";

export { PROXY_GROUP_MODULES };
export type { ProxyGroupModule, ProxyGroupRule };
export { generateRules };

export const CATEGORY_INFO: Record<string, { name: string; order: number }> = {
  core: { name: "核心组", order: 0 },
  ai: { name: "AI 服务", order: 1 },
  service: { name: "常用服务", order: 2 },
  social: { name: "社交通讯", order: 3 },
  media: { name: "流媒体", order: 4 },
  game: { name: "游戏平台", order: 5 },
  tech: { name: "技术服务", order: 6 },
  finance: { name: "金融服务", order: 7 },
  other: { name: "其他", order: 8 },
  custom: { name: "自定义分组", order: 9 },
};

export interface ProxyGroupGenerateOptions {
  nodes: ParsedNode[];
  proxyProviderNames?: string[];
  enabledModules: string[];
  ruleProviderBaseUrl: string;
  testUrl: string;
  testInterval: number;
  customProxyGroups?: CustomProxyGroup[];
  customRuleSets?: CustomRuleSet[];
  customRules?: CustomRule[];
  proxyGroupAdvanced?: Record<string, ProxyGroupAdvancedConfig>;
  builtinRuleEdits?: BuiltinRuleEdits;
  // 国内服务 GeoIP 规则是否使用 no-resolve（默认 false；cn-ip 已后置到所有域名规则之后，配合海外 DoH 不会向国内 DNS 泄露）
  cnIpNoResolve?: boolean;
  // 为“国内服务”额外启用 cn 完整域名（geosite/cn.mrs），与 geolocation-cn 互补并排在海外服务规则之前
  experimentalCnUseCnRuleSet?: boolean;
  proxyGroupNameOverrides?: Record<string, string>;
  ruleOrder?: string[];
  availablePolicyTargets?: string[];
}

/** @deprecated Use `ProxyGroupGenerateOptions`; retained for 2.x source compatibility. */
export type GenerateOptions = ProxyGroupGenerateOptions;

export { isSubscriptionInfoNodeName };

function getEnabledCustomProxyGroups(customProxyGroups: CustomProxyGroup[]): CustomProxyGroup[] {
  return customProxyGroups.filter((group) => group && group.enabled !== false);
}

function usesFilteredNodeMembers(group: CustomProxyGroup): boolean {
  return group.memberSource === "filtered-nodes";
}

function isSourceBoundGroup(group: CustomProxyGroup): boolean {
  return isSourceBoundProxyGroup(group);
}

function isIncludedInGroupMembers(group: CustomProxyGroup): boolean {
  return group.includeInGroupMembers === true;
}

/**
 * 代理组显示顺序（在 Clash 客户端中的排列顺序）
 * 
 * 顺序：节点选择 → 自动选择 → (中转组插入位置) → 广告 → 服务 → 私有/国内 → 非中国 → 漏网之鱼
 */
const PROXY_GROUP_ORDER: string[] = [
  // 1. 核心选择组（最前面）
  "select", "auto",
  // 2. 广告拦截
  "ad",
  // 3. 常用服务
  "ai", "gemini", "youtube", "google", "microsoft", "apple",
  // 4. 社交通讯
  "telegram", "twitter", "meta", "discord", "tiktok", "social-other",
  // 5. 流媒体
  "netflix", "disney", "streaming-west", "streaming-asia",
  // 6. 游戏平台
  "steam", "gaming-pc", "gaming-console",
  // 7. 技术服务
  "github", "cloud", "dev-tools", "storage",
  // 8. 金融服务
  "payment", "crypto",
  // 9. 其他
  "google-scholar", "education", "news", "shopping", "adult",
  // 10. 直连组（靠后）
  "private", "cn",
  // 11. 兜底组（最后）
  "global", "final",
];

/**
 * 生成代理组配置
 */
export function generateProxyGroups(options: ProxyGroupGenerateOptions): ProxyGroup[] {
  const {
    nodes,
    proxyProviderNames = [],
    enabledModules,
    testUrl,
    testInterval,
    customProxyGroups = [],
    proxyGroupAdvanced = {},
    proxyGroupNameOverrides,
  } = options;
  const activeCustomProxyGroups = getEnabledCustomProxyGroups(customProxyGroups);
  const providerUse = proxyProviderNames.length > 0 ? { use: proxyProviderNames } : {};
  const nodeNames = nodes.map((n) => n.name);
  // 业务组/测速组需要过滤掉“信息节点”，仅在 🚀 节点选择 中保留显示
  const filteredNodeNames = nodeNames.filter((n) => !isSubscriptionInfoNodeName(n));
  const groups: ProxyGroup[] = [];
  const processedModules = new Set<string>();
  const leadingCustomProxyGroups = activeCustomProxyGroups.filter(
    (group) => usesFilteredNodeMembers(group) || isSourceBoundGroup(group)
  );
  const inlineCustomProxyGroups = activeCustomProxyGroups.filter(
    (group) => !usesFilteredNodeMembers(group) && !isSourceBoundGroup(group)
  );

  const enabledSet = new Set(enabledModules);
  // 默认顺序（影响 Clash 初始选中项）：节点选择 → 自动选择 → DIRECT → REJECT → 其它节点
  // - 大多数业务组默认指向“🚀 节点选择”，便于用户只改一次全局生效
  // - “🚀 节点选择”组本身会默认选择“⚡ 自动选择”（见下方）
  const enabledModuleTarget = (moduleId: string) =>
    enabledSet.has(moduleId) ? resolveModuleName(moduleId, proxyGroupNameOverrides) : null;

  const moduleNames = Object.fromEntries(
    PROXY_GROUP_MODULES.map((module) => [
      module.id,
      resolveModuleNameFromModule(module, proxyGroupNameOverrides),
    ])
  );
  const customGroupNames = activeCustomProxyGroups
    .filter(isIncludedInGroupMembers)
    .map((group) => (typeof group.name === "string" ? group.name.trim() : ""))
    .filter(Boolean);
  const sourceBoundGroupNames = activeCustomProxyGroups
    .filter((group) => isSourceBoundGroup(group) && isIncludedInGroupMembers(group))
    .map((group) => (typeof group.name === "string" ? group.name.trim() : ""))
    .filter(Boolean);
  const policyTargets = (...targets: unknown[]) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const target of targets) {
      if (typeof target !== "string" || !target || seen.has(target)) continue;
      seen.add(target);
      out.push(target);
    }
    return out;
  };
  const fallbackTargets = (...targets: unknown[]) => policyTargets(...targets, "DIRECT", "REJECT");
  const selectTarget = enabledModuleTarget("select");
  const autoTarget = enabledModuleTarget("auto");
  const moduleBaseProxies = selectTarget
    ? fallbackTargets(
        selectTarget,
        autoTarget,
        "DIRECT",
        "REJECT",
        ...customGroupNames,
        ...filteredNodeNames
      )
    : fallbackTargets(
        autoTarget,
        ...customGroupNames,
        ...filteredNodeNames,
        "DIRECT",
        "REJECT"
      );
  const customBaseProxies = fallbackTargets("DIRECT", "REJECT", ...sourceBoundGroupNames, ...filteredNodeNames);
  const availableMemberProxyNames = fallbackTargets(
    "DIRECT",
    "REJECT",
    autoTarget,
    selectTarget,
    ...filteredNodeNames,
    ...PROXY_GROUP_MODULES.filter((module) => enabledSet.has(module.id)).map((module) => moduleNames[module.id]),
    ...customGroupNames,
  );

  const resolveGroupProxyNames = (
    defaultProxyNames: string[],
    advanced: ProxyGroupAdvancedConfig | undefined,
    self: { kind: "module" | "custom"; id: string; name: string }
  ) =>
    resolveProxyGroupMembers({
      defaultProxyNames,
      availableProxyNames: availableMemberProxyNames,
      nodes,
      moduleNames,
      customProxyGroups: activeCustomProxyGroups,
      advanced,
      self,
    }).proxyNames;
  const createGeneratedProxyGroup = (
    name: string,
    groupType: ProxyGroupGroupType,
    proxies: string[],
    strategy?: LoadBalanceStrategy,
    extraFields: Record<string, unknown> = providerUse,
    groupTestUrl?: string,
  ): ProxyGroup =>
    buildTypedProxyGroup({
      name,
      groupType,
      proxies,
      testUrl: groupType === "url-test" ? groupTestUrl || testUrl : testUrl,
      testInterval,
      strategy,
      extraFields,
      urlTestLazy: false,
    });

  // 辅助函数：生成单个代理组
  const generateGroup = (module: ProxyGroupModule) => {
    const moduleName = resolveModuleNameFromModule(module, proxyGroupNameOverrides);
    const advanced = proxyGroupAdvanced[module.id];
    const groupType: ProxyGroupGroupType = advanced?.groupType ?? module.groupType;
    switch (groupType) {
      case "select":
        if (module.id === "select") {
          const defaultProxies = fallbackTargets(
            autoTarget,
            ...sourceBoundGroupNames,
            "DIRECT",
            "REJECT",
            ...nodeNames
          );
          groups.push({
            name: moduleName,
            type: "select",
            // “节点选择”组本身不应包含自己；默认先走“⚡ 自动选择”更符合开箱即用
            proxies: resolveGroupProxyNames(defaultProxies, advanced, {
              kind: "module",
              id: module.id,
              name: moduleName,
            }),
            ...providerUse,
          });
        } else {
          const defaultProxies = moduleBaseProxies.filter((target) => target !== moduleName);
          groups.push({
            name: moduleName,
            type: "select",
            proxies: resolveGroupProxyNames(defaultProxies, advanced, {
              kind: "module",
              id: module.id,
              name: moduleName,
            }),
            ...providerUse,
          });
        }
        break;

      case "url-test":
          groups.push(createGeneratedProxyGroup(
            moduleName,
            groupType,
            resolveGroupProxyNames(filteredNodeNames, advanced, {
              kind: "module",
              id: module.id,
              name: moduleName,
            }),
            undefined, providerUse, advanced?.testUrl,
          ));
        break;

      case "fallback":
        groups.push(createGeneratedProxyGroup(
          moduleName,
          groupType,
          resolveGroupProxyNames(filteredNodeNames, advanced, {
            kind: "module",
            id: module.id,
            name: moduleName,
          }),
        ));
        break;

      case "load-balance":
        groups.push(createGeneratedProxyGroup(
          moduleName,
          groupType,
          resolveGroupProxyNames(filteredNodeNames, advanced, {
            kind: "module",
            id: module.id,
            name: moduleName,
          }),
          advanced?.strategy ?? DEFAULT_LOAD_BALANCE_STRATEGY,
        ));
        break;

      case "reject-first":
        {
          const defaultProxies = fallbackTargets("REJECT", "DIRECT", selectTarget).filter((target) => target !== moduleName);
          groups.push({
            name: moduleName,
            type: "select",
            proxies: resolveGroupProxyNames(defaultProxies, advanced, {
              kind: "module",
              id: module.id,
              name: moduleName,
            }),
            ...providerUse,
          });
        }
        break;

      case "direct-first":
        {
          const defaultProxies = fallbackTargets(
            "DIRECT",
            "REJECT",
            ...customGroupNames,
            selectTarget,
            autoTarget,
            ...filteredNodeNames
          ).filter((target) => target !== moduleName);
          groups.push({
            name: moduleName,
            type: "select",
            // 私有网络/国内服务：默认 DIRECT，但也提供自动选择
            proxies: resolveGroupProxyNames(defaultProxies, advanced, {
              kind: "module",
              id: module.id,
              name: moduleName,
            }),
            ...providerUse,
          });
        }
        break;
    }
  };

  const createCustomProxyGroup = (customGroup: CustomProxyGroup): ProxyGroup => {
    const boundSourceId = getSourceIdFromProxyGroup(customGroup) ?? "";
    if (boundSourceId) {
      const boundRegion = getSourceRegionFromProxyGroup(customGroup);
      const effectiveAdvanced: ProxyGroupAdvancedConfig =
        boundRegion !== null
          ? {
              ...customGroup.advanced,
              sourceIds: [boundSourceId],
              regions: [boundRegion],
            }
          : {
              ...customGroup.advanced,
              sourceIds: [boundSourceId],
            };
      const resolveSourceCustom = (defaultProxyNames: string[]) =>
        resolveGroupProxyNames(defaultProxyNames, effectiveAdvanced, {
          kind: "custom",
          id: customGroup.id,
          name: customGroup.name,
        });
      const providerName = getSourceProxyProviderName(boundSourceId);
      const hasSourceProvider = boundRegion === null && proxyProviderNames.includes(providerName);
      const sourceProviderUse = hasSourceProvider ? { use: [providerName] } : {};
      const sameSourceRegionGroupNames =
        boundRegion === null
          ? activeCustomProxyGroups
              .filter(
                (group) =>
                  getSourceIdFromProxyGroup(group) === boundSourceId &&
                  getSourceRegionFromProxyGroup(group) !== null
              )
              .map((group) => (typeof group.name === "string" ? group.name.trim() : ""))
              .filter(Boolean)
          : [];

      if (
        customGroup.groupType === "url-test" ||
        customGroup.groupType === "fallback" ||
        customGroup.groupType === "load-balance"
      ) {
        const resolved = resolveSourceCustom(filteredNodeNames);
        const proxies = resolved.length > 0 || hasSourceProvider ? resolved : ["DIRECT"];
        return createGeneratedProxyGroup(
          customGroup.name,
          customGroup.groupType,
          proxies,
          customGroup.groupType === "load-balance"
            ? customGroup.strategy ?? DEFAULT_LOAD_BALANCE_STRATEGY
            : undefined,
          sourceProviderUse,
          effectiveAdvanced.testUrl
        );
      }
      if (customGroup.groupType === "reject-first") {
        return {
          name: customGroup.name,
          type: "select",
          proxies: resolveSourceCustom([
            "REJECT",
            "DIRECT",
            ...sameSourceRegionGroupNames,
            ...filteredNodeNames,
          ]),
          ...sourceProviderUse,
        };
      }
      if (customGroup.groupType === "direct-first") {
        return {
          name: customGroup.name,
          type: "select",
          proxies: resolveSourceCustom([
            "DIRECT",
            "REJECT",
            ...sameSourceRegionGroupNames,
            ...filteredNodeNames,
          ]),
          ...sourceProviderUse,
        };
      }
      return {
        name: customGroup.name,
        type: "select",
        proxies: resolveSourceCustom([
          ...sameSourceRegionGroupNames,
          ...filteredNodeNames,
          "DIRECT",
          "REJECT",
        ]),
        ...sourceProviderUse,
      };
    }

    const resolveCustom = (defaultProxyNames: string[]) =>
      resolveGroupProxyNames(defaultProxyNames, customGroup.advanced, {
        kind: "custom",
        id: customGroup.id,
        name: customGroup.name,
      });

    if (usesFilteredNodeMembers(customGroup)) {
      if (customGroup.groupType === "url-test" || customGroup.groupType === "fallback") {
        return createGeneratedProxyGroup(customGroup.name, customGroup.groupType, resolveCustom(filteredNodeNames), undefined, {}, customGroup.advanced?.testUrl);
      }
      if (customGroup.groupType === "load-balance") {
        return createGeneratedProxyGroup(
          customGroup.name,
          customGroup.groupType,
          resolveCustom(filteredNodeNames),
          customGroup.strategy ?? DEFAULT_LOAD_BALANCE_STRATEGY,
          {}
        );
      }
      return {
        name: customGroup.name,
        type: "select",
        proxies: customGroup.groupType === "reject-first"
          ? resolveCustom(["REJECT", "DIRECT", ...filteredNodeNames])
          : resolveCustom(["DIRECT", "REJECT", ...filteredNodeNames]),
      };
    }
    if (customGroup.groupType === "url-test") {
      return createGeneratedProxyGroup(customGroup.name, customGroup.groupType, resolveCustom(filteredNodeNames), undefined, providerUse, customGroup.advanced?.testUrl);
    }
    if (customGroup.groupType === "fallback") {
      return createGeneratedProxyGroup(customGroup.name, customGroup.groupType, resolveCustom(filteredNodeNames));
    }
    if (customGroup.groupType === "load-balance") {
      return createGeneratedProxyGroup(
        customGroup.name,
        customGroup.groupType,
        resolveCustom(filteredNodeNames),
        customGroup.strategy ?? DEFAULT_LOAD_BALANCE_STRATEGY
      );
    }
    if (customGroup.groupType === "direct-first") {
      return {
        name: customGroup.name,
        type: "select",
        proxies: resolveCustom(
          fallbackTargets("DIRECT", "REJECT", ...filteredNodeNames).filter(
            (target) => target !== customGroup.name
          )
        ),
        ...providerUse,
      };
    }
    if (customGroup.groupType === "reject-first") {
      return {
        name: customGroup.name,
        type: "select",
        proxies: resolveCustom(
          fallbackTargets("REJECT", "DIRECT", ...filteredNodeNames).filter(
            (target) => target !== customGroup.name
          )
        ),
        ...providerUse,
      };
    }
    return {
      name: customGroup.name,
      type: "select",
      proxies: resolveCustom(customBaseProxies.filter((target) => target !== customGroup.name)),
      ...providerUse,
    };
  };

  for (const customGroup of leadingCustomProxyGroups) {
    groups.push(createCustomProxyGroup(customGroup));
  }

  let insertedCustom = false;
  for (const moduleId of PROXY_GROUP_ORDER) {
    if (!insertedCustom && moduleId === "ai" && inlineCustomProxyGroups.length > 0) {
      insertedCustom = true;
      for (const customGroup of inlineCustomProxyGroups) {
        groups.push(createCustomProxyGroup(customGroup));
      }
    }

    if (!enabledSet.has(moduleId)) continue;
    
    const proxyModule = PROXY_GROUP_MODULES.find(m => m.id === moduleId);
    if (!proxyModule) continue;
    
    processedModules.add(moduleId);
    generateGroup(proxyModule);
  }

  for (const proxyModule of PROXY_GROUP_MODULES) {
    if (!enabledSet.has(proxyModule.id)) continue;
    if (processedModules.has(proxyModule.id)) continue;
    
    generateGroup(proxyModule);
  }

  if (!insertedCustom && inlineCustomProxyGroups.length > 0) {
    for (const customGroup of inlineCustomProxyGroups) {
      groups.push(createCustomProxyGroup(customGroup));
    }
  }

  return groups;
}

export function generateRuleProviders(options: ProxyGroupGenerateOptions): Record<string, RuleProvider> {
  const {
    enabledModules,
    ruleProviderBaseUrl,
    customRuleSets = [],
  } = options;
  const providers: Record<string, RuleProvider> = {};
  const enabledSet = new Set(enabledModules);
  const activation = createRuleTargetActivation({
    ...options,
    availablePolicyTargets: options.availablePolicyTargets ?? options.nodes.map((node) => node.name),
  });
  const referencedIds = new Set((options.customRules || [])
    .filter((rule) => activation.customTargetActive(rule.target))
    .flatMap((rule) => collectLogicRuleSetIds(rule.type, rule.value)));
  const activeCustomIds = new Set(customRuleSets.filter((rule) => rule?.id && rule.path && activation.customTargetActive(rule.target)).map((rule) => rule.id));

  // 预设模块的规则
  for (const proxyModule of PROXY_GROUP_MODULES) {
    for (const rule of proxyModule.rules) {
      if (!activation.builtinRuleActive(proxyModule.id, rule.id) &&
          (!referencedIds.has(rule.id) || activeCustomIds.has(rule.id) || providers[rule.id])) continue;
      providers[rule.id] = {
        type: "http",
        behavior: rule.behavior,
        url: `${ruleProviderBaseUrl}/${rule.path}`,
        path: `./ruleset/${rule.id}.mrs`,
        interval: 86400,
        format: "mrs",
      };
    }
  }

  if (((options.experimentalCnUseCnRuleSet && enabledSet.has("cn")) ||
      (referencedIds.has(EXPERIMENTAL_CN_RULE.id) && !customRuleSets.some((rule) => rule.id === EXPERIMENTAL_CN_RULE.id))) &&
      !providers[EXPERIMENTAL_CN_RULE.id]) {
    providers[EXPERIMENTAL_CN_RULE.id] = {
      type: "http",
      behavior: EXPERIMENTAL_CN_RULE.behavior,
      url: `${ruleProviderBaseUrl}/${EXPERIMENTAL_CN_RULE.path}`,
      path: `./ruleset/${EXPERIMENTAL_CN_RULE.id}.mrs`,
      interval: 86400,
      format: "mrs",
    };
  }

  // 用户新增规则集统一由 customRuleSets 提供，不再挂在某个分流组对象上。
  for (const ruleSet of customRuleSets) {
    if (!activation.customTargetActive(ruleSet.target) && !referencedIds.has(ruleSet.id)) continue;
    if (!ruleSet?.id || !ruleSet.path || providers[ruleSet.id]) continue;
    providers[ruleSet.id] = {
      type: "http",
      behavior: ruleSet.behavior,
      url: buildRuleSetUrlFromPath(ruleSet.path, ruleProviderBaseUrl),
      path: `./ruleset/${ruleSet.id}.${ruleSet.format === "text" ? "txt" : ruleSet.format ?? "mrs"}`,
      interval: 86400,
      format: ruleSet.format ?? "mrs",
    };
  }

  return providers;
}

export function getModulesForTemplate(template: "minimal" | "standard" | "full"): string[] {
  switch (template) {
    case "minimal":
      return ["select", "auto", "ad", "private", "cn", "global", "final"];
    case "standard":
      return [
        "select",
        "auto",
        "ad",
        "private",
        "cn",
        "global",
        "ai",
        "youtube",
        "google",
        "microsoft",
        "apple",
        "github",
        "telegram",
        "tiktok",
        "netflix",
        "final",
      ];
    case "full":
    default:
      // 排除默认关闭的模块
      return PROXY_GROUP_MODULES.filter((m) => m.id !== "adult" && m.id !== "gemini" && m.id !== "google-scholar").map((m) => m.id);
  }
}

export function getGroupTarget(groupId: string): string {
  const proxyModule = PROXY_GROUP_MODULES.find((m) => m.id === groupId);
  return proxyModule?.name || "🚀 节点选择";
}

/**
 * 获取所有可用的代理组名称（用于规则目标选择）
 */
export function getAllGroupNames(enabledModules: string[], customProxyGroups: CustomProxyGroup[] = []): string[] {
  const names = PROXY_GROUP_MODULES
    .filter(m => enabledModules.includes(m.id))
    .map(m => m.name);
  
  // 添加自定义代理组
  for (const group of getEnabledCustomProxyGroups(customProxyGroups)) {
    names.push(group.name);
  }
  
  return names;
}
