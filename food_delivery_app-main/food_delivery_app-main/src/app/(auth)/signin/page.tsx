"use client";

import { useEffect, useState, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { AuthNavLink } from "@/components/auth/auth-nav-link";
import { useRouter, useSearchParams } from "next/navigation";
import { loginUser } from "@/lib/client-auth";
import { setAuthToken } from "@/lib/auth-helpers";
import { API_BASE_URL } from "@/services/api";
import { usePasswordToggle } from "@/hooks/ui-hooks";
import { useTranslations } from "@/lib/i18n";
import { useToast } from "@/contexts/toast-context";
import GoogleAuthButton from "@/components/ui/google-auth-button";
import { PasswordStrength } from "@/components/ui/password-strength";
import { useAuthValidation, useAccountLockout } from "@/hooks/auth-hooks";
import { AccountLockoutPopup } from "@/components/ui/account-lockout-popup";

function SigninContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, isLoading: i18nLoading } = useTranslations();
  const { showToast } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [twoFa, setTwoFa] = useState<{ challengeToken: string; email: string } | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const reason = searchParams.get("reason");
    if (reason !== "auth_required") return;

    const key = "toast_once:signin:auth_required";
    if (sessionStorage.getItem(key) === "1") return;
    sessionStorage.setItem(key, "1");

    showToast("Please sign in to use the AI Health assistant.", "warning", 5000);
  }, [searchParams, showToast]);

  const passwordToggle = usePasswordToggle();

  const { validateSigninForm } = useAuthValidation();

  const { isLocked, remainingSeconds, recordFailedAttempt, resetFailedAttempts } = useAccountLockout();

  const clearForm = () => {
    setUsername("");
    setPassword("");
  };

  const handleSubmit = async () => {
    if (i18nLoading) {
      return;
    }

    if (isLocked) {
      return;
    }

    if (!validateSigninForm(username, password, setUsername, setPassword)) {
      return;
    }

    try {
      setIsLoading(true);

      const result = await loginUser({
        username,
        password,
      });

      if (!result.success) {
        if (result.error?.status === 403) {
          showToast(result.error.message || t("signin.errors.loginFailed"), "error");
          return;
        }

        recordFailedAttempt();

        showToast(result.error?.message || t("signin.errors.loginFailed"), "error");
        setPassword("");
        return;
        
      }

      resetFailedAttempts();

      // Two-factor authentication is on (Settings → Privacy & Security): ask for the emailed code
      if (result.data?.requires2fa && result.data.challengeToken) {
        setTwoFa({ challengeToken: result.data.challengeToken, email: result.data.email || "" });
        setCode("");
        setCodeError(null);
        return;
      }

      finishLogin(result.data);
    } catch (err) {
      console.error("Failed to sign in:", err);
      recordFailedAttempt();
      showToast(t("signin.errors.unexpectedError"), "error");
      clearForm();
    } finally {
      setIsLoading(false);
    }
  };

  const verifyTwoFa = async () => {
    if (!twoFa) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setCodeError("Enter the 6-digit code from the email");
      return;
    }
    setIsLoading(true);
    setCodeError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login/verify-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ challengeToken: twoFa.challengeToken, code: code.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          // Challenge expired: start over
          setTwoFa(null);
          setPassword("");
        }
        setCodeError(body?.message || "Invalid or expired code");
        return;
      }
      finishLogin(body);
    } catch {
      setCodeError("Could not reach the server. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const resendTwoFa = async () => {
    if (!twoFa) return;
    setCodeError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/auth/login/resend-2fa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ challengeToken: twoFa.challengeToken }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setCodeError(body?.message || "Could not resend the code");
      else showToast("A new code was sent to your email", "success");
    } catch {
      setCodeError("Could not reach the server. Please try again.");
    }
  };

  function finishLogin(data: any) {
    try {
      setAuthToken(data.accessToken);
      if (typeof window !== "undefined" && data?.user?.id) {
        localStorage.setItem("user_id", data.user.id);
      }

      const role = (data?.user?.role || "").toString().toLowerCase();
      // Return to the page that sent the user here (?next=/path), if it belongs to their area.
      // Only same-site paths are accepted ("/x", not "//evil.com").
      const next = searchParams.get("next") || "";
      const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "";
      const inArea = (prefix: string) => safeNext === prefix || safeNext.startsWith(`${prefix}/`);
      if (role === "enterprise") {
        router.replace(inArea("/enterprise") ? safeNext : "/enterprise/dashboard");
      } else if (role === "admin") {
        router.replace(inArea("/admin") ? safeNext : "/admin/dashboard");
      } else {
        router.replace(safeNext && !inArea("/admin") && !inArea("/enterprise") ? safeNext : "/");
      }
    } catch (err) {
      console.error("Failed to finish sign in:", err);
      showToast(t("signin.errors.unexpectedError"), "error");
    }
  }

  if (i18nLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center bg-blue-100">
        <div className="text-center">
          <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-red-500 border-t-transparent"></div>
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  if (twoFa) {
    return (
      <div className="w-full">
        <h1 className="mb-2 text-center text-lg font-bold text-black sm:text-2xl">Two-step verification</h1>
        <p className="mb-5 text-center text-sm text-gray-600">
          We sent a 6-digit code to <span className="font-semibold text-gray-900">{twoFa.email}</span>. Enter it to finish signing in.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyTwoFa();
          }}
          className="space-y-3"
        >
          <label htmlFor="twofa-code" className="block text-sm font-medium text-gray-800">Verification code</label>
          <Input
            id="twofa-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            aria-invalid={!!codeError}
            aria-describedby={codeError ? "twofa-error" : undefined}
            className="text-center text-2xl tracking-[0.5em]"
          />
          {codeError ? <p id="twofa-error" className="text-sm text-red-600">{codeError}</p> : null}
          <Button type="submit" disabled={isLoading || code.length !== 6} className="w-full bg-orange-500 text-white hover:bg-orange-600">
            {isLoading ? "Verifying…" : "Verify and sign in"}
          </Button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" onClick={() => void resendTwoFa()} className="font-semibold text-orange-600 hover:underline">
              Resend code
            </button>
            <button
              type="button"
              onClick={() => {
                setTwoFa(null);
                setPassword("");
              }}
              className="text-gray-600 hover:underline"
            >
              Use another account
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="relative min-h-0 w-full">
      <AccountLockoutPopup isOpen={isLocked} remainingSeconds={remainingSeconds} />

      {isLocked ? (
        <div
          className="pointer-events-none fixed inset-0 z-40 bg-black/25 motion-safe:transition-opacity motion-safe:duration-300"
          aria-hidden
        />
      ) : null}

      <div
        className={
          isLocked
            ? "pointer-events-none select-none opacity-55 motion-safe:transition-opacity motion-safe:duration-300"
            : "motion-safe:transition-opacity motion-safe:duration-200"
        }
      >
        <h1 className="mb-2 text-center text-lg font-bold text-black sm:mb-3 sm:text-2xl lg:text-3xl">{t("signin.title")}</h1>

        <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="space-y-2 sm:space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700 sm:text-sm">{t("common.username")}</label>
            <Input
              type="text"
              placeholder={t("common.usernamePlaceholder")}
              value={username}
              disabled={isLocked}
              onChange={(e) => {
                const value = e.target.value;

                setUsername(value);

                if (value.length >= 30) {
                  const message = t("signin.errors.usernameTooLong");
                  e.target.setCustomValidity(message);
                  if (value.length === 30) {
                    setTimeout(() => {
                      e.target.reportValidity();
                    }, 0);
                  }
                } else {
                  e.target.setCustomValidity("");
                }
              }}
              onInvalid={(e) => {
                if (username.length >= 30) {
                  const message = t("signin.errors.usernameTooLong");
                  e.currentTarget.setCustomValidity(message);
                } else {
                  const message = t("signin.errors.usernameRequired");
                  e.currentTarget.setCustomValidity(message);
                }
              }}
              maxLength={30}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm shadow-sm transition-all focus:ring-2 focus:ring-red-500 sm:h-11 sm:px-4 sm:text-base"
              required
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700 sm:text-sm">{t("common.password")}</label>
            <div className="relative">
              <Input
                type={passwordToggle.showPassword ? "text" : "password"}
                placeholder={t("common.passwordPlaceholder")}
                value={password}
                disabled={isLocked}
                onChange={(e) => {
                  setPassword(e.target.value);
                  e.target.setCustomValidity("");
                }}
                onInvalid={(e) => {
                  const message = t("signin.errors.passwordRequired");
                  e.currentTarget.setCustomValidity(message);
                }}
                className="h-10 w-full rounded-lg border border-gray-200 bg-white py-2 pr-10 pl-3 text-sm shadow-sm transition-all focus:ring-2 focus:ring-red-500 sm:h-11 sm:pr-12 sm:pl-4 sm:text-base"
                required
              />
              <button
                type="button"
                onClick={passwordToggle.togglePasswordVisibility}
                className="absolute right-2 top-1/2 -translate-y-1/2 transform text-gray-500 sm:right-3 hover:text-gray-700"
              >
                {passwordToggle.showPassword ? (
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                  </svg>
                )}
              </button>
            </div>

            <PasswordStrength password={password} compact className="mt-2" />
          </div>

          <div className="text-right">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-red-500 transition-colors duration-200 ease-out hover:text-red-600 sm:text-sm"
            >
              {t("signin.forgotPassword")}
            </Link>
          </div>

          <div className="space-y-1.5 sm:space-y-2">
            <Button
              type="submit"
              className="flex h-10 w-full items-center justify-center rounded-lg bg-red-500 text-sm font-medium text-white transition-all hover:bg-red-600 sm:h-11 sm:text-base"
              disabled={isLoading || isLocked}
            >
              {isLoading ? (
                <div className="flex items-center justify-center">
                  <div className="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent"></div>
                  {t("signin.signingIn")}
                </div>
              ) : (
                t("signin.signInButton")
              )}
            </Button>

            {!isLocked && <GoogleAuthButton onError={(errorMessage) => showToast(errorMessage, "error")} />}
          </div>
        </form>

        <div className="mt-2 space-y-2 text-center sm:mt-3">
          <p className="text-xs text-gray-600 sm:text-sm">
            {t("signin.dontHaveAccount")}{" "}
            <AuthNavLink
              href="/signup"
              className="font-medium text-red-500 transition-colors duration-200 ease-out hover:text-red-600"
            >
              {t("common.signUp")}
            </AuthNavLink>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function SigninPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <SigninContent />
    </Suspense>
  );
}
