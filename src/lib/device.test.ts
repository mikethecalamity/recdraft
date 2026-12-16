import { describe, expect, it } from "vitest";
import { clientFromHeaders, describeDevice } from "./device";

const headers = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

describe("describeDevice", () => {
  it("an iPhone from the user agent alone", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
    expect(describeDevice(ua)).toBe("Safari 27.2 on iOS 18.7 · phone");
  });

  it("an Android phone with browser hints and screen size", () => {
    const ua = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36";
    const client = clientFromHeaders(
      headers({
        "sec-ch-ua-platform": '"Android"',
        "sec-ch-ua-platform-version": '"16.0.0"',
        "sec-ch-ua-model": '"Pixel 9"',
        "sec-ch-ua-mobile": "?1",
        "sec-ch-ua-full-version-list": '"Not)A;Brand";v="99.0.0.0", "Google Chrome";v="159.0.7400.12", "Chromium";v="159.0.7400.12"',
      }),
      "412x915@2.6|1",
    );
    expect(describeDevice(ua, client)).toBe("Chrome 159 on Android 16 · Pixel 9 · phone · 412×915");
  });

  it("Windows 11 with Edge", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0";
    const client = clientFromHeaders(
      headers({ "sec-ch-ua-platform": '"Windows"', "sec-ch-ua-platform-version": '"15.0.0"' }),
      "1920x1080@1|0",
    );
    expect(describeDevice(ua, client)).toBe("Edge 158 on Windows 11 · 1920×1080");
  });

  it("smart TVs", () => {
    expect(
      describeDevice(
        "Mozilla/5.0 (SMART-TV; LINUX; Tizen 8.0) AppleWebKit/537.36 (KHTML, like Gecko) 120.0.6099.5/8.0 TV Safari/537.36 SamsungBrowser/7.0",
      ),
    ).toBe("Samsung Internet 7 on Tizen · TV");
    expect(
      describeDevice(
        "Mozilla/5.0 (Linux; Android 9; AFTKA Build/PS7633) AppleWebKit/537.36 (KHTML, like Gecko) Silk/131.3.1 Safari/537.36",
      ),
    ).toBe("Silk 131 on Android 9 · AFTKA · TV");
  });

  it("nothing known", () => {
    expect(describeDevice(null)).toBeNull();
  });
});
