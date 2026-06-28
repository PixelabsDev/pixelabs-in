import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { uniqueSlug } from "@/lib/slug";
import { toast } from "sonner";
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Image as ImageIcon,
  Link as LinkIcon,
  Code,
  Minus,
  Youtube,
  Info,
} from "lucide-react";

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

![Add a relevant image](https://images.unsplash.com/photo-1499951360447-b19be8fe80f5?w=1200)

## Break it into sections

Sub-headings make long reads scannable. Try to cover:

- The problem you're exploring
- What you discovered
- Why the reader should care
- What to do next

### Add quotes for impact

> "The best blog posts feel like a great conversation — they take you somewhere new and leave you smarter for it."

### Drop in code, lists, or tables

\`\`\`js
// Even technical snippets are welcome
const idea = "publish what you'd want to read";
\`\`\`

| Do | Don't |
| --- | --- |
| Use concrete examples | Bury the lede |
| Add visuals | Wall of text |
| Cite sources | Vague claims |

### Embed a video

<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" allowfullscreen></iframe>

---

## Wrap it up

End with a takeaway or a question for your readers. Invite comments — that's where the conversation begins.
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
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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
  const readMinutes = Math.max(1, Math.round(wordCount / 220));
  const goal = 2000;
  const progress = Math.min(100, Math.round((wordCount / goal) * 100));

  function wrap(before: string, after = before, placeholder = "") {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next =
      content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + before.length + selected.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  function insertLine(text: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const before = content.slice(0, start);
    const after = content.slice(start);
    const needsNewline = before.length && !before.endsWith("\n");
    const insertion = (needsNewline ? "\n" : "") + text + "\n";
    setContent(before + insertion + after);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = before.length + insertion.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  function insertImage() {
    const url = window.prompt("Image URL (https://…)");
    if (!url) return;
    const alt = window.prompt("Short description (alt text)") ?? "";
    insertLine(`![${alt}](${url})`);
  }

  function insertLink() {
    const url = window.prompt("Link URL");
    if (!url) return;
    wrap("[", `](${url})`, "link text");
  }

  function insertEmbed() {
    const url = window.prompt("YouTube or video URL");
    if (!url) return;
    let embed = url;
    const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{6,})/);
    if (yt) embed = `https://www.youtube.com/embed/${yt[1]}`;
    insertLine(`<iframe src="${embed}" allowfullscreen></iframe>`);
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
      .select("slug")
      .single();
    setBusy(false);
    if (error || !data) return toast.error(error?.message ?? "Couldn't publish");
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
            <Label htmlFor="cover">Cover image URL (optional)</Label>
            <Input
              id="cover"
              value={cover}
              onChange={(e) => setCover(e.target.value)}
              placeholder="https://…"
            />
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

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="content">Content</Label>
            <div className="text-xs text-muted-foreground">
              {wordCount.toLocaleString()} / {goal.toLocaleString()} words · {readMinutes} min read
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>

          <div className="flex flex-wrap gap-1 rounded-md border border-border bg-card p-1.5">
            <ToolBtn onClick={() => wrap("**", "**", "bold")} title="Bold"><Bold className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => wrap("*", "*", "italic")} title="Italic"><Italic className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("## Heading")} title="Heading 2"><Heading2 className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("### Subheading")} title="Heading 3"><Heading3 className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("> A quote that lands.")} title="Quote"><Quote className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("- Item")} title="Bulleted list"><List className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("1. Item")} title="Numbered list"><ListOrdered className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={insertLink} title="Link"><LinkIcon className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={insertImage} title="Image"><ImageIcon className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={insertEmbed} title="Embed video"><Youtube className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => wrap("`", "`", "code")} title="Inline code"><Code className="h-4 w-4" /></ToolBtn>
            <ToolBtn onClick={() => insertLine("---")} title="Divider"><Minus className="h-4 w-4" /></ToolBtn>
            <ToolBtn
              onClick={() => insertLine('<div class="callout">\n\n💡 A helpful tip or callout.\n\n</div>')}
              title="Callout"
            >
              <Info className="h-4 w-4" />
            </ToolBtn>
          </div>

          <Tabs defaultValue="write">
            <TabsList>
              <TabsTrigger value="write">Write</TabsTrigger>
              <TabsTrigger value="preview">Preview</TabsTrigger>
            </TabsList>
            <TabsContent value="write" className="mt-2">
              <Textarea
                id="content"
                ref={textareaRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={22}
                placeholder="Start writing…"
                required
                className="font-mono text-[15px] leading-relaxed"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Supports Markdown: # heading · **bold** · *italic* · ![alt](url) · [link](url) · &gt; quote · - list · ```code```
              </p>
            </TabsContent>
            <TabsContent value="preview" className="mt-2">
              <div className="rounded-md border border-border bg-background p-6">
                {cover && (
                  <img
                    src={cover}
                    alt=""
                    className="mb-6 aspect-[16/9] w-full rounded-lg object-cover"
                  />
                )}
                <div className="prose-post">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    rehypePlugins={[rehypeRaw]}
                  >
                    {content}
                  </ReactMarkdown>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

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

function ToolBtn({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}
