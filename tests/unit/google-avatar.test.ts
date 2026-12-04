import { describe, expect, it } from "vitest";
import { googleAvatar } from "@/lib/server/auth";

describe("googleAvatar", () => {
  it("пропускає https-адресу googleusercontent", () => {
    expect(googleAvatar("https://lh3.googleusercontent.com/a/abc=s96-c")).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
  });

  it.each([null, "", "not a url", "http://lh3.googleusercontent.com/a/x", "https://evil.example.com/a.png", "https://googleusercontent.com.evil.test/a.png", "javascript:alert(1)"])(
    "відкидає %s",
    (value) => {
      expect(googleAvatar(value)).toBeNull();
    },
  );
});
