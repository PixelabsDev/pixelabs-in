import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { verifyEmailOtp } from "@/lib/email-otp.functions";
import { checkAuthRateLimit } from "@/lib/auth-rate-limit.functions";
import { verifyTurnstileToken } from "@/lib/turnstile.functions";
import { TurnstileWidget, type TurnstileHandle } from "@/components/Turnstile";
import { toast } from "sonner";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Pixelabs.in" },
      { name: "description", content: "Sign in to Pixelabs.in to write, comment, and react. Use email & password, a 6-digit email code, or continue with Google." },
      { property: "og:title", content: "Sign in — Pixelabs.in" },
      { property: "og:description", content: "Sign in to Pixelabs.in to write, comment, and react. Email, code, or Google." },
      { property: "og:url", content: "https://www.pixelabs.in/auth" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/auth" }],
  }),
  component: AuthPage,
});

function describeError(err: any, step: string): string {
  const parts = [`Step: ${step}`];
  if (err?.name) parts.push(`Type: ${err.name}`);
  if (err?.message) parts.push(`Message: ${err.message}`);
  if (err?.stack) parts.push(`Stack: ${err.stack.slice(0, 500)}`);
  if (typeof err === "string") parts.push(`Raw: ${err}`);
  if (err?.status) parts.push(`Status: ${err.status}`);
  if (err?.code) parts.push(`Code: ${err.code}`);
  try {
    parts.push(`JSON: ${JSON.stringify(err, Object.getOwnPropertyNames(err)).slice(0, 800)}`);
  } catch {}
  return parts.join(" | ");
}

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const verifyEmailOtpFn = useServerFn(verifyEmailOtp);
  const checkRateLimitFn = useServerFn(checkAuthRateLimit);
  const verifyTurnstileFn = useServerFn(verifyTurnstileToken);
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
    return () => { if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, [resendIn]);

  function safeRedirectPath() {
    const target = search.redirect;
    if (!target || !target.startsWith("/") || target.startsWith("//")) return null;
    try {
      const url = new URL(target, window.location.origin);
      if (url.origin !== window.location.origin) return null;
      return `${url.pathname}${url.search}${url.hash}`;
    } catch {
      return null;
    }
  }

  async function postLoginDestination() {
    const requestedPath = safeRedirectPath();
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) return requestedPath ?? "/";

    const { data } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle();

    if (data) return requestedPath ?? "/admin";
    return requestedPath && !requestedPath.startsWith("/admin") ? requestedPath : "/";
  }

  async function navigateAfterSignIn() {
    const target = await postLoginDestination();
    navigate({ to: target as any, replace: true });
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigateAfterSignIn();
    });
  }, [navigate, search.redirect]);

  async function safeServerFn(fn: () => Promise<any>, label: string) {
    try {
      return await fn();
    } catch (err: any) {
      console.warn(`[AUTH] Server fn "${label}" failed (continuing anyway):`, err?.message);
      return null;
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setDebugError(null);
    try {
      const token = requireToken();
      if (mode === "signup") {
        await safeServerFn(() => verifyTurnstileFn({ data: { token } }), "turnstile-verify");
        const { error } = await supabase.auth.signUp({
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
        await navigateAfterSignIn();
      } else if (mode === "forgot") {
        await safeServerFn(() => checkRateLimitFn({ data: { email, action: "reset", turnstileToken: token } }), "rate-limit");
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          captchaToken: token,
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Check your email for a reset link.");
        setMode("signin");
      } else {
        await safeServerFn(() => verifyTurnstileFn({ data: { token } }), "turnstile-verify");
        const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken: token } });
        if (error) throw error;
        await navigateAfterSignIn();
      }
    } catch (err: any) {
      const detail = describeError(err, mode === "signup" ? "signup" : mode === "forgot" ? "forgot" : "signin");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err?.message ?? "Something went wrong");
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
      await safeServerFn(() => checkRateLimitFn({ data: { email, action: "otp", turnstileToken: token } }), "rate-limit-otp");
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { captchaToken: token, shouldCreateUser: false },
      });
      if (error) throw error;
      toast.success("Code sent. Check your inbox.");
      setOtpStep("code");
      setOtpCode("");
      setResendIn(30);
    } catch (err: any) {
      const detail = describeError(err, "sendOtp");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err?.message ?? "Couldn't send code");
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
      const session = await safeServerFn(() => verifyEmailOtpFn({
        data: { email, token: otpCode },
      }), "verify-otp");

      if (session) {
        const { error } = await supabase.auth.setSession(session);
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.verifyOtp({ email, token: otpCode, type: "email" });
        if (error) throw error;
      }
      toast.success("Signed in.");
      await navigateAfterSignIn();
    } catch (err: any) {
      const detail = describeError(err, "verifyOtp");
      console.error("[AUTH DEBUG]", detail, err);
      setDebugError(detail);
      toast.error(err?.message ?? "Invalid or expired code");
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
    } catch (err: any) {
      const detail = describeError(err, "google");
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
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">← Back</Link>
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
                <Button type="submit" disabled={busy || !email || !tsToken} className="h-11 w-full rounded-full">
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
                  <InputOTP
                    maxLength={6}
                    value={otpCode}
                    onChange={setOtpCode}
                    autoFocus
                  >
                    <InputOTPGroup>
                      {[0,1,2,3,4,5].map((i) => (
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
                    onClick={() => { setOtpStep("email"); setOtpCode(""); }}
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
        <Link to="/terms" className="underline underline-offset-4 hover:text-foreground">Terms</Link>{" "}
        and{" "}
        <Link to="/privacy" className="underline underline-offset-4 hover:text-foreground">Privacy Policy</Link>.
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
  onForgot: () => void;
  mode?: "signin" | "signup" | "forgot";
  name?: string;
  setName?: (v: string) => void;
  turnstile: React.ReactNode;
  verified: boolean;
}

function PasswordSection({
  busy, email, setEmail, password, setPassword,
  onSubmit, onGoogle, onForgot,
  mode = "signin", name = "", setName,
  turnstile, verified,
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

          <div className="my-5 flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}

      <form onSubmit={onSubmit} className="space-y-4">
        {mode === "signup" && setName && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Display name</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Jane Writer" />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        {mode !== "forgot" && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              {mode === "signin" && (
                <button
                  type="button"
                  onClick={onForgot}
                  className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <Input id="password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••••••••••" />
          </div>
        )}
        {turnstile}
        <Button type="submit" disabled={busy || !verified} className="h-11 w-full rounded-full">
          {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
        </Button>
      </form>
    </>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.4 29.3 35.5 24 35.5c-6.4 0-11.5-5.2-11.5-11.5S17.6 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.7 6.4 29.1 4.5 24 4.5 13.2 4.5 4.5 13.2 4.5 24S13.2 43.5 24 43.5 43.5 34.8 43.5 24c0-1.2-.1-2.4-.4-3.5z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 16 19 12.5 24 12.5c2.9 0 5.6 1.1 7.6 2.9l5.7-5.7C33.7 6.4 29.1 4.5 24 4.5 16.3 4.5 9.7 8.8 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 43.5c5 0 9.6-1.9 13.1-5l-6.1-5c-2 1.4-4.4 2.2-7 2.2-5.3 0-9.7-3.1-11.3-7.5l-6.5 5C9.6 39.1 16.2 43.5 24 43.5z"/>
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l6.1 5c-.4.4 6.7-4.9 6.7-14.5 0-1.2-.1-2.4-.4-3.5z"/>
    </svg>
  );
}
