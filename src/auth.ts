import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { isEmailAllowed } from "@/lib/allowed-users";
import { isPasswordAuthEnabled } from "@/lib/app-env";
import {
  createAuthCallbacks,
  resolveAuthSecret,
  resolveGoogleCredentials,
  resolveUseSecureCookies,
  verifyLocalDevStagingCredentials,
} from "@/lib/auth-config";
import { authenticateWithSupabasePassword } from "@/lib/supabase-auth";

const googleCredentials = resolveGoogleCredentials();

const providers: NextAuthOptions["providers"] = [
  Google({
    clientId: googleCredentials.clientId,
    clientSecret: googleCredentials.clientSecret,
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
      async authorize(credentials, req) {
        if (!isPasswordAuthEnabled()) {
          return null;
        }

        const identifier = credentials?.identifier?.trim() ?? "";
        const password = credentials?.password ?? "";

        const rawHost = req?.headers?.host;
        const hostHeader = Array.isArray(rawHost)
          ? rawHost[0]
          : typeof rawHost === "string"
            ? rawHost
            : undefined;

        const localUser = verifyLocalDevStagingCredentials({
          identifier,
          password,
          hostHeader,
        });
        if (localUser) {
          return localUser;
        }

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

const useSecureCookies = resolveUseSecureCookies();
const resolvedAuthSecret = resolveAuthSecret();

export const authOptions: NextAuthOptions = {
  secret: resolvedAuthSecret,
  useSecureCookies,
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  session: {
    strategy: "jwt",
  },
  providers,
  callbacks: createAuthCallbacks({
    isEmailAllowed,
    isPasswordAuthEnabled,
  }),
};
