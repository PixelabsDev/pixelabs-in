import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Flag } from "lucide-react";

const REPORT_EMAIL = "akhileshsingh65804@gmail.com";

const REASONS = [
  "Spam or misleading",
  "Harassment or hate",
  "Sexual or violent content",
  "Copyright or IP violation",
  "Misinformation",
  "Other",
];

interface Props {
  targetType: "post" | "comment" | "other";
  targetId?: string;
  targetLabel?: string;
}

export function ReportDialog({ targetType, targetId, targetLabel }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) {
      setBusy(false);
      setOpen(false);
      toast.error("Please sign in to report");
      return;
    }
    const { error } = await supabase.from("reports").insert({
      reporter_id: u.user.id,
      reporter_email: u.user.email ?? null,
      target_type: targetType,
      target_id: targetId ?? null,
      reason,
      details: details.trim() || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);

    // Open mail draft to the report inbox as a backup notification.
    const subject = encodeURIComponent(`[Report] ${targetType}: ${reason}`);
    const body = encodeURIComponent(
      `Reporter: ${u.user.email ?? u.user.id}\n` +
        `Type: ${targetType}\n` +
        `Target ID: ${targetId ?? "—"}\n` +
        `Reference: ${targetLabel ?? (typeof window !== "undefined" ? window.location.href : "")}\n` +
        `Reason: ${reason}\n\nDetails:\n${details || "—"}\n`,
    );
    if (typeof window !== "undefined") {
      window.open(`mailto:${REPORT_EMAIL}?subject=${subject}&body=${body}`, "_blank");
    }
    toast.success("Report submitted. Thank you.");
    setOpen(false);
    setDetails("");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Flag className="mr-1.5 h-4 w-4" /> Report
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report this {targetType}</DialogTitle>
          <DialogDescription>
            Tell us what's wrong. We review every report.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {REASONS.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="report-details">Details (optional)</Label>
            <Textarea
              id="report-details"
              rows={4}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={1000}
              placeholder="Share any context that helps us review."
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? "Sending…" : "Submit report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
