import { getServerSession } from "next-auth";
import { unstable_rethrow } from "next/navigation";
import { authOptions } from "@/auth";
import { isEmailAllowed } from "@/lib/allowed-users";
import { getAppEnv, isPasswordAuthEnabled } from "@/lib/app-env";

export type ViewerProfile = {
  name: string;
  email: string;
  initials: string;
  authLabel: string;
  authDescription: string;
  avatarUrl: string | null;
  signedIn: boolean;
};

function getInitials(name: string) {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "SD"
  );
}

export async function getViewerProfile(): Promise<ViewerProfile> {
  let session = null;
  try {
    session = await getServerSession(authOptions);
  } catch (error) {
    unstable_rethrow(error);
    console.error("Failed to retrieve session in getViewerProfile:", error);
  }

  const appEnv = getAppEnv();
  const passwordEnabled = isPasswordAuthEnabled();

  if (!session?.user) {
    return {
      name: "Guest User",
      email: "Not signed in",
      initials: "GU",
      authLabel: "Signed out",
      authDescription: passwordEnabled
        ? "Sign in via Supabase Username/Email + Password or Google SSO (STG)."
        : "Access becomes available after a successful Google SSO sign-in.",
      avatarUrl: null,
      signedIn: false,
    };
  }

  const displayName = session.user.name || session.user.email || "Authenticated User";
  const email = session.user.email || "Email unavailable";
  const allowed = email === "Email unavailable" ? false : await isEmailAllowed(email);

  return {
    name: displayName,
    email,
    initials: getInitials(displayName),
    authLabel: passwordEnabled
      ? `Supabase Auth / SSO (${appEnv.toUpperCase()})`
      : "Google SSO (PROD)",
    authDescription: allowed
      ? "Access granted through the approved Supabase allowlist."
      : "This email is not included in the approved allowlist.",
    avatarUrl: session.user.image ?? null,
    signedIn: true,
  };
}
