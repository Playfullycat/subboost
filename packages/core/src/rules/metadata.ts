export {
  buildGeoxUrlsFromRuleProviderBaseUrl,
  DEFAULT_RULE_PROVIDER_BASE_URL,
  KNOWN_RULE_PROVIDER_BASE_URLS,
  migrateLegacyRuleProviderBaseUrl,
  RULE_CATEGORIES,
  RULE_PROVIDER_BASE_URL_PRESETS,
  RULE_PROVIDER_CONFIG,
  type RuleCategory,
} from "./provider-config";

import type { RuleCategory } from "./provider-config";

export interface RuleSetInfo {
  id: string;
  name: string;
  nameZh: string;
  category: RuleCategory;
  behavior: "domain" | "ipcidr";
  format: "mrs";
  url: string;
}
