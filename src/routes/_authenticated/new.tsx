import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { uploadPublicImage } from "@/lib/media-upload";
import { syncPost } from "@/lib/content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { HtmlEditor } from "@/components/HtmlEditor";
import { uniqueSlug } from "@/lib/slug";
import { toast } from "sonner";
import { compressImage, UPLOAD_CACHE_CONTROL } from "@/lib/image-compress";
import { publishArticleWithAi } from "@/lib/ai-post-pipeline.functions";
import { ModerationBlockedAlert } from "@/components/ModerationBlockedAlert";

export const Route = createFileRoute("/_authenticated/new")({
  head: () => ({ meta: [{ title: "Write a post — Pixelabs.in" }] }),
  component: NewPost,
});

interface Category {
  id: string;
  name: string;
}

const MD_STARTER = `# Welcome to your story

Open with a strong hook — a question, a bold claim, or a vivid scene. Tell readers why this matters in the first two sentences.

## Why this topic matters

Use short paragraphs. Mix in **bold** for emphasis and *italics* for nuance. Aim for clarity over cleverness.

## Break it into sections

Sub-headings make long reads scannable. Try to cover:

- The problem you're exploring
- What you discovered
- Why the reader should care
- What to do next

> "The best blog posts feel like a great conversation — they take you somewhere new and leave you smarter for it."

---

## Wrap it up

End with a takeaway or a question for your readers.
`;

const HTML_STARTER = `<h1>Welcome to your story</h1>

<p>Open with a strong hook — a question, a bold claim, or a vivid scene. Tell readers why this matters in the first two sentences.</p>

<h2>Why this topic matters</h2>

<p>Use short paragraphs. Mix in <strong>bold</strong> for emphasis and <em>italics</em> for nuance. Aim for clarity over cleverness.</p>

<h2>Break it into sections</h2>

<p>Sub-headings make long reads scannable. Try to cover:</p>

<ul>
  <li>The problem you're exploring</li>
  <li>What you discovered</li>
  <li>Why the reader should care</li>
  <li>What to do next</li>
</ul>

<blockquote>The best blog posts feel like a great conversation — they take you somewhere new and leave you smarter for it.</blockquote>

<hr />

<h2>Wrap it up</h2>

<p>End with a takeaway or a question for your readers.</p>
`;

