import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { InferResponseType } from "hono/client";
import { ApiError, client, postJson, readJson } from "./api";

export type SessionUser = NonNullable<
  InferResponseType<typeof client.auth.session.$get>["data"]
>["user"];

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async () => (await readJson(client.auth.session.$get())).data?.user ?? null,
  // Checked again at most every 5 minutes while moving between pages. Each check also
  // renews the 7-day session on the server.
  staleTime: 5 * 60 * 1000,
});

export const isStaff = (user: SessionUser) => user.role === "owner" || user.role === "admin";

// Where each kind of user starts after signing in.
export const homeFor = (user: SessionUser) => (isStaff(user) ? "/admin/clients" : "/");

// Same-site paths only, so a crafted sign-in link cannot send someone to another website.
export function safeRedirect(path: string | undefined) {
  if (!path?.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return undefined;
  return path;
}

// Back to the page that asked for sign-in, if this kind of user may see it; otherwise home.
export function destinationAfterSignIn(user: SessionUser, requested: string | undefined) {
  const path = safeRedirect(requested);
  const isAdminPath = path?.startsWith("/admin/") ?? false;
  if (path && isAdminPath === isStaff(user)) return path;
  return homeFor(user);
}

const EMAIL_HINT = "Enter an email address like name@example.com.";

// Better Auth's messages are short and technical. Say what happened and what to do.
function friendlier(error: unknown) {
  if (!(error instanceof ApiError)) return error;
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return new ApiError(error.status, error.code, "Email or password is incorrect.");
    case "INVALID_EMAIL":
    case "VALIDATION_ERROR":
      return new ApiError(error.status, error.code, "Some fields need attention.", {
        email: [EMAIL_HINT],
      });
    case "INVALID_TOKEN":
      return new ApiError(error.status, error.code, "This reset link has expired or was used.");
    case "PASSWORD_TOO_SHORT":
      return new ApiError(error.status, error.code, "Some fields need attention.", {
        newPassword: ["Use at least 12 characters."],
      });
    default:
      return error;
  }
}

async function postAuth(path: string, body: unknown) {
  try {
    await postJson(`/api/v1/auth${path}`, body);
  } catch (error) {
    throw friendlier(error);
  }
}

export const signIn = (email: string, password: string) =>
  postAuth("/sign-in/email", { email, password });

export const signOut = () => postAuth("/sign-out", {});

// redirectTo is the web page the emailed link ends on, such as /admin/reset-password.
export const requestPasswordReset = (email: string, resetPage: string) =>
  postAuth("/request-password-reset", {
    email,
    redirectTo: `${window.location.origin}${resetPage}`,
  });

export const resetPassword = (token: string, newPassword: string) =>
  postAuth("/reset-password", { token, newPassword });

type GuardInput = { context: { queryClient: QueryClient }; location: { href: string } };

// beforeLoad for staff pages.
export async function requireStaff({ context, location }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery);
  if (!user) throw redirect({ to: "/admin/login", search: { redirect: location.href } });
  if (!isStaff(user)) throw redirect({ to: "/" });
  return { user };
}

// beforeLoad for the client portal.
export async function requireClient({ context, location }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery);
  if (!user) throw redirect({ to: "/login", search: { redirect: location.href } });
  if (isStaff(user)) throw redirect({ to: "/admin/clients" });
  return { user };
}

// beforeLoad for sign-in pages: someone already signed in goes straight home.
// A failed session check still shows the page, so sign-in keeps working.
export async function skipIfSignedIn({ context }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery).catch(() => null);
  if (user) throw redirect({ to: homeFor(user) });
}
