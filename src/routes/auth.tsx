import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { verifyEmailOtp } from "@/lib/email-otp.functions";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit.functions";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Pixelabs.in" },
      {
        name: "description",
        content:
          "Sign in to Pixelabs.in to write, comment, and react. Use email & password, a 6-digit email code, or continue with Google or GitHub.",
      },
      { property: "og:title", content: "Sign in — Pixelabs.in" },
      {
        property: "og:description",
        content:
          "Sign in to Pixelabs.in to write, comment, and react. Email, code, Google or GitHub.",
      },
      { property: "og:url", content: "https://web.pixelabs.in/auth" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/auth" }],
  }),
  component: AuthPage,
});

function describeError(err: unknown, step: string): string {
  // M9: stack traces and raw JSON dumps are internal details — only
  // shown in dev builds. Production users see the step and message;
  // the full detail still goes to the browser console via console.error.
  const dev = import.meta.env.DEV;
  const parts = [`Step: ${step}`];
  const error = typeof err === "object" && err !== null ? err : null;
  const getString = (key: "name" | "message" | "stack" | "status" | "code") => {
    const value = error ? Reflect.get(error, key) : undefined;
    return typeof value === "string" ? value : undefined;
  };
  const name = getString("name");
  const message = getString("message");
  const stack = getString("stack");
  if (name) parts.push(`Type: ${name}`);
  if (message) parts.push(`Message: ${message}`);
  if (dev && stack) parts.push(`Stack: ${stack.slice(0, 500)}`);
  if (typeof err === "string") parts.push(`Raw: ${err}`);
  const status = getString("status");
  const code = getString("code");
  if (dev && status) parts.push(`Status: ${status}`);
  if (dev && code) parts.push(`Code: ${code}`);
  if (dev) {
    try {
      const keys = error ? Object.getOwnPropertyNames(error) : undefined;
      parts.push(`JSON: ${JSON.stringify(err, keys).slice(0, 800)}`);
    } catch {
      // Some error objects cannot be serialized; keep the readable fields above.
    }
  }
  return parts.join(" | ");
}

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const verifyEmailOtpFn = useServerFn(verifyEmailOtp);
  const checkRateLimitFn = useServerFn(checkAuthRateLimit);
  const [method, setMethod] = useState<"password" | "otp">("password");
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [debugError, setDebugError] = useState<string | null>(null);

  const [tsToken, setTsToken] = useState<string | null>(null);
  const tsRef = useRef<TurnstileHandle | null>(null);
  function resetTurnstile() {
    setTsToken(null);
    tsRef.current?.reset();
  }
  function requireToken() {
    if (!tsToken) throw new Error("Please complete the bot verification challenge.");
    return tsToken;
  }
  const turnstile = (
    <TurnstileWidget onToken={setTsToken} handleRef={tsRef} className="min-h-[65px]" />
  );

  const [otpStep, setOtpStep] = useState<"email" | "code">("email");
  const [otpCode, setOtpCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    timerRef.current = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [resendIn]);

  const safeRedirectPath = useCallback(() => {
    const target = search.redirect;
    if (!target || !target.startsWith("/") || target.startsWith("//")) return null;
    try {
      const url = new URL(target, window.location.origin);
      if (url.origin !== window.location.origin) return null;
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return null;
    }
  }, [search.redirect]);

  const postLoginDestination = useCallback(
    async (authUser?: User): Promise<string | null> => {
      const requestedPath = safeRedirectPath();
      // When called right after a successful sign-in we already hold the
      // authenticated user — skip the extra getUser() round-trip, because a
      // failed/slow getUser on flaky mobile networks silently cancels the
      // post-login navigation (toast shows, page never moves).
      let user = authUser ?? null;
      if (!user) {
        const { data: userData } = await supabase.auth.getUser();
        user = userData.user;
      }
      // A stale local session that the server no longer recognizes must NOT
      // navigate anywhere — otherwise the sign-in page bounces the visitor
      // off it on every visit until site data is manually cleared.
      if (!user) return null;

      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "admin")
        .maybeSingle();

      if (data) return requestedPath ?? "/admin";
      return requestedPath && !requestedPath.startsWith("/admin") ? requestedPath : "/";
    },
    [safeRedirectPath],
  );

  const navigateAfterSignIn = useCallback(
    async (authUser?: User) => {
      const target = await postLoginDestination(authUser);
      if (target) navigate({ href: target, replace: true });
    },
    [navigate, postLoginDestination],
  );

  useEffect(() => {
    // Validate against the server, not local storage: a stale local
    // session (left behind after a sign-out race) used to pass the old
    // getSession() check and instantly bounce the visitor off the sign-in
    // page — recoverable only by clearing site data. getUser() rejects
    // stale tokens, and we wipe them so the sign-in form shows.
    //
    // BUT: getUser() also returns a null user when the network call itself
    // fails. Blindly signing out there killed perfectly valid sessions —
    // with multiple tabs open (Android reloads background tabs under
    // memory pressure), a background reload of this page silently signed
    // the visitor out everywhere: the default global signOut revokes every
    // session, including other tabs and devices, and it also wiped a fresh
    // recovery session on /reset-password ("Auth session missing!").
    // So: wipe ONLY when the server explicitly rejected the session
    // (401/403), keep it LOCAL, and leave network failures alone.
    let cancelled = false;
    supabase.auth.getUser().then(({ data, error }) => {
      if (cancelled) return;
      if (data.user) {
        void navigateAfterSignIn(data.user);
      } else if (error && (error.status === 401 || error.status === 403)) {
        void supabase.auth.signOut({ scope: "local" }).catch(() => {});
      }
    });
    return () => {
      cancelled = true;
    };
  }, [navigateAfterSignIn]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setDebugError(null);
    try {
      const token = requireToken();
      if (mode === "signup") {
        // Turnstile token is verified solely by Supabase via captchaToken below.
        // Pre-verifying it here would consume the single-use token and cause
        // Supabase's own captcha check to fail with "timeout-or-duplicate".
        const { data: signUpData, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            captchaToken: token,
            emailRedirectTo: `${window.location.origin}${safeRedirectPath() ?? ""}`,
            data: { display_name: name || email.split("@")[0] },
          },
        });
        if (error) throw error;
        toast.success("Welcome! You're signed in.");
        await navigateAfterSignIn(signUpData.session?.user);
      } else if (mode === "forgot") {
        await checkRateLimitFn({ data: { email, action: "reset" } });
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          captchaToken: token,
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Check your email for a reset link.");
        setMode("signin");
      } else {
        // Turnstile token is verified solely by Supabase via captchaToken below.
        const { data: pwData, error } = await supabase.auth.signInWithPassword({
          email,
          password,
          options: { captchaToken: token },
        });
        if (error) throw error;
        await navigateAfterSignIn(pwData.user);
      }
    } catch (err: unknown) {
      const detail = describeError(
        err,
        mode === "signup" ? "signup" : mode === "forgot" ? "forgot" : "signin",
      );
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      resetTurnstile();
      setBusy(false);
    }
  }

  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (!email) return;
    setBusy(true);
    setDebugError(null);
    try {
      const token = requireToken();
      await checkRateLimitFn({ data: { email, action: "otp" } });
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { captchaToken: token, shouldCreateUser: false },
      });
      if (error) throw error;
      toast.success("Code sent. Check your inbox.");
      setOtpStep("code");
      setOtpCode("");
      setResendIn(30);
    } catch (err: unknown) {
      const detail = describeError(err, "sendOtp");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err instanceof Error ? err.message : "Couldn't send code");
    } finally {
      resetTurnstile();
      setBusy(false);
    }
  }

  async function verifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    if (otpCode.length !== 6) return;
    setBusy(true);
    setDebugError(null);
    try {
      // Fail-closed: rate-limit and verify calls are NOT wrapped in a
      // catch-and-continue helper anymore — a "Too many requests" error
      // now stops the flow instead of being silently ignored.
      const session = await verifyEmailOtpFn({
        data: { email, token: otpCode },
      });

      const { data: sessionData, error } = await supabase.auth.setSession(session);
      if (error) throw error;
      toast.success("Signed in.");
      await navigateAfterSignIn(sessionData.session?.user);
    } catch (err: unknown) {
      const detail = describeError(err, "verifyOtp");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err instanceof Error ? err.message : "Invalid or expired code");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setBusy(true);
    setDebugError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        const detail = describeError(error, "google");
        console.error("[AUTH DEBUG]", detail, error);
        setDebugError(detail);
        toast.error(error.message);
        return;
      }
      // supabase.auth.signInWithOAuth redirects the browser to Google.
      // If we get here without error, the redirect is in progress.
    } catch (err: unknown) {
      const detail = describeError(err, "google");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
    } finally {
      setBusy(false);
    }
  }

  async function github() {
    setBusy(true);
    setDebugError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        const detail = describeError(error, "github");
        console.error("[AUTH DEBUG]", detail, error);
        setDebugError(detail);
        toast.error(error.message);
        return;
      }
      // supabase.auth.signInWithOAuth redirects the browser to GitHub.
      // If we get here without error, the redirect is in progress.
    } catch (err: unknown) {
      const detail = describeError(err, "github");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "forgot"
      ? "Reset your password"
      : mode === "signup"
        ? "Create your account"
        : "Welcome back";

  const subtitle =
    mode === "forgot"
      ? "Enter your email and we'll send you a reset link."
      : mode === "signup"
        ? "Join Pixelabs.in and start publishing."
        : "Sign in to write, comment, and react.";

  return (
    <main className="mx-auto flex max-w-md flex-col px-5 py-16">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back
      </Link>
      <div className="mt-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      {debugError && (
        <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900">
          <p className="font-bold mb-1">❗ Login Error Details:</p>
          <pre className="whitespace-pre-wrap break-all font-mono text-[10px]">{debugError}</pre>
          <p className="mt-2 text-[10px] text-red-600">Screenshot this and share with admin.</p>
        </div>
      )}

      {mode === "signin" && (
        <Tabs
          value={method}
          onValueChange={(v) => {
            setMethod(v as "password" | "otp");
            setOtpStep("email");
            setOtpCode("");
          }}
          className="mt-6"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="password">Password</TabsTrigger>
            <TabsTrigger value="otp">Email code</TabsTrigger>
          </TabsList>
          <TabsContent value="password" className="mt-6">
            <PasswordSection
              busy={busy}
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              onSubmit={submit}
              onGoogle={google}
              onGithub={github}
              onForgot={() => setMode("forgot")}
              turnstile={turnstile}
              verified={!!tsToken}
            />
          </TabsContent>
          <TabsContent value="otp" className="mt-6">
            {otpStep === "email" ? (
              <form onSubmit={sendOtp} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="redirectTo">Email</Label>
                  <Input
                    id="otp-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                  <p className="text-xs text-muted-foreground">
                    We'll email you a 6-digit code. Only existing accounts can sign in this way.
                  </p>
                </div>
                {turnstile}
                <Button
                  type="submit"
                  disabled={busy || !email || !tsToken}
                  className="h-11 w-full rounded-full"
                >
                  {busy ? "Sending…" : "Send code"}
                </Button>
              </form>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-5">
                <div className="space-y-2">
                  <Label>Enter the 6-digit code sent to</Label>
                  <p className="text-sm font-medium">{email}</p>
                </div>
                <div className="flex justify-center">
                  <InputOTP maxLength={6} value={otpCode} onChange={setOtpCode} autoFocus>
                    <InputOTPGroup>
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <InputOTPSlot key={i} index={i} className="h-11 w-11 text-base" />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                </div>
                <Button
                  type="submit"
                  disabled={busy || otpCode.length !== 6}
                  className="h-11 w-full rounded-full"
                >
                  {busy ? "Verifying…" : "Verify & sign in"}
                </Button>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep("email");
                      setOtpCode("");
                    }}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Use a different email
                  </button>
                  <button
                    type="button"
                    onClick={() => sendOtp()}
                    disabled={busy || resendIn > 0}
                    className="underline underline-offset-4 hover:text-foreground disabled:cursor-not-allowed disabled:no-underline"
                  >
                    {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                  </button>
                </div>
              </form>
            )}
          </TabsContent>
        </Tabs>
      )}

      {mode !== "signin" && (
        <div className="mt-6">
          <PasswordSection
            busy={busy}
            email={email}
            setEmail={setEmail}
            password={password}
            setPassword={setPassword}
            onSubmit={submit}
            onGoogle={google}
            onGithub={github}
            onForgot={() => setMode("forgot")}
            mode={mode}
            name={name}
            setName={setName}
            turnstile={turnstile}
            verified={!!tsToken}
          />
        </div>
      )}

      <p className="mt-6 text-center text-sm text-muted-foreground">
        {mode === "forgot" ? (
          <button
            type="button"
            onClick={() => setMode("signin")}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Back to sign in
          </button>
        ) : (
          <>
            {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="font-medium text-foreground underline underline-offset-4"
            >
              {mode === "signin" ? "Create an account" : "Sign in"}
            </button>
          </>
        )}
      </p>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        By continuing you agree to our{" "}
        <Link to="/terms" className="underline underline-offset-4 hover:text-foreground">
          Terms
        </Link>{" "}
        and{" "}
        <Link to="/privacy" className="underline underline-offset-4 hover:text-foreground">
          Privacy Policy
        </Link>
        .
      </p>
    </main>
  );
}

