import { useEffect, useRef, useState } from "react";
import { Download, FileText, Loader2, Paperclip, Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { decryptBytesFromPeer, decryptFromPeer } from "@/lib/e2ee";
import { getDmAttachmentUrl } from "@/lib/messages.functions";
import type { DMAttachment, PublicJwk } from "@/lib/messages.functions";

function prettySize(bytes: number) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Renders an end-to-end encrypted attachment: the ciphertext is downloaded
 * with a short-lived signed URL and decrypted in the browser, then shown from
 * an in-memory blob URL. PDFs open in an in-app viewer (the browser's built-in
 * PDF engine) so nothing ever leaves the device unencrypted.
 */
export function DmAttachment({
  messageId,
  attachment,
  partnerKey,
  mine,
}: {
  messageId: string;
  attachment: DMAttachment;
  partnerKey: PublicJwk | null;
  mine: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState<string>("Attachment");
  const [pdfOpen, setPdfOpen] = useState(false);
  const urlRef = useRef<string | null>(null);

  const autoLoad = attachment.kind === "image" || attachment.kind === "audio";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [ct, iv] = attachment.name.split(".");
      if (!ct || !iv) return;
      const plain = await decryptFromPeer(partnerKey as JsonWebKey | null, ct, iv);
      if (!cancelled && plain) setName(plain);
    })();
    return () => {
      cancelled = true;
    };
  }, [attachment.name, partnerKey]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  async function load() {
    if (url || loading) return;
    setLoading(true);
    try {
      const { url: signed } = await getDmAttachmentUrl({ data: { messageId } });
      const response = await fetch(signed);
      if (!response.ok) throw new Error("Download failed.");
      const sealed = await response.arrayBuffer();
      const opened = await decryptBytesFromPeer(partnerKey as JsonWebKey | null, sealed, attachment.iv);
      if (!opened) throw new Error("This file can only be opened on the device it was sent to.");
      const blobUrl = URL.createObjectURL(new Blob([opened], { type: attachment.mime }));
      urlRef.current = blobUrl;
      setUrl(blobUrl);
    } catch (error) {
      setFailed(true);
      toast.error(error instanceof Error ? error.message : "Could not open this file.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (autoLoad) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, messageId, partnerKey]);

  const meta = `${attachment.kind.toUpperCase()} · ${prettySize(attachment.size)}`;

  if (url && attachment.kind === "image") {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block">
        <img
          src={url}
          alt={name}
          loading="lazy"
          className="max-h-72 w-full rounded-xl object-cover"
        />
      </a>
    );
  }

  if (url && attachment.kind === "video") {
    return <video src={url} controls playsInline className="max-h-80 w-full rounded-xl bg-black" />;
  }

  if (url && attachment.kind === "audio") {
    return <audio src={url} controls className="w-full" />;
  }

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-xl border p-2",
        mine ? "border-primary-foreground/30 bg-primary-foreground/10" : "border-border bg-muted/40",
      )}
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-background/70 text-foreground">
        {attachment.kind === "pdf" ? (
          <FileText className="h-4 w-4" />
        ) : attachment.kind === "video" ? (
          <Play className="h-4 w-4" />
        ) : (
          <Paperclip className="h-4 w-4" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium">{name}</span>
        <span className="block text-[0.65rem] opacity-70">{meta}</span>
      </span>

      {url ? (
        <>
          {attachment.kind === "pdf" && (
            <Button size="sm" variant="secondary" className="h-8" onClick={() => setPdfOpen(true)}>
              Open
            </Button>
          )}
          <a href={url} download={name} aria-label={`Download ${name}`}>
            <Button size="icon" variant="ghost" className="h-8 w-8" asChild={false}>
              <Download className="h-4 w-4" />
            </Button>
          </a>
        </>
      ) : (
        <Button size="sm" variant="secondary" className="h-8" disabled={loading || failed} onClick={load}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : failed ? "Unavailable" : "Load"}
        </Button>
      )}

      <Dialog open={pdfOpen} onOpenChange={setPdfOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle className="truncate text-sm">{name}</DialogTitle>
          </DialogHeader>
          {url && <iframe src={url} title={name} className="h-[70vh] w-full rounded-lg border border-border" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
