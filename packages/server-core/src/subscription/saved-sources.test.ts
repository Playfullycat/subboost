import { describe, expect, it } from "vitest";
import { normalizeSavedSourcesForPersistence } from "./saved-sources";

describe("normalizeSavedSourcesForPersistence", () => {
  it("normalizes URL sources and preserves supported source metadata", () => {
    expect(
      normalizeSavedSourcesForPersistence([
        {
          id: " src-1 ",
          type: "url",
          content: " https://example.com/sub&token=abc ",
          remark: " 主力机场 ",
          standaloneGroup: true,
          useProxyProviders: true,
          userinfoUrl: " https://info.example/user&token=abc ",
          userinfoUserAgent: " LocalAgent/1.0 ",
          subscriptionUserInfo: {
            upload: 1024,
            download: -1,
            total: 4096,
            expire: 1893456000,
          },
          tag: " premium ",
          nameTemplate: " {name} ",
          lastParsedContent: " https://old.example/sub&token=old ",
          lastParsedTag: " old-tag ",
          lastParsedNameTemplate: " old-{name} ",
        },
      ])
    ).toEqual([
      {
        id: "src-1",
        type: "url",
        content: "https://example.com/sub?token=abc",
        remark: "主力机场",
        standaloneGroup: true,
        useProxyProviders: true,
        userinfoUrl: "https://info.example/user?token=abc",
        userinfoUserAgent: "LocalAgent/1.0",
        subscriptionUserInfo: {
          upload: 1024,
          total: 4096,
          expire: 1893456000,
        },
        tag: "premium",
        nameTemplate: "{name}",
        lastParsedContent: "https://old.example/sub?token=old",
        lastParsedTag: "old-tag",
        lastParsedNameTemplate: "old-{name}",
      },
    ]);
  });

  it("creates fallback URL sources when no saved sources are valid", () => {
    expect(
      normalizeSavedSourcesForPersistence([{ id: "bad", type: "url", content: "   " }], {
        fallbackUrls: [" https://fallback.example/sub ", "", 42],
      })
    ).toEqual([
      {
        id: "source_1",
        type: "url",
        content: "https://fallback.example/sub",
        lastParsedContent: "https://fallback.example/sub",
      },
    ]);
  });

  it("splits multi-line URL sources while keeping stable preferred ids", () => {
    expect(
      normalizeSavedSourcesForPersistence(
        [
          {
            id: "src-1",
            type: "url",
            content: "https://a.example/sub\n\n https://b.example/sub ",
            remark: " 批量源 ",
            standaloneGroup: true,
            userinfoUserAgent: "Agent/1.0",
            tag: "tag-a",
            nameTemplate: "{name}",
          },
        ],
        {
          idFactory: () => "generated-id",
          splitUrlLines: true,
        }
      )
    ).toEqual([
      {
        id: "src-1",
        type: "url",
        content: "https://a.example/sub",
        remark: "批量源",
        standaloneGroup: true,
        userinfoUserAgent: "Agent/1.0",
        tag: "tag-a",
        nameTemplate: "{name}",
      },
      {
        id: "src-1-2",
        type: "url",
        content: "https://b.example/sub",
        remark: "批量源",
        standaloneGroup: true,
        userinfoUserAgent: "Agent/1.0",
        tag: "tag-a",
        nameTemplate: "{name}",
      },
    ]);
  });
  it("deduplicates repeated preferred ids across valid sources", () => {
    expect(
      normalizeSavedSourcesForPersistence(
        [
          { id: "same", type: "yaml", content: "proxies: []" },
          { id: "same", type: "nodes", content: "[]" },
          { id: "same", type: "nodes", content: "[]" },
        ],
        { idFactory: () => "   " }
      ).map((source) => source.id)
    ).toEqual(["same", "same-2", "same-3"]);
  });

  it("drops empty or invalid source subscription userinfo and non-object entries", () => {
    expect(normalizeSavedSourcesForPersistence("invalid")).toEqual([]);
    expect(
      normalizeSavedSourcesForPersistence([
        null,
        {
          id: "empty",
          type: "yaml",
          content: "proxies: []",
          subscriptionUserInfo: { upload: -1, expire: 1 },
          lastParsedContent: " proxies: [] ",
        },
        {
          id: "bad",
          type: "nodes",
          content: "trojan://secret@example.com:443#Node",
          subscriptionUserInfo: ["upload=1"],
        },
      ])
    ).toEqual([
      {
        id: "empty",
        type: "yaml",
        content: "proxies: []",
        lastParsedContent: "proxies: []",
      },
      {
        id: "bad",
        type: "nodes",
        content: "trojan://secret@example.com:443#Node",
      },
    ]);
  });

  it("preserves trimmed remark and standaloneGroup===true across source types while omitting blank or false values", () => {
    expect(
      normalizeSavedSourcesForPersistence([
        {
          id: "src-yaml",
          type: "yaml",
          content: "proxies: []",
          remark: " 本地配置 ",
          standaloneGroup: true,
        },
        {
          id: "src-blank",
          type: "yaml",
          content: "proxies: []",
          remark: "   ",
          standaloneGroup: false,
        },
        {
          id: "src-nodes",
          type: "nodes",
          content: ":::opaque-node-uri:::",
          remark: 123,
          standaloneGroup: "true",
        },
      ])
    ).toEqual([
      {
        id: "src-yaml",
        type: "yaml",
        content: "proxies: []",
        remark: "本地配置",
        standaloneGroup: true,
      },
      {
        id: "src-blank",
        type: "yaml",
        content: "proxies: []",
      },
      {
        id: "src-nodes",
        type: "nodes",
        content: ":::opaque-node-uri:::",
      },
    ]);
  });
});
