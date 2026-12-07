import type { Role } from "../db/schema";

export type SessionUser = { id: string; email: string; name: string; role: Role };

// Routes anyone can call (auth, activation). There is no signed-in user here.
export type PublicEnv = { Variables: { requestId: string } };

// Routes behind requireRole(). The middleware sets `user`, so handlers can rely on it.
export type StaffEnv = { Variables: { requestId: string; user: SessionUser } };
