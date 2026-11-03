import { memo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, PenLine, X, Loader2, Lock, BarChart3 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { uploadPublicImage } from "@/lib/media-upload";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/Avatar";
import type { Category } from "@/lib/feed";
import { notifyPublishedContent } from "@/lib/publish-notifications.functions";
import { notifyNoteReply } from "@/lib/notify.functions";
import { compressImage, UPLOAD_CACHE_CONTROL } from "@/lib/image-compress";

const MAX_LEN = 1000;

// M12: the accept="image/*" dialog hint is trivially bypassed by picking
// "All files" — validate type and size explicitly before uploading to the
// CDN, matching the article editors' policy (JPEG/PNG/WebP/GIF, max 8 MB).
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const OK_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

// ⚡ Bolt Optimization:
// Wrapped Composer in React.memo() to prevent unnecessary re-renders.
// The Composer is used at the top of the feed and in replies. Preventing it from re-rendering
// when the parent components (like Feed or Post/Note pages) re-render saves CPU cycles,
// especially since Composer manages a lot of its own internal state (text, uploads, etc).
// Expected Impact: Faster parent re-renders and smoother typing in the composer when parent state changes.
export const Composer = memo(function Composer({
  categories,
  parentId,
  placeholder = "What's on your mind?",
  onPosted,
}: {
  categories?: Category[];
  parentId?: string;
  placeholder?: string;
  onPosted?: () => void;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [body, setBody] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [categoryId, setCategoryId] = useState<string>("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pollOptions, setPollOptions] = useState<string[] | null>(null);

  if (!user) {
    return (
      <div className="rounded-2xl border border-border bg-card p-5 text-center">
        <p className="text-sm text-muted-foreground">
          Sign in to share a thought or publish an article.
        </p>
        <Button asChild className="mt-3 rounded-xl">
          <Link to="/auth">Sign in</Link>
        </Button>
      </div>
    );
  }

  async function pickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    if (images.length >= 4) return toast.error("Up to 4 images per post.");
    if (!OK_IMAGE_TYPES.includes(file.type)) {
      return toast.error("Only JPEG, PNG, WebP, or GIF images are allowed.");
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return toast.error("Image is too large (max 8 MB).");
    }
    setUploading(true);
    try {
      const optimized = await compressImage(file);
      const url = await uploadPublicImage(optimized, optimized.name);
      setImages((prev) => [...prev, url]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || !user) return;
    setBusy(true);
    try {
      const { data: created, error } = await supabase
        .from("notes")
        .insert({
          author_id: user.id,
          body: body.trim().slice(0, MAX_LEN),
          image_urls: images,
          category_id: categoryId || null,
          parent_id: parentId ?? null,
          is_private: isPrivate,
        })
        .select("id")
        .single();
      if (error) throw error;

      const choices = (pollOptions ?? []).map((l) => l.trim()).filter(Boolean);
      if (created && choices.length >= 2) {
        const { error: pollError } = await supabase.from("poll_options").insert(
          choices.map((label, position) => ({
            note_id: created.id,
            label: label.slice(0, 80),
            position,
          })),
        );
        if (pollError) throw pollError;
      }

      if (created && parentId && !isPrivate) {
        void notifyNoteReply({
          data: { parentNoteId: parentId, preview: body.trim().slice(0, 300) },
        }).catch(() => undefined);
      }

      if (created && !parentId && !isPrivate) {
        try {
          await notifyPublishedContent({ data: { kind: "note", id: created.id } });
        } catch (notificationError) {
          console.warn("Post saved, but its push broadcast failed", notificationError);
        }
      }

      setPollOptions(null);
      setBody("");
      setImages([]);
      setCategoryId("");
      setIsPrivate(false);
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
      if (parentId) await queryClient.invalidateQueries({ queryKey: ["note", parentId] });
      toast.success(parentId ? "Reply posted." : "Posted.");
      onPosted?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't post");
    } finally {
      setBusy(false);
    }
  }

  const remaining = MAX_LEN - body.length;

  return (
    <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-4">
      <div className="flex gap-3">
        <Avatar
          profile={{ display_name: user.email ?? null }}
          className="hidden h-10 w-10 shrink-0 sm:block"
        />
        <div className="min-w-0 flex-1">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, MAX_LEN))}
            placeholder={placeholder}
            rows={body.length > 90 ? 4 : 2}
            className="w-full resize-none bg-transparent text-[0.95rem] leading-relaxed outline-none placeholder:text-muted-foreground"
          />

          {images.length > 0 && (
            <div className="mt-2 grid grid-cols-2 gap-2">
              {images.map((url) => (
                <div key={url} className="relative overflow-hidden rounded-xl border border-border">
                  <img src={url} alt="" className="h-32 w-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => setImages((p) => p.filter((u) => u !== url))}
                    className="absolute right-1.5 top-1.5 rounded-full bg-background/85 p-1 text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {pollOptions && (
            <div className="mt-3 space-y-2 rounded-xl border border-border p-3">
              {pollOptions.map((value, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    value={value}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        (prev ?? []).map((v, idx) => (idx === i ? e.target.value.slice(0, 80) : v)),
                      )
                    }
                    placeholder={`Choice ${i + 1}`}
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm outline-none"
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      aria-label="Remove choice"
                      onClick={() =>
                        setPollOptions((prev) => (prev ?? []).filter((_, idx) => idx !== i))
                      }
                      className="rounded-full p-1 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              <div className="flex items-center gap-3">
                {pollOptions.length < 4 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...(prev ?? []), ""])}
                    className="text-xs font-medium text-primary"
                  >
                    Add choice
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPollOptions(null)}
                  className="text-xs text-muted-foreground"
                >
                  Remove poll
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickImage} />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 rounded-lg"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ImagePlus className="h-4 w-4" />
              )}{" "}
              Photo
            </Button>

            {!parentId && (
              <Button
                type="button"
                variant={pollOptions ? "secondary" : "ghost"}
                size="sm"
                className="gap-1.5 rounded-lg"
                onClick={() => setPollOptions((prev) => (prev ? null : ["", ""]))}
              >
                <BarChart3 className="h-4 w-4" /> Poll
              </Button>
            )}

            {!parentId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5 rounded-lg"
                onClick={() => navigate({ to: "/new" })}
              >
                <PenLine className="h-4 w-4" /> Write article
              </Button>
            )}

            {!parentId && categories && categories.length > 0 && (
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-muted-foreground"
              >
                <option value="">Topic</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}

            {!parentId && (
              <Button
                type="button"
                variant={isPrivate ? "secondary" : "ghost"}
                size="sm"
                className="gap-1.5 rounded-lg"
                onClick={() => setIsPrivate((v) => !v)}
              >
                <Lock className="h-4 w-4" /> {isPrivate ? "Only me" : "Public"}
              </Button>
            )}

            <span className="ml-auto flex items-center gap-3">
              {body.length > 0 && (
                <span
                  className={
                    remaining < 60 ? "text-xs text-destructive" : "text-xs text-muted-foreground"
                  }
                >
                  {remaining}
                </span>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={busy || !body.trim()}
                className="rounded-xl px-5"
              >
                {busy ? "Posting…" : parentId ? "Reply" : "Post"}
              </Button>
            </span>
          </div>
        </div>
      </div>
    </form>
  );
});
