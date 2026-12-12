import { createFileRoute, useNavigate, Link, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { HtmlEditor } from "@/components/HtmlEditor";
import { syncPost } from "@/lib/content";
import { uploadPublicImage } from "@/lib/media-upload";
import { compressImage } from "@/lib/image-compress";
import { updateArticleWithAi } from "@/lib/ai-post-pipeline.functions";
import { ModerationBlockedAlert } from "@/components/ModerationBlockedAlert";

export const Route = createFileRoute("/_authenticated/edit/$slug")({
  head: () => ({ meta: [{ title: "Edit post — Pixelabs.in" }] }),
  component: EditPost,
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-5 py-24 text-center">
      <h1 className="font-display text-2xl font-semibold">Post not found</h1>
      <Link to="/" className="mt-4 inline-block text-sm text-primary underline underline-offset-4">
        Back home
      </Link>
    </div>
  ),
});

interface Category {
  id: string;
  name: string;
}

function EditPost() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const [postId, setPostId] = useState<string | null>(null);
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [editorMode, setEditorMode] = useState<"markdown" | "html">("markdown");
  const [cover, setCover] = useState("");
  const [coverAi, setCoverAi] = useState<"yes" | "no" | null>(null);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [isPrivate, setIsPrivate] = useState(false);
  const [wasPrivate, setWasPrivate] = useState(false);
  // Set by a moderator: the post stays private until an admin lifts it.
  const [locked, setLocked] = useState(false);
  const [moderationReason, setModerationReason] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [blockedInfo, setBlockedInfo] = useState<{
    title: string;
    reason: string;
    confidence: number;
    postId: string | null;
    slug: string | null;
  } | null>(null);

  // A post is treated as HTML when it uses block-level HTML tags.
  function looksLikeHtml(source: string) {
    return /<(p|h[1-6]|div|ul|ol|li|table|blockquote|figure|pre|img|video)\b/i.test(source);
  }

  function switchEditorMode(mode: "markdown" | "html") {
    if (mode === editorMode) return;
    if (
      content.trim() &&
      !window.confirm(
        `Switching to ${mode === "html" ? "HTML" : "Markdown"} mode will keep your content as-is. The editor toolbar will change. Continue?`,
      )
    ) {
      return;
    }
    setEditorMode(mode);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: post }, { data: cats }, { data: u }] = await Promise.all([
        supabase
          .from("posts")
          .select(
            "id, author_id, title, excerpt, content, cover_image_url, cover_image_ai, category_id, is_private, moderation_locked, moderation_reason",
          )
          .eq("slug", slug)
          .maybeSingle(),
        supabase.from("categories").select("id, name").order("name"),
        supabase.auth.getUser(),
      ]);
      if (cancelled) return;
      if (!post) {
        setMissing(true);
        setLoading(false);
        return;
      }
      if (u.user && post.author_id !== u.user.id) {
        toast.error("You can only edit your own posts");
        navigate({ to: "/post/$slug", params: { slug } });
        return;
      }
      setPostId(post.id);
      setAuthorId(post.author_id);
      setTitle(post.title);
      // Posts written in the HTML editor reopen in HTML mode.
      if (typeof post.content === "string" && looksLikeHtml(post.content)) {
        setEditorMode("html");
      }
      setExcerpt(post.excerpt ?? "");
      setContent(post.content);
      setCover(post.cover_image_url ?? "");
      setCoverAi(
        post.cover_image_url
          ? (post as { cover_image_ai?: boolean }).cover_image_ai
            ? "yes"
            : "no"
          : null,
      );
      setCategoryId(post.category_id ?? undefined);
      setIsPrivate(post.is_private ?? false);
      setWasPrivate(post.is_private ?? false);
      setLocked(!!(post as { moderation_locked?: boolean | null }).moderation_locked);
      setModerationReason(
        (post as { moderation_reason?: string | null }).moderation_reason ?? null,
      );
      setCategories(cats ?? []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, navigate]);

  // Auto-save recovery: offer the newer draft if the editor died mid-edit.
  useEffect(() => {
    if (loading || !postId) return;
    try {
      const raw = localStorage.getItem(`pixelabs:edit-autosave:${slug}`);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<{
        title: string;
        content: string;
        excerpt: string;
        cover: string;
        categoryId: string;
        isPrivate: boolean;
      }>;
      const same = (saved.content ?? "") === content && (saved.title ?? "") === title;
      if (same) return;
      if (!window.confirm("Auto-saved changes to this article were found. Restore them?")) {
        localStorage.removeItem(`pixelabs:edit-autosave:${slug}`);
        return;
      }
      setTitle(saved.title ?? "");
      setContent(saved.content ?? "");
      setExcerpt(saved.excerpt ?? "");
      setCover(saved.cover ?? "");
      setCategoryId(saved.categoryId ?? undefined);
      setIsPrivate(saved.isPrivate ?? false);
      toast.success("Auto-saved changes restored");
    } catch {
      /* storage blocked */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, postId]);

  // Auto-save every 10s and on background so an edit is never lost.
  useEffect(() => {
    if (loading || !postId) return;
    const save = () => {
      try {
        if (!content.trim()) return;
        localStorage.setItem(
          `pixelabs:edit-autosave:${slug}`,
          JSON.stringify({ title, content, excerpt, cover, categoryId, isPrivate }),
        );
      } catch {
        /* storage blocked */
      }
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") save();
    };
    const timer = window.setInterval(save, 10_000);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [loading, postId, slug, title, content, excerpt, cover, categoryId, isPrivate]);

  if (loading)
    return (
      <div className="mx-auto max-w-3xl px-5 py-24 text-center text-sm text-muted-foreground">
        Loading…
      </div>
    );
  if (missing) throw notFound();

  async function uploadCover(file: File) {
    const okTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "image/svg+xml",
    ];
    if (!okTypes.includes(file.type)) {
      toast.error("Unsupported file. Use JPG, PNG, WEBP, GIF, AVIF, or SVG.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Image too large — max 8 MB.");
      return;
    }
    toast.info("Uploading cover…");
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        toast.error("Please log in to upload.");
        return;
      }
      const optimized = await compressImage(file);
      const url = await uploadPublicImage(optimized, optimized.name);
      setCover(url);
      setCoverAi(null);
      toast.success("Cover uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!postId || !authorId) return;
    if (!title.trim() || !content.trim()) return toast.error("Title and content are required");
    if (cover.trim() && coverAi === null)
      return toast.error("Please mark whether the cover image is AI-generated.");
    setBusy(true);
    setBlockedInfo(null);
    let result;
    try {
      result = await updateArticleWithAi({
        data: {
          postId,
          slug,
          title: title.trim(),
          excerpt: excerpt.trim() || null,
          content: content.trim(),
          cover_image_url: cover.trim() || null,
          cover_image_ai: cover.trim() ? coverAi === "yes" : false,
          category_id: categoryId || null,
          is_private: locked ? true : isPrivate,
        },
      });
    } catch (err) {
      setBusy(false);
      return toast.error(err instanceof Error ? err.message : "Failed to save changes");
    }

    if (result.blocked) {
      const reason = result.moderation.flag_reason ?? "Flagged by automated content safety checks.";
      setLocked(true);
      setIsPrivate(true);
      setModerationReason(reason);
      setBlockedInfo({
        title: title.trim(),
        reason,
        confidence: result.moderation.confidence,
        postId: result.postId,
        slug: result.slug,
      });
      syncPost(slug);
      setBusy(false);
      toast.error("Post held for review — set to private.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    try {
      localStorage.removeItem(`pixelabs:edit-autosave:${slug}`);
    } catch {
      /* ignore */
    }
    // Fire-and-forget: refresh the Cloudflare D1 edge cache for this article.
    syncPost(slug);
    setBusy(false);
    setWasPrivate(isPrivate);
    toast.success("Post updated");
    navigate({ to: "/post/$slug", params: { slug } });
  }

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10">
      <Link
        to="/post/$slug"
        params={{ slug }}
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        ← Back to post
      </Link>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">Edit post</h1>

      {blockedInfo && (
        <div className="mt-6">
          <ModerationBlockedAlert
            title={blockedInfo.title}
            reason={blockedInfo.reason}
            confidence={blockedInfo.confidence}
            postId={blockedInfo.postId}
            slug={blockedInfo.slug}
          />
        </div>
      )}

      <form onSubmit={submit} className="mt-8 space-y-6">
        <div className="space-y-1.5">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={140}
            required
            className="h-12 text-lg"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose category" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cover">Cover image</Label>
            <div className="flex gap-2">
              <Input
                id="cover"
                value={cover}
                onChange={(e) => {
                  setCover(e.target.value);
                  setCoverAi(null);
                }}
                placeholder="https://… or upload"
              />
              <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-border bg-card px-3 text-sm hover:bg-muted">
                Upload
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) uploadCover(f);
                  }}
                />
              </label>
            </div>
            {cover.trim() && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-xs text-muted-foreground">Is this image AI-generated?</span>
                <button
                  type="button"
                  onClick={() => setCoverAi("no")}
                  className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                    coverAi === "no"
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  📷 Real photo
                </button>
                <button
                  type="button"
                  onClick={() => setCoverAi("yes")}
                  className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                    coverAi === "yes"
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:bg-muted"
                  }`}
                >
                  🤖 AI-generated
                </button>
                <span className="text-[0.65rem] text-muted-foreground">required</span>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="excerpt">Excerpt</Label>
          <Textarea
            id="excerpt"
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            rows={2}
            maxLength={280}
          />
        </div>

        {/* Editor mode toggle */}
        <div className="flex items-center gap-2">
          <Label className="text-sm">Editor:</Label>
          <div className="inline-flex rounded-md border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => switchEditorMode("markdown")}
              className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
                editorMode === "markdown"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Markdown
            </button>
            <button
              type="button"
              onClick={() => switchEditorMode("html")}
              className={`rounded px-3 py-1 text-sm font-medium transition-colors ${
                editorMode === "html"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              HTML
            </button>
          </div>
        </div>

        {editorMode === "markdown" ? (
          <MarkdownEditor value={content} onChange={setContent} cover={cover} />
        ) : (
          <HtmlEditor value={content} onChange={setContent} cover={cover} />
        )}

        {locked && (
          <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
            <div className="font-medium">A moderator set this post to private.</div>
            {moderationReason && (
              <div className="mt-1 text-muted-foreground">Reason: {moderationReason}</div>
            )}
            <div className="mt-1 text-muted-foreground">
              You can still edit it, but it stays private until a moderator restores it. To appeal,
              email <strong>hello@pixelabs.in</strong> with this post's link.
            </div>
          </div>
        )}

        <div className="flex items-center justify-between rounded-md border border-border bg-card p-4">
          <div>
            <div className="text-sm font-medium">Private post</div>
            <div className="text-xs text-muted-foreground">
              {locked
                ? "Locked by moderation — cannot be made public from here."
                : "Only you will see this post."}
            </div>
          </div>
          <Switch checked={isPrivate} onCheckedChange={setIsPrivate} disabled={locked} />
        </div>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => navigate({ to: "/post/$slug", params: { slug } })}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={busy} className="rounded-full">
            {busy ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </form>
    </main>
  );
}
