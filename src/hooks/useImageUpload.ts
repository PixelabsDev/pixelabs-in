import { useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "@/lib/image-compress";
import { uploadPublicImage } from "@/lib/media-upload";

export function useImageUpload({
  onUploadSuccess,
}: {
  onUploadSuccess: (url: string, alt: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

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
      onUploadSuccess(url, alt);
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

  return {
    uploading,
    fileInputRef,
    triggerUpload,
    onFilePicked,
    onPasteImage,
  };
}
