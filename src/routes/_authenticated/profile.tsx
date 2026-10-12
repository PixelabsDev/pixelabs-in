import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { Camera, KeyRound, Save, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "Your profile — Pixelabs.in" },
      {
        name: "description",
        content:
          "Manage your Pixelabs.in profile: display name, username, avatar, bio, and password.",
      },
      { property: "og:title", content: "Your profile — Pixelabs.in" },
      {
        property: "og:description",
        content: "Manage your Pixelabs.in profile and account settings.",
      },
      { property: "og:url", content: "https://www.pixelabs.in/profile" },
      { name: "robots", content: "noindex,follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/profile" }],
  }),
  component: ProfilePage,
});

type ProfileForm = {
  display_name: string;
  username: string;
  avatar_url: string;
  bio: string;
};

const emptyProfile: ProfileForm = {
  display_name: "",
  username: "",
  avatar_url: "",
  bio: "",
};

function cleanUsername(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32);
}

function fallbackUsername(email: string | undefined, userId: string) {
  const base = cleanUsername(email?.split("@")[0] ?? "user") || "user";
  return `${base.slice(0, 24)}-${userId.replaceAll("-", "").slice(0, 8)}`;
}

function ProfilePage() {
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<ProfileForm>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (authError || !authData.user) {
        toast.error("Please sign in again");
        setLoading(false);
        return;
      }

      const user = authData.user;
      const defaultProfile = {
        display_name:
          (user.user_metadata?.display_name as string | undefined) ||
          (user.user_metadata?.full_name as string | undefined) ||
          user.email?.split("@")[0] ||
          "Writer",
        username: fallbackUsername(user.email, user.id),
        avatar_url:
          (user.user_metadata?.avatar_url as string | undefined) ||
          (user.user_metadata?.picture as string | undefined) ||
          "",
        bio: "",
      };

      setUserId(user.id);
      setEmail(user.email ?? "");

      const { data: existing, error } = await supabase
        .from("profiles")
        .select("display_name, username, avatar_url, bio")
        .eq("id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        toast.error(error.message);
        setProfile(defaultProfile);
      } else if (existing) {
        setProfile({
          display_name: existing.display_name ?? defaultProfile.display_name,
          username: existing.username ?? defaultProfile.username,
          avatar_url: existing.avatar_url ?? defaultProfile.avatar_url,
          bio: existing.bio ?? "",
        });
      } else {
        const { error: insertError } = await supabase.from("profiles").insert({
          id: user.id,
          ...defaultProfile,
        });
        if (insertError) toast.error(insertError.message);
        setProfile(defaultProfile);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!userId) return;
    const next = {
      display_name: profile.display_name.trim() || "Writer",
      username: cleanUsername(profile.username) || fallbackUsername(email, userId),
      avatar_url: profile.avatar_url.trim() || null,
      bio: profile.bio.trim() || null,
    };

    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .upsert({ id: userId, ...next }, { onConflict: "id" });
    setSaving(false);

    if (error) return toast.error(error.message);
    setProfile({
      display_name: next.display_name,
      username: next.username,
      avatar_url: next.avatar_url ?? "",
      bio: next.bio ?? "",
    });
    toast.success("Profile saved");
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-16 text-sm text-muted-foreground">
        Loading profile…
      </main>
    );
  }

  const initial = (profile.display_name || profile.username || "U").slice(0, 1).toUpperCase();

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back
      </Link>

      <header className="mt-6 border-b border-border pb-7">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">Your profile</p>
        <h1 className="mt-3 font-display text-3xl font-semibold tracking-tight">
          Keep your writer identity ready.
        </h1>
      </header>

      <form onSubmit={submit} className="mt-8 grid gap-8 md:grid-cols-[220px_1fr]">
        <section className="space-y-4">
          <div className="aspect-square w-32 overflow-hidden rounded-full border border-border bg-muted md:w-full">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt="Profile avatar"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="grid h-full w-full place-items-center">
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <UserRound className="h-8 w-8" />
                  <span className="font-display text-3xl font-semibold text-foreground">
                    {initial}
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className="text-sm">
            <div className="font-medium">{profile.display_name || "Writer"}</div>
            <div className="text-muted-foreground">@{profile.username || "username"}</div>
          </div>
        </section>

        <section className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="display_name">Display name</Label>
            <Input
              id="display_name"
              value={profile.display_name}
              onChange={(event) =>
                setProfile((current) => ({ ...current, display_name: event.target.value }))
              }
              maxLength={80}
              placeholder="Your public name"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              value={profile.username}
              onChange={(event) =>
                setProfile((current) => ({
                  ...current,
                  username: cleanUsername(event.target.value),
                }))
              }
              maxLength={32}
              placeholder="username"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="avatar_url">Avatar image URL</Label>
            <div className="relative">
              <Camera className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="avatar_url"
                value={profile.avatar_url}
                onChange={(event) =>
                  setProfile((current) => ({ ...current, avatar_url: event.target.value }))
                }
                placeholder="https://…"
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="bio">Bio</Label>
            <Textarea
              id="bio"
              value={profile.bio}
              onChange={(event) =>
                setProfile((current) => ({ ...current, bio: event.target.value }))
              }
              maxLength={280}
              rows={4}
              placeholder="A short intro for readers"
            />
          </div>

          <Button type="submit" disabled={saving} className="gap-2">
            <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save profile"}
          </Button>
        </section>
      </form>

      <ChangePasswordSection />
    </main>
  );
}

function ChangePasswordSection() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) return toast.error("Password must be at least 8 characters");
    if (password !== confirm) return toast.error("Passwords do not match");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return toast.error(error.message);
    setPassword("");
    setConfirm("");
    toast.success("Password updated");
  }

  return (
    <section className="mt-12 border-t border-border pt-10">
      <div className="flex items-center gap-2">
        <KeyRound className="h-4 w-4 text-primary" />
        <h2 className="font-display text-xl font-semibold tracking-tight">Change password</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Set a new password for email sign-in. Minimum 8 characters.
      </p>

      <form onSubmit={submit} className="mt-6 grid max-w-md gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="new_password">New password</Label>
          <Input
            id="new_password"
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            autoComplete="new-password"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm_password">Confirm password</Label>
          <Input
            id="confirm_password"
            type="password"
            minLength={8}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="••••••••"
            required
            autoComplete="new-password"
          />
        </div>
        <Button type="submit" disabled={busy} className="w-fit gap-2">
          <KeyRound className="h-4 w-4" /> {busy ? "Updating…" : "Update password"}
        </Button>
      </form>
    </section>
  );
}
