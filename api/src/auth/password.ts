// Bun.password uses Argon2id by default; set it explicitly so a default change cannot weaken it.
export const hashPassword = (password: string) =>
  Bun.password.hash(password, { algorithm: "argon2id" });

export const verifyPassword = ({ hash, password }: { hash: string; password: string }) =>
  Bun.password.verify(password, hash);
