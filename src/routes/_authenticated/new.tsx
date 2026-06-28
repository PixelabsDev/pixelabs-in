import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { uniqueSlug } from "@/lib/slug";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/new")({
  head: () => ({ meta: [{ title: "Write a post — Pixelabs.in" }] }),
  component: NewPost,
});

interface Category { id: string; name: string }

function NewPost() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [cover, setCover] = useState("");
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.from("categories").select("id, name").order("name").then(({ data }) => setCategories(data ?? []));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return toast.error("Title and content are required");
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
      .select("slug")
      .single();
    setBusy(false);
    if (error || !data) return toast.error(error?.message ?? "Couldn't publish");
    toast.success("Published!");
    navigate({ to: "/post/$slug", params: { slug: data.slug } });
  }

  return (
    <main className="mx-auto max-w-2xl px-5 pb-24 pt-10">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">← Back</Link>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight">Write a post</h1>
      <p className="mt-1 text-sm text-muted-foreground">Share something worth reading.</p>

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
              <SelectTrigger><SelectValue placeholder="Choose category" /></SelectTrigger>
              <SelectContent>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cover">Cover image URL (optional)</Label>
            <Input id="cover" value={cover} onChange={(e) => setCover(e.target.value)} placeholder="https://…" />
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

        <div className="space-y-1.5">
          <Label htmlFor="content">Content</Label>
          <Textarea
            id="content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={14}
            placeholder="Start writing…"
            required
            className="text-base leading-relaxed"
          />
          <p className="text-xs text-muted-foreground">Separate paragraphs with a blank line.</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => navigate({ to: "/" })}>Cancel</Button>
          <Button type="submit" disabled={busy} className="rounded-full">
            {busy ? "Publishing…" : "Publish"}
          </Button>
        </div>
      </form>
    </main>
  );
}
