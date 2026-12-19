import Image from "next/image";
import { BookOpenText, ShieldCheck, Sparkles } from "lucide-react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import { StagingAuthForm } from "@/components/staging-auth-form";
import {
  getAppEnv,
  isGoogleAuthConfigured,
  isPasswordAuthEnabled,
} from "@/lib/app-env";

type SignInPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getErrorMessage(error: string | undefined) {
  switch (error) {
    case "AccessDenied":
      return "Akses ditolak. Akun Anda belum terdaftar pada allowlist workspace.";
    case "MissingEmail":
      return "Akun Google tidak mengembalikan alamat email yang valid.";
    case "EmailNotVerified":
      return "Email pada akun Google Anda belum terverifikasi.";
    case "PasswordAuthDisabled":
      return "Login username/password tidak tersedia di mode production. Gunakan Google SSO.";
    case "OAuthSignin":
      return "Gagal memulai proses login Google SSO. Periksa konfigurasi OAuth dan coba lagi.";
    case "OAuthCallback":
      return "Verifikasi callback Google SSO gagal. Periksa GOOGLE_CLIENT_SECRET, Authorized Redirect URI, dan cookie browser.";
    case "OAuthCreateAccount":
      return "Gagal membuat sesi akun dari Google SSO.";
    case "OAuthAccountNotLinked":
      return "Akun Google ini belum tertaut dengan metode autentikasi yang digunakan sebelumnya.";
    case "Callback":
      return "Terjadi kendala saat memproses callback Google SSO (atau izin akses dibatalkan).";
    case "Configuration":
      return "Konfigurasi autentikasi server belum lengkap (periksa AUTH_SECRET / NEXTAUTH_SECRET dan kredensial Google).";
    case "GoogleNotConfigured":
      return "Google SSO belum dikonfigurasi. Atur GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET.";
    case "SessionRequired":
      return "Sesi Anda diperlukan untuk mengakses halaman tersebut. Silakan login kembali.";
    case undefined:
    case "":
      return null;
    default:
      return `Autentikasi gagal (${error}). Silakan coba lagi.`;
  }
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const error =
    typeof resolvedSearchParams.error === "string"
      ? resolvedSearchParams.error
      : undefined;
  const errorMessage = getErrorMessage(error);

  const appEnv = getAppEnv();
  const passwordEnabled = isPasswordAuthEnabled();
  const googleConfigured = isGoogleAuthConfigured();

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="flex w-full max-w-[460px] flex-col items-center">
        <div className="mb-7 text-center">
          <div className="mb-2 flex items-center justify-center gap-2">
            <BookOpenText className="h-8 w-8 text-primary" />
            <span className="text-2xl font-extrabold tracking-tight text-primary">
              SereneDiary
            </span>
          </div>
          <p className="text-sm text-muted">Stay mindful today</p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-outline bg-surface px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>
              {passwordEnabled
                ? `Environment: ${appEnv.toUpperCase()} • Password & Google SSO`
                : `Environment: ${appEnv.toUpperCase()} • Google SSO Only`}
            </span>
          </div>
        </div>

        <section className="surface-card w-full rounded-[22px] p-6 sm:p-8">
          <header className="mb-6">
            <h1 className="text-[22px] font-semibold text-foreground">
              Welcome back
            </h1>
            <p className="mt-1.5 text-sm text-muted">
              {passwordEnabled
                ? "Masuk menggunakan Username / Email + Password (Supabase Auth) atau Google SSO."
                : "Masuk dengan aman menggunakan akun Google SSO untuk melanjutkan."}
            </p>
          </header>

          <div className="space-y-5">
            {passwordEnabled ? (
              <>
                <StagingAuthForm />

                <div className="relative flex items-center justify-center py-1">
                  <div className="h-px w-full bg-outline/60" />
                  <span className="absolute bg-surface px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                    Atau SSO
                  </span>
                </div>

                <GoogleSignInButton
                  label={
                    googleConfigured
                      ? "Continue with Google"
                      : "Google SSO (Belum Dikonfigurasi)"
                  }
                  disabled={!googleConfigured}
                  className="rounded-[12px] border-outline/80 py-3.5 text-sm font-medium"
                />
              </>
            ) : (
              <>
                <GoogleSignInButton
                  label={
                    googleConfigured
                      ? "Continue with Google"
                      : "Google SSO (Belum Dikonfigurasi)"
                  }
                  disabled={!googleConfigured}
                  className="rounded-[12px] border-outline/80 py-4 text-base font-medium"
                />

                <div className="relative flex items-center justify-center">
                  <div className="h-px w-full bg-outline/50" />
                  <span className="absolute bg-surface px-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                    SSO Only
                  </span>
                </div>

                <p className="text-sm leading-6 text-muted">
                  Mode production hanya mengizinkan autentikasi melalui Google SSO dengan allowlist akun terverifikasi.
                </p>
              </>
            )}

            {!googleConfigured ? (
              <div className="rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
                Kredensial Google SSO belum aktif pada environment ini. Isi{" "}
                <code className="font-semibold">GOOGLE_CLIENT_ID</code> dan{" "}
                <code className="font-semibold">GOOGLE_CLIENT_SECRET</code>{" "}
                lalu restart server.
              </div>
            ) : null}

            {errorMessage ? (
              <div className="rounded-[14px] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {errorMessage}
              </div>
            ) : null}
          </div>
        </section>

        <div className="mt-8 hidden flex-col items-center gap-4 opacity-70 md:flex">
          <div className="flex gap-6 text-primary-soft">
            <Sparkles className="h-5 w-5" />
            <ShieldCheck className="h-5 w-5" />
            <BookOpenText className="h-5 w-5" />
          </div>
          <div className="relative h-40 w-60 overflow-hidden rounded-[18px] bg-surface-soft">
            <Image
              alt="Mindful nature visual"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuAw-7xrS00HQwoCkDOiXxwi7MkNbqv2FI7gs-d6LsmjQWB0tcIAcj6LZaQKptMfUPBOmygBe57gfItIOWWMLG1NVBTQtJyC4II-TyeAbmZ_ymnXOSUibnBEm6EgXjnAGepZeggOReGTvnQrG8ynTnK5aFHKvZf3dswnm3drtFTONMUQFKWqbIrPRqrXpN_V9F9EQhRfVb8PvRkbB5Akb-haypgicQskuAxmxo4QDA01WOx2KPCfLIYUEcN_N11CGRTi73c3gZThkHfn"
              fill
              sizes="240px"
              className="object-cover opacity-45 grayscale"
            />
          </div>
        </div>
      </div>
    </main>
  );
}
