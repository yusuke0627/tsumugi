import { describe, expect, it } from "vitest";
import {
  hostPermissionForOrigin,
  parsePhoneOrigin,
  parsePhoneToken,
  readPhoneSettings,
} from "../src/phone-settings.ts";

describe("parsePhoneOrigin", () => {
  it("keeps an http LAN origin and drops the path", () => {
    expect(parsePhoneOrigin("http://192.168.1.20:17322/v1/translate")).toBe("http://192.168.1.20:17322");
  });

  it("rejects credentials in the URL", () => {
    expect(parsePhoneOrigin("http://user:secret@192.168.1.20:17322")).toBeUndefined();
  });

  it("rejects a non-http origin", () => {
    expect(parsePhoneOrigin("ftp://192.168.1.20:17322")).toBeUndefined();
  });
});

describe("parsePhoneToken", () => {
  it("rejects a short token", () => {
    expect(parsePhoneToken("short")).toBeUndefined();
  });

  it("accepts a token of at least 16 characters", () => {
    expect(parsePhoneToken("  phone-translate-token  ")).toBe("phone-translate-token");
  });
});

describe("readPhoneSettings", () => {
  it("returns settings only when origin and token are both valid", () => {
    expect(
      readPhoneSettings({
        phoneTranslateOrigin: "http://192.168.1.20:17322",
        phoneTranslateToken: "phone-translate-token",
      }),
    ).toEqual({
      origin: "http://192.168.1.20:17322",
      token: "phone-translate-token",
    });
    expect(readPhoneSettings({ phoneTranslateOrigin: "http://192.168.1.20:17322" })).toBeUndefined();
  });
});

describe("hostPermissionForOrigin", () => {
  it("asks for the saved origin only", () => {
    expect(hostPermissionForOrigin("http://192.168.1.20:17322")).toBe("http://192.168.1.20:17322/*");
  });
});
