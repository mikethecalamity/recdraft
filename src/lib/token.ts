import { randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A hard-to-guess link code of letters and numbers only (no dashes or underscores): 24 characters ≈ 143 bits */
export function newToken(length = 24): string {
  let out = "";
  while (out.length < length) {
    for (const b of randomBytes(length * 2)) {
      // 248 = 4 × 62: skip higher bytes so every character is equally likely
      if (b < 248 && out.length < length) out += ALPHABET[b % 62];
    }
  }
  return out;
}
