/** Group texting pure helpers (Dec 20, 2026). */
import { describe, expect, it } from "vitest";
import {
  classifyGroupParticipants,
  groupTextEventKey,
  groupTextIsStop,
  groupTextPhoneE164,
  groupTextsShouldLink,
  normalizeGroupPhones,
} from "./index";

describe("group texting helpers", () => {
  it("accepts only US/Canada long codes", () => {
    expect(groupTextPhoneE164("(949) 674-0714")).toBe("+19496740714");
    expect(groupTextPhoneE164("+1 949 674 0714")).toBe("+19496740714");
    expect(groupTextPhoneE164("+52 55 1234 5678")).toBeNull();
    expect(groupTextPhoneE164("800-555-1212")).toBeNull(); // toll-free
    expect(groupTextPhoneE164("149-674-0714")).toBeNull();
    expect(groupTextPhoneE164("")).toBeNull();
  });

  it("normalizes members: dedupes, rejects our own lines and bad numbers", () => {
    const r = normalizeGroupPhones(["949-211-2222", "+19492112222", "9496740714", "abc", "714 333 4444"], ["+19496740714"]);
    expect(r.phones).toEqual(["+19492112222", "+17143334444"]);
    expect(r.ownLine).toEqual(["9496740714"]);
    expect(r.invalid).toEqual(["abc"]);
    expect(normalizeGroupPhones("9492112222, 7143334444\n3105556666", []).phones).toHaveLength(3);
  });

  it("finds our line (projected or proxy) and the outside phones", () => {
    const r = classifyGroupParticipants(
      [
        { sid: "MB1", identity: null, address: null, proxyAddress: null, projectedAddress: "+19496740714" },
        { sid: "MB2", identity: null, address: "+19492112222", proxyAddress: null, projectedAddress: null },
        { sid: "MB3", identity: null, address: "+17143334444", proxyAddress: "+19496740714", projectedAddress: null },
        { sid: "MB4", identity: null, address: "+19492112222", proxyAddress: null, projectedAddress: null },
      ],
      ["+19496740714", "+19497365644"],
    );
    expect(r.line).toBe("+19496740714");
    expect(r.externals.map((e) => e.phone)).toEqual(["+19492112222", "+17143334444"]);
  });

  it("links phone-side member changes to the earlier group", () => {
    expect(groupTextsShouldLink(["a", "b", "c"], ["a", "b", "c", "d"])).toBe(true); // someone added
    expect(groupTextsShouldLink(["a", "b", "c"], ["a", "b"])).toBe(true); // someone left
    expect(groupTextsShouldLink(["a", "b"], ["a", "x"])).toBe(true); // 2-person swap: 1 shared
    expect(groupTextsShouldLink(["a", "b", "c"], ["a", "x", "y"])).toBe(false);
    expect(groupTextsShouldLink(["a", "b"], ["x", "y"])).toBe(false);
  });

  it("detects STOP words and builds stable event keys", () => {
    expect(groupTextIsStop(" stop ")).toBe(true);
    expect(groupTextIsStop("Baja")).toBe(true);
    expect(groupTextIsStop("please stop texting the group")).toBe(false);
    const k = groupTextEventKey({ EventType: "onMessageAdded", ConversationSid: "CH1", MessageSid: "IM1" });
    expect(k).toBe("onMessageAdded|CH1|IM1||");
    expect(groupTextEventKey({ EventType: "onMessageAdded", ConversationSid: "CH1", MessageSid: "IM1", RetryCount: "1" })).toBe(k);
  });
});
