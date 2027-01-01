import type { ConfigActions } from "../definitions";
import { parseNodeNameFilterConfig } from "@subboost/core/subscription/node-name-filter";
import type { GetState, SetAndGenerateConfig, SetState } from "../store-types";
import { syncStoreWithSources } from "./source-group-sync";

type SettingsActions = Pick<
  ConfigActions,
  | "setDnsYaml"
  | "setMixedPort"
  | "setAllowLan"
  | "setTestUrl"
  | "setTestInterval"
  | "setSharedHealthChecks"
  | "setRuleProviderBaseUrl"
  | "setNodeNameFilter"
  | "setProxyGroupAdvancedModeEnabled"
  | "setCnIpNoResolve"
  | "setExperimentalCnUseCnRuleSet"
>;

export function createSettingsActions(
  _set: SetState,
  _get: GetState,
  setAndGenerateConfig: SetAndGenerateConfig
): SettingsActions {
  return {
    setDnsYaml: (yaml: string) => {
      setAndGenerateConfig(() => ({ dnsYaml: yaml }));
    },

    setMixedPort: (port: number) => {
      setAndGenerateConfig(() => ({ mixedPort: port }));
    },

    setAllowLan: (allow: boolean) => {
      setAndGenerateConfig(() => ({ allowLan: allow }));
    },

    setTestUrl: (url: string) => {
      setAndGenerateConfig(() => ({ testUrl: url }));
    },

    setTestInterval: (interval: number) => {
      setAndGenerateConfig(() => ({ testInterval: interval }));
    },

    setSharedHealthChecks: (enabled: boolean) => {
      setAndGenerateConfig(() => ({ sharedHealthChecks: enabled === true }));
    },

    setRuleProviderBaseUrl: (url: string) => {
      setAndGenerateConfig(() => ({ ruleProviderBaseUrl: url }));
    },

    setNodeNameFilter: (config) => {
      setAndGenerateConfig((state) => {
        const nodeNameFilter = parseNodeNameFilterConfig(config);
        if (!Array.isArray(state.sources) || !state.sources.some((source) => source.regionGroups === true)) {
          return { nodeNameFilter };
        }
        const { patch } = syncStoreWithSources(state, state.sources, {
          nodeNameFilter,
        });
        return {
          ...patch,
          nodeNameFilter,
        };
      });
    },

    setProxyGroupAdvancedModeEnabled: (value: boolean) => {
      setAndGenerateConfig(() => ({ proxyGroupAdvancedModeEnabled: Boolean(value) }));
    },

    setCnIpNoResolve: (value: boolean) => {
      setAndGenerateConfig(() => ({ cnIpNoResolve: Boolean(value) }));
    },

    setExperimentalCnUseCnRuleSet: (value: boolean) => {
      setAndGenerateConfig(() => ({ experimentalCnUseCnRuleSet: Boolean(value) }));
    },
  };
}
