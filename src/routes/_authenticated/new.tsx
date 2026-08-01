import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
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
import { uniqueSlug } from "@/lib/slug";
import { toast } from "sonner";
import { notifyPublishedContent } from "@/lib/publish-notifications.functions";
import { compressImage, UPLOAD_CACHE_CONTROL } from "@/lib/image-compress";

export const Route = createFileRoute("/_authenticated/new")({
  head: () => ({ meta: [{ title: "Write a post — Pixelabs.in" }] }),
  component: NewPost,
});

interface Category {
  id: string;
  name: string;
}

const STARTER = `# Welcome to your story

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

function NewPost() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState(STARTER);
  const [cover, setCover] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  // Draft handed over from a short post via "Expand to article".
  useEffect(() => {
    try {
      const draft = sessionStorage.getItem("pixelabs:article-draft");
      if (draft) {
        setContent(draft);
        setTitle(draft.split("\n")[0].slice(0, 80));
        sessionStorage.removeItem("pixelabs:article-draft");
        toast.success("Your post was loaded as a draft.");
      }
    } catch { /* storage blocked */ }
  }, []);

  useEffect(() => {
    supabase
      .from("categories")
      .select("id, name")
      .order("name")
      .then(({ data }) => setCategories(data ?? []));
  }, []);

  const wordCount = useMemo(
    () => content.trim().split(/\s+/).filter(Boolean).length,
    [content],
  );

  async function uploadCover(file: File) {
    const okTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/svg+xml"];
    if (!okTypes.includes(file.type)) {
      toast.error("Unsupported file. Use JPG, PNG, WEBP, GIF, AVIF, or SVG.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Image too large — max 8 MB.");
      return;
    }
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const optimized = await compressImage(file);
    const ext = optimized.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${u.user.id}/cover-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from("post-images")
      .upload(path, optimized, { contentType: optimized.type, cacheControl: UPLOAD_CACHE_CONTROL });
    if (upErr) return toast.error(upErr.message);
    const { data: signed } = await supabase.storage
      .from("post-images")
      .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
    if (signed?.signedUrl) {
      setCover(signed.signedUrl);
      toast.success("Cover uploaded");
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim())
      return toast.error("Title and content are required");
    if (wordCount < 50)
      return toast.error("Your post is too short — aim for a real read.");
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      setBusy(false);
      return navigate({ to: "/auth" });
    }
    const slug = uniqueSlug(title);
    const { data, error } = await supabase
      .from("posts")
      .insert({
        author_id: u.user.id,
        title: title.trim(),
        slug,
        excerpt: excerpt.trim() || null,
        content: content.trim(),
        cover_image_url: cover.trim() || null,
        category_id: categoryId || null,
        published: true,
        published_at: new Date().toISOString(),
      })
      .select("id, slug")
      .single();
    if (error || !data) {
      setBusy(false);
      return toast.error(error?.message ?? "Couldn't publish");
    }
    try {
      await notifyPublishedContent({ data: { kind: "post", id: data.id } });
    } catch (notificationError) {
      console.warn("Article saved, but its push broadcast failed", notificationError);
    }
    setBusy(false);
    toast.success("Published!");
    navigate({ to: "/post/$slug", params: { slug: data.slug } });
  }

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24 pt-10">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
        ← Back
      </Link>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">
        Write a post
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Aim for a 2,000+ word deep read. Use headings, images, lists, quotes, and embeds to make it interactive.
      </p>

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
                onChange={(e) => setCover(e.target.value)}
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

        <MarkdownEditor value={content} onChange={setContent} cover={cover} />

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
