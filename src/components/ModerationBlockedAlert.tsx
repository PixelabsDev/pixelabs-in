import { Link } from "@tanstack/react-router";
import { ShieldAlert, ArrowRight } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { buildSupportAppealParams } from "@/lib/clairic-post";

interface Props {
  title: string;
  reason: string;
  confidence?: number;
  postId?: string | null;
  slug?: string | null;
}

export function ModerationBlockedAlert({ title, reason, confidence, postId, slug }: Props) {
  const appeal = buildSupportAppealParams({ title, reason, postId, slug });

  return (
    <Alert variant="destructive" className="border-destructive/40 bg-destructive/5 text-foreground">
      <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />
      <AlertTitle className="font-display text-sm font-semibold text-foreground">
        Publication held by automated content safety checks
      </AlertTitle>
      <AlertDescription className="mt-2 space-y-3 text-sm text-muted-foreground">
        <p>
          This post was not published publicly and is held privately because it appears to violate
          our{" "}
          <Link
            to="/guidelines"
            className="font-medium text-foreground underline underline-offset-2"
          >
            Community Guidelines
          </Link>
          .
        </p>
        <div className="rounded-md border border-border bg-card px-3 py-2.5 text-xs text-foreground">
          <div>
            <span className="font-medium">Reason:</span> {reason}
          </div>
          {typeof confidence === "number" && (
            <div className="mt-1 text-muted-foreground">
              Confidence score: {(confidence * 100).toFixed(0)}%
              {postId ? ` · Reference ID: ${postId}` : ""}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button asChild size="sm" variant="default" className="rounded-full">
            <Link to="/support/new" search={appeal}>
              Request review via Support
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
          <span className="text-xs text-muted-foreground">
            Or email <strong className="font-medium text-foreground">hello@pixelabs.in</strong> with
            your reference ID.
          </span>
        </div>
      </AlertDescription>
    </Alert>
  );
}
