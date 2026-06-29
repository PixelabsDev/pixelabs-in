import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { adminSendCustomEmail } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/email")({
  component: AdminEmailComposer,
});

function AdminEmailComposer() {
  const sendFn = useServerFn(adminSendCustomEmail);
  const [to, setTo] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await sendFn({ data: { recipientEmail: to.trim(), subject: subject.trim(), body: body.trim() } });
      toast.success("Email queued");
      setTo(""); setSubject(""); setBody("");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to send");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <h2 className="font-display text-xl font-semibold">Send email</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Send a one-off email from your Pixelabs.in sender to any address.
      </p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="to">Recipient email</Label>
          <Input id="to" type="email" required value={to} onChange={(e) => setTo(e.target.value)} placeholder="user@example.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="subject">Subject</Label>
          <Input id="subject" required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="body">Message</Label>
          <Textarea id="body" required rows={10} maxLength={10000} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <Button type="submit" disabled={busy || !to.trim() || !subject.trim() || !body.trim()}>
          {busy ? "Sending…" : "Send email"}
        </Button>
      </form>
    </div>
  );
}
