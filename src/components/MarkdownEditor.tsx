import { useEffect, useMemo, useRef, useState } from "react";
import { highlightCodeBlocks } from "@/lib/syntax-highlight";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownSchema } from "@/lib/markdown-sanitize";

import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { uploadPublicImage } from "@/lib/media-upload";
import { toast } from "sonner";
import { compressImage, UPLOAD_CACHE_CONTROL } from "@/lib/image-compress";
import { CaptionedImage } from "@/components/CaptionedImage";
import { ReferencesList } from "@/components/ReferencesList";
import { citationClassFor, collapseReferencesSection } from "@/lib/citations";
import { CitationRef } from "@/components/CitationRef";
import { VideoEmbed } from "@/components/VideoEmbed";
import { isEmbedMarker, parseVideoUrl, transformVideoEmbeds } from "@/lib/video-embed";
import { linkWarnings } from "@/lib/link-safety";
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Table,
  Image as ImageIcon,
  Upload,
  Link as LinkIcon,
  Code,
  Minus,
  Youtube,
  Info,
  TextQuote,
  BookMarked,
} from "lucide-react";

interface Props {
  value: string;
  onChange: (next: string) => void;
  cover?: string;
  goal?: number;
  rows?: number;
}

export function MarkdownEditor({ value, onChange, cover, goal = 2000, rows = 22 }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const previewRef = useRef<HTMLDivElement>(null);

  const wordCount = useMemo(() => value.trim().split(/\s+/).filter(Boolean).length, [value]);
  const readMinutes = Math.max(1, Math.round(wordCount / 220));
  const progress = Math.min(100, Math.round((wordCount / goal) * 100));

  function wrap(before: string, after = before, placeholder = "") {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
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
    const before = value.slice(0, start);
    const after = value.slice(start);
    const needsNewline = before.length && !before.endsWith("\n");
    const insertion = (needsNewline ? "\n" : "") + text + "\n";
    onChange(before + insertion + after);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = before.length + insertion.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  // Insert text at the cursor with no surrounding newlines (inline markers).
  function insertInline(text: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const before = value.slice(0, start);
    const after = value.slice(start);
    onChange(before + text + after);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = before.length + text.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  // Citation marker: [n](url) — n auto-increments from existing markers.
  function insertCitation() {
    const url = window.prompt("Source link (https://…)");
    if (!url) return;
    const trimmed = url.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      toast.error("Please paste a full link starting with http:// or https://");
      return;
    }
    const used = Array.from(value.matchAll(/\[(\d{1,3})\]\((https?:\/\/[^\s)]+)\)/g)).map((m) =>
      Number(m[1]),
    );
    const next = used.length ? Math.max(...used) + 1 : 1;
    insertInline(`[${next}](${trimmed})`);
    toast.success(`Citation [${next}] added — remember to list it under References.`);
  }

  // References section template (only added once).
  function insertReferences() {
    if (/^#{1,6}\s*references\b/im.test(value)) {
      toast.error("A References section already exists in this post.");
      return;
    }
    insertLine(
      "## References\n\n1. Source title — https://example.com\n2. Source title — https://example.com",
    );
  }

  function insertImage() {
    const url = window.prompt("Image URL (https://…)");
    if (!url) return;
    const alt = window.prompt("Short description (alt text)") ?? "";
    insertLine(`![${alt}](${url})`);
  }

  async function uploadImageFile(file: File) {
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
    setUploading(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        toast.error("Sign in to upload images.");
        return;
      }
      const optimized = await compressImage(file);
      let url: string;
      try {
        url = await uploadPublicImage(optimized, optimized.name);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
        return;
      }
      const alt = file.name.replace(/\.[^.]+$/, "");
      insertLine(`![${alt}](${url})`);
      toast.success("Image uploaded");
    } finally {
      setUploading(false);
    }
  }

  function triggerUpload() {
    fileInputRef.current?.click();
  }

  async function onFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) await uploadImageFile(file);
  }

  // Paste a screenshot straight from the clipboard into the article.
  async function onPasteImage(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await uploadImageFile(file);
        }
        return;
      }
    }
  }

  // Self-healing highlighter: whenever ANY DOM change happens inside
  // the editor (tab switch, preview content mounting, re-render), re-run
  // highlighting. Idempotent, so re-runs are cheap. Independent of React
  // state and effect timing.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof MutationObserver === "undefined") return;
    const mo = new MutationObserver(() => {
      try {
        highlightCodeBlocks(root);
      } catch {
        // the highlighter must never break the editor
      }
    });
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);

  function insertTable() {
    insertLine("| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |");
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

  return (
    <div ref={rootRef} className="space-y-2">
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
        <ToolBtn onClick={() => wrap("**", "**", "bold")} title="Bold">
          <Bold className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => wrap("*", "*", "italic")} title="Italic">
          <Italic className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("## Heading")} title="Heading 2">
          <Heading2 className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("### Subheading")} title="Heading 3">
          <Heading3 className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("> A quote that lands.")} title="Quote">
          <Quote className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("- Item")} title="Bulleted list">
          <List className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("1. Item")} title="Numbered list">
          <ListOrdered className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={insertTable} title="Table">
          <Table className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={insertLink} title="Link">
          <LinkIcon className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={insertCitation} title="Citation — adds a [1](link) marker">
          <TextQuote className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={insertReferences} title="References section at the end">
          <BookMarked className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={insertImage} title="Image by URL">
          <ImageIcon className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn
          onClick={triggerUpload}
          title={uploading ? "Uploading…" : "Upload image (JPG, PNG, WEBP, GIF, AVIF, SVG)"}
        >
          <Upload className={`h-4 w-4 ${uploading ? "animate-pulse" : ""}`} />
        </ToolBtn>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/svg+xml"
          className="hidden"
          onChange={onFilePicked}
        />
        <ToolBtn onClick={insertEmbed} title="Embed video">
          <Youtube className="h-4 w-4" />
        </ToolBtn>

        <ToolBtn onClick={() => wrap("`", "`", "code")} title="Inline code">
          <Code className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn onClick={() => insertLine("---")} title="Divider">
          <Minus className="h-4 w-4" />
        </ToolBtn>
        <ToolBtn
          onClick={() =>
            insertLine('<div class="callout">\n\n💡 A helpful tip or callout.\n\n</div>')
          }
          title="Callout"
        >
          <Info className="h-4 w-4" />
        </ToolBtn>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "write" | "preview")}>
        <TabsList>
          <TabsTrigger value="write">Write</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>
        <TabsContent value="write" className="mt-2">
          <Textarea
            id="content"
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={rows}
            onPaste={onPasteImage}
            placeholder="Start writing…"
            required
            className="font-mono text-[15px] leading-relaxed"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Supports Markdown: # heading · **bold** · *italic* · ![alt](url) · [link](url) · {">"}{" "}
            quote · - list · ```code```
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            By publishing you agree to our{" "}
            <a href="/guidelines" className="underline underline-offset-4 hover:text-foreground">
              Community Guidelines
            </a>
            .
          </p>
        </TabsContent>
        <TabsContent value="preview" className="mt-2">
          <div ref={previewRef} className="rounded-md border border-border bg-background p-6">
            {cover && (
              <img
                src={cover}
                alt=""
                className="mb-6 aspect-[16:9] w-full rounded-lg object-cover"
              />
            )}
            <div className="prose-post">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[rehypeRaw, [rehypeSanitize, markdownSchema]]}
                components={{
                  img: (props) => <CaptionedImage {...props} />,
                  a: ({ node, children, ...props }) => {
                    const href = String(props.href ?? "");
                    const label = (
                      Array.isArray(children) ? children.join("") : String(children ?? "")
                    ).trim();
                    const className = String(props.className ?? "");
                    if ((isEmbedMarker(href) || className.includes("video-embed")) && href) {
                      const ref = parseVideoUrl(href);
                      if (ref) return <VideoEmbed ref={ref} />;
                    }
                    const isCitation = Boolean(citationClassFor(children));
                    if (href && (isCitation || linkWarnings(href, label).length > 0)) {
                      return <CitationRef n={label} url={href} citation={isCitation} />;
                    }
                    return (
                      <a
                        {...props}
                        target={href.startsWith("http") ? "_blank" : undefined}
                        rel="noopener noreferrer"
                      >
                        {children}
                      </a>
                    );
                  },
                }}
              >
                {collapseReferencesSection(transformVideoEmbeds(value))}
              </ReactMarkdown>
              <ReferencesList content={value} />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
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