interface PasswordSectionProps {
  busy: boolean;
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onGoogle: () => void;
  onGithub: () => void;
  onForgot: () => void;
  mode?: "signin" | "signup" | "forgot";
  name?: string;
  setName?: (v: string) => void;
  turnstile: React.ReactNode;
  verified: boolean;
}

function PasswordSection({
  busy,
  email,
  setEmail,
  password,
  setPassword,
  onSubmit,
  onGoogle,
  onGithub,
  onForgot,
  mode = "signin",
  name = "",
  setName,
  turnstile,
  verified,
}: PasswordSectionProps) {
  return (
    <>
      {mode !== "forgot" && (
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onGoogle}
            disabled={busy}
            className="h-11 w-full gap-2 rounded-full"
          >
            <GoogleIcon /> Continue with Google
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={onGithub}
            disabled={busy}
            className="mt-2 h-11 w-full gap-2 rounded-full"
          >
            <GitHubIcon /> Continue with GitHub
          </Button>

          <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        {mode === "signup" && setName && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Display name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Writer"
            />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        {mode !== "forgot" && (
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
        )}
        {mode === "forgot" && (
          <p className="text-xs text-muted-foreground">We'll send a reset link to this email.</p>
        )}
        {turnstile}
        <Button type="submit" disabled={busy || !verified} className="h-11 w-full rounded-full">
          {busy
            ? "Signing in…"
            : mode === "signup"
              ? "Create account"
              : mode === "forgot"
                ? "Send reset link"
                : "Sign in"}
        </Button>
        {mode === "signin" && (
          <button
            type="button"
            onClick={onForgot}
            className="w-full text-center text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            Forgot password?
          </button>
        )}
      </form>
    </>
  );
}

function GitHubIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.051 0 5.81 1.154 7.914 3.046l5.657-5.657C34.507 7.041 29.557 5 24 5 13.507 5 5 13.507 5 24s8.507 19 19 19c10.493 0 18.5-8.502 18.5-19 0-1.242-.132-2.453-.389-3.617z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.051 0 5.81 1.154 7.914 3.046l5.657-5.657C34.507 7.041 29.557 5 24 5 16.319 5 9.736 9.898 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 43.5c5 0 9.6-1.9 13.1-5l-6.1-5c-2 1.4-4.4 2.2-7 2.2-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.6 39.1 16.2 43.5 24 43.5z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.1 5c-.4.4 6.7-4.9 6.7-14.5 0-1.2-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}
