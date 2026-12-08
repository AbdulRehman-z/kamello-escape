export const hashToken = (token: string) =>
  new Bun.CryptoHasher("sha256").update(token).digest("hex");

// 32 random bytes, URL-safe. Store only the hash; the token goes in the link.
export function newToken() {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  return { token, hash: hashToken(token) };
}