function NewPost() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState(MD_STARTER);
  const [cover, setCover] = useState("");
  const [coverAi, setCoverAi] = useState<"yes" | "no" | null>(null);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [editorMode, setEditorMode] = useState<"markdown" | "html">("markdown");
  const [blockedInfo, setBlockedInfo] = useState<{
    title: string;
    reason: string;
    confidence: number;
    postId: string | null;
    slug: string | null;
  } | null>(null);

  // Draft handed over from a short post via "Expand to article".
  // Otherwise recover the last auto-saved draft (crash / closed tab / dead battery).
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem("pixelabs:article-draft");
      if (draft) {
        setContent(draft);
        setTitle(draft.split("\n")[0].slice(0, 80));
        sessionStorage.removeItem("pixelabs:article-draft");
        toast.success("Your post was loaded as a draft.");
        return;
      }
      const raw = localStorage.getItem("pixelabs:new-post-autosave");
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<{
        title: string;
        content: string;
        excerpt: string;
        cover: string;
        categoryId: string;
        coverAi: "yes" | "no";
      }>;
      const meaningful =
        ((saved.content ?? "") !== MD_STARTER &&
          (saved.content ?? "") !== HTML_STARTER &&
          !!(saved.content ?? "").trim()) ||
        (saved.title ?? "").trim().length > 0;
      if (!meaningful) return;
      if (!window.confirm("An auto-saved draft of your last article was found. Restore it?"))
        return;
      setTitle(saved.title ?? "");
      setContent(saved.content ?? MD_STARTER);
      setExcerpt(saved.excerpt ?? "");
      setCover(saved.cover ?? "");
      setCategoryId(saved.categoryId ?? undefined);
      setCoverAi(saved.coverAi ?? null);
      toast.success("Draft restored");
    } catch {
      /* storage blocked */
    }
  }, []);

  // Auto-save every 10s and when the app goes to the background.
  useEffect(() => {
    const save = () => {
      try {
        const meaningful =
          (content.trim() && content !== MD_STARTER && content !== HTML_STARTER) ||
          title.trim().length > 0;
        if (!meaningful) return;
        localStorage.setItem(
          "pixelabs:new-post-autosave",
          JSON.stringify({ title, content, excerpt, cover, categoryId, coverAi }),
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
  }, [title, content, excerpt, cover, categoryId, coverAi]);

  useEffect(() => {
    supabase
      .from("categories")
      .select("id, name")
      .order("name")
      .then(({ data }) => setCategories(data ?? []));
  }, []);

  const wordCount = useMemo(() => content.trim().split(/\s+/).filter(Boolean).length, [content]);

  function switchEditorMode(mode: "markdown" | "html") {
    if (mode === editorMode) return;
    if (content.trim() && content !== MD_STARTER && content !== HTML_STARTER) {
      const confirmed = window.confirm(
        `Switching to ${mode === "html" ? "HTML" : "Markdown"} mode will keep your current content as-is. The editor toolbar will change. Continue?`,
      );
      if (!confirmed) return;
    } else {
      setContent(mode === "html" ? HTML_STARTER : MD_STARTER);
    }
    setEditorMode(mode);
  }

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
    if (!title.trim() || !content.trim()) return toast.error("Title and content are required");
    if (wordCount < 50) return toast.error("Your post is too short — aim for a real read.");
    if (cover.trim() && coverAi === null)
      return toast.error("Please mark whether the cover image is AI-generated.");
    setBusy(true);
    setBlockedInfo(null);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      setBusy(false);
      return navigate({ to: "/auth" });
    }
    let result;
    try {
      result = await publishArticleWithAi({
        data: {
          title: title.trim(),
          excerpt: excerpt.trim() || null,
          content: content.trim(),
          cover_image_url: cover.trim() || null,
          cover_image_ai: cover.trim() ? coverAi === "yes" : false,
          category_id: categoryId || null,
          publish: true,
        },
      });
    } catch (err) {
      setBusy(false);
      return toast.error(err instanceof Error ? err.message : "Couldn't publish");
    }

    if (result.blocked) {
      setBlockedInfo({
        title: title.trim(),
        reason: result.moderation.flag_reason ?? "Flagged by automated content safety checks.",
        confidence: result.moderation.confidence,
        postId: result.postId,
        slug: result.slug,
      });
      setBusy(false);
      toast.error("Post held for review — not published publicly.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const data = result.post;
    try {
      localStorage.removeItem("pixelabs:new-post-autosave");
    } catch {
      /* ignore */
    }
    // Fire-and-forget: push this article's text to the Cloudflare D1 edge cache.
    syncPost(data.slug);
    // Fire-and-forget: generate the recommendation embedding for this post.
    // The embed-post edge function calls Cloudflare Workers AI (bge-m3)
    // and stores the vector in posts.embedding for the "For You" feed.
    void (async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session.session?.access_token;
        if (!token) return;
        await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/embed-post`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ post_id: data.id }),
        });
      } catch (embedError) {
        console.warn("Embedding generation skipped", embedError);
      }
    })();
    setBusy(false);
    toast.success("Published!");
    navigate({ to: "/post/$slug", params: { slug: data.slug } });
  }

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back
      </Link>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">Write a post</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Aim for a 2,000+ word deep read. Use headings, images, lists, quotes, and embeds to make it
        interactive.
      </p>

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
            placeholder="A great headline"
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
            placeholder="A one-sentence preview"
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

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => navigate({ to: "/" })}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy} className="rounded-full">
            {busy ? "Publishing…" : "Publish"}
          </Button>
        </div>
      </form>
    </main>
  );
}
