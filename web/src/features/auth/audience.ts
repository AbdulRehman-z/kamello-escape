// Staff and clients use the same sign-in system, with their own pages and wording.
export type Audience = "staff" | "client";

export const authPaths = {
  staff: {
    signIn: "/admin/login",
    forgotPassword: "/admin/forgot-password",
    resetPassword: "/admin/reset-password",
  },
  client: {
    signIn: "/login",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
  },
} as const;
