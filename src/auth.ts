import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { isEmailAllowed } from "@/lib/allowed-users";
import { isPasswordAuthEnabled } from "@/lib/app-env";
import { authenticateWithSupabasePassword } from "@/lib/supabase-auth";

const providers: NextAuthOptions["providers"] = [
  Google({
    clientId: process.env.GOOGLE_CLIENT_ID || "dummy-google-client-id",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "dummy-google-client-secret",
    authorization: {
      params: {
        prompt: "consent",
        access_type: "offline",
        response_type: "code",
      },
    },
  }),
];

if (isPasswordAuthEnabled()) {
  providers.push(
    CredentialsProvider({
      id: "credentials",
      name: "Supabase Staging Credentials",
      credentials: {
        identifier: { label: "Username atau Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!isPasswordAuthEnabled()) {
          return null;
        }

        const identifier = credentials?.identifier?.trim() ?? "";
        const password = credentials?.password ?? "";

        const user = await authenticateWithSupabasePassword(identifier, password);
        return {
          id: user.id,
          email: user.email,
          name: user.name,
        };
      },
    }),
  );
}

const nextAuthUrl = process.env.NEXTAUTH_URL || process.env.AUTH_URL || "";
const useSecureCookies = nextAuthUrl.startsWith("https://");

export const authOptions: NextAuthOptions = {
  secret:
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    "serene-diary-default-auth-secret-do-not-use-in-real-production",
  useSecureCookies,
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  session: {
    strategy: "jwt",
  },
  providers,
  callbacks: {
    async signIn({ user, profile, account }) {
      if (account?.provider === "credentials" && !isPasswordAuthEnabled()) {
        return "/sign-in?error=PasswordAuthDisabled";
      }

      const email = user.email?.toLowerCase() ?? profile?.email?.toLowerCase();

      if (!email) {
        return "/sign-in?error=MissingEmail";
      }

      return true;
    },
    async jwt({ token, user, profile, account }) {
      const email =
        user?.email?.toLowerCase() ??
        (typeof token.email === "string" ? token.email.toLowerCase() : undefined) ??
        (typeof profile?.email === "string" ? profile.email.toLowerCase() : undefined);

      if (account?.provider) {
        token.authProvider = account.provider;
      }

      if (email) {
        token.email = email;
        token.isAllowed = await isEmailAllowed(email);
      } else {
        token.isAllowed = false;
      }

      return token;
    },
    async session({ session, token }) {
      session.user = {
        ...session.user,
        email: typeof token.email === "string" ? token.email : session.user?.email,
      };
      return session;
    },
  },
};
