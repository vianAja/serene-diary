"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, UserPlus, LogIn } from "lucide-react";

type AuthTab = "login" | "register";

export function StagingAuthForm() {
  const router = useRouter();
  const [tab, setTab] = useState<AuthTab>("login");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!identifier.trim() || !password) {
      setError("Masukkan username/email dan password Anda.");
      return;
    }

    setLoading(true);
    try {
      const result = await signIn("credentials", {
        identifier: identifier.trim(),
        password,
        redirect: false,
        callbackUrl: "/dashboard",
      });

      if (!result || result.error) {
        setError(
          result?.error && result.error !== "CredentialsSignin"
            ? result.error
            : "Username/email atau password salah.",
        );
        return;
      }

      router.push(result.url || "/dashboard");
      router.refresh();
    } catch {
      setError("Terjadi kesalahan saat menghubungi Supabase Auth. Coba lagi.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError("Username wajib diisi.");
      return;
    }

    if (password.length < 6) {
      setError("Password minimal 6 karakter.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Konfirmasi password tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: trimmedUsername,
          email: email.trim() || undefined,
          fullName: fullName.trim() || undefined,
          password,
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        user?: { email: string; username: string };
      };

      if (!response.ok || !payload.ok) {
        setError(payload.error || "Gagal mendaftarkan akun.");
        return;
      }

      setNotice("Akun berhasil dibuat di Supabase Auth. Masuk ke workspace...");

      const loginResult = await signIn("credentials", {
        identifier: payload.user?.email || trimmedUsername,
        password,
        redirect: false,
        callbackUrl: "/dashboard",
      });

      if (loginResult && !loginResult.error) {
        router.push(loginResult.url || "/dashboard");
        router.refresh();
        return;
      }

      setTab("login");
      setIdentifier(trimmedUsername);
      setNotice("Akun berhasil dibuat. Silakan login dengan username/email dan password Anda.");
    } catch {
      setError("Terjadi kesalahan saat mendaftarkan akun.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 rounded-[14px] border border-outline/70 bg-surface-soft p-1">
        <button
          type="button"
          onClick={() => {
            setTab("login");
            setError(null);
            setNotice(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-[10px] py-2 text-xs font-semibold transition-colors ${
            tab === "login"
              ? "bg-primary text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          <LogIn className="h-3.5 w-3.5" />
          <span>Masuk</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("register");
            setError(null);
            setNotice(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-[10px] py-2 text-xs font-semibold transition-colors ${
            tab === "register"
              ? "bg-primary text-white shadow-sm"
              : "text-muted hover:text-foreground"
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>Daftar Akun</span>
        </button>
      </div>

      {tab === "login" ? (
        <form onSubmit={handleLogin} className="space-y-3.5">
          <div>
            <label
              htmlFor="stg-identifier"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
            >
              Username atau Email
            </label>
            <input
              id="stg-identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="najwanoctavian atau email@domain.com"
              className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-primary"
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="stg-password"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
            >
              Password
            </label>
            <input
              id="stg-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Masukkan password"
              className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-primary"
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-primary/90 disabled:cursor-wait disabled:opacity-75"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Memverifikasi Supabase Auth...</span>
              </>
            ) : (
              <>
                <KeyRound className="h-4 w-4" />
                <span>Masuk dengan Password</span>
              </>
            )}
          </button>
        </form>
      ) : (
        <form onSubmit={handleRegister} className="space-y-3">
          <div>
            <label
              htmlFor="stg-reg-username"
              className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
            >
              Username *
            </label>
            <input
              id="stg-reg-username"
              name="username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="contoh: vian_stg"
              className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="stg-reg-email"
              className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
            >
              Email (Opsional)
            </label>
            <input
              id="stg-reg-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Kosongkan untuk mapping otomatis username"
              className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              disabled={loading}
            />
          </div>

          <div>
            <label
              htmlFor="stg-reg-fullname"
              className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
            >
              Nama Tampilan (Opsional)
            </label>
            <input
              id="stg-reg-fullname"
              name="fullName"
              type="text"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Nama lengkap"
              className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              disabled={loading}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="stg-reg-password"
                className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
              >
                Password *
              </label>
              <input
                id="stg-reg-password"
                name="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Min. 6 karakter"
                className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
                disabled={loading}
              />
            </div>

            <div>
              <label
                htmlFor="stg-reg-confirm"
                className="mb-1 block text-xs font-semibold uppercase tracking-[0.14em] text-muted"
              >
                Konfirmasi *
              </label>
              <input
                id="stg-reg-confirm"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                placeholder="Ulangi password"
                className="w-full rounded-[12px] border border-outline bg-white px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
                disabled={loading}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-[12px] bg-primary px-4 py-3 text-sm font-semibold text-white transition-all hover:bg-primary/90 disabled:cursor-wait disabled:opacity-75"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Mendaftarkan akun...</span>
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                <span>Daftar & Masuk</span>
              </>
            )}
          </button>
        </form>
      )}

      {error ? (
        <div
          role="alert"
          className="rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {error}
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-[12px] border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          {notice}
        </div>
      ) : null}
    </div>
  );
}
