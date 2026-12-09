// Emailed links carry their token after the # (/activate#token=..., /transfer/quote#token=...),
// so it never reaches a server log or a Referer header.
export const tokenFromHash = (hash: string) =>
  new URLSearchParams(hash.replace(/^#/, "")).get("token");
