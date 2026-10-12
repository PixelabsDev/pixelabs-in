import * as React from "react";
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  siteName?: string;
  displayName?: string;
  sanctionLabel?: string;
  reason?: string;
  expiresAt?: string;
}

const Email = ({
  siteName = "Pixelabs.in",
  displayName = "there",
  sanctionLabel = "Account restriction",
  reason = "",
  expiresAt = "",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${sanctionLabel} applied to your ${siteName} account`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>
            Pixelabs<span style={brandDot}>.in</span>
          </Text>
        </Section>
        <Section style={card}>
          <Heading style={h1}>{sanctionLabel}</Heading>
          <Text style={p}>Hi {displayName},</Text>
          <Text style={p}>
            A moderation action has been applied to your {siteName} account:{" "}
            <strong>{sanctionLabel}</strong>.
          </Text>
          {reason ? (
            <Section style={quote}>
              <Text style={quoteLabel}>Reason</Text>
              <Text style={quoteText}>{reason}</Text>
            </Section>
          ) : null}
          {expiresAt ? (
            <Text style={p}>
              This restriction is scheduled to end on <strong>{expiresAt}</strong>.
            </Text>
          ) : null}
          <Hr style={hr} />
          <Text style={muted}>
            If you believe this was a mistake, you can open a support ticket from your account and
            our team will review it.
          </Text>
        </Section>
        <Text style={legal}>
          Sent by {siteName}. Please do not reply to this email — replies are not monitored.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, unknown>) =>
    `${typeof d.sanctionLabel === "string" ? d.sanctionLabel : "Account restriction"} on your Pixelabs.in account`,
  displayName: "Sanction applied",
  previewData: {
    siteName: "Pixelabs.in",
    displayName: "Alex",
    sanctionLabel: "Temporary ban",
    reason: "Repeated spam posts.",
    expiresAt: "12 August 2026",
  },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
  margin: 0,
  padding: "24px 0",
};
const container = { maxWidth: "560px", margin: "0 auto", padding: "0 16px" };
const brandBar = { padding: "0 0 16px" };
const brandMark = { fontSize: "18px", fontWeight: 700, color: "#111827", margin: 0 };
const brandDot = { color: "#6b7280" };
const card = { border: "1px solid #e5e7eb", borderRadius: "12px", padding: "24px" };
const h1 = { fontSize: "20px", fontWeight: 700, color: "#111827", margin: "0 0 12px" };
const p = { fontSize: "15px", lineHeight: "24px", color: "#374151", margin: "0 0 12px" };
const quote = {
  backgroundColor: "#f9fafb",
  borderLeft: "3px solid #d1d5db",
  borderRadius: "6px",
  padding: "12px 16px",
  margin: "0 0 12px",
};
const quoteLabel = {
  fontSize: "11px",
  textTransform: "uppercase" as const,
  letterSpacing: "0.06em",
  color: "#6b7280",
  margin: "0 0 4px",
};
const quoteText = {
  fontSize: "15px",
  lineHeight: "24px",
  color: "#374151",
  margin: 0,
  whiteSpace: "pre-wrap" as const,
};
const hr = { borderColor: "#e5e7eb", margin: "20px 0" };
const muted = { fontSize: "13px", lineHeight: "20px", color: "#6b7280", margin: 0 };
const legal = {
  fontSize: "12px",
  color: "#9ca3af",
  textAlign: "center" as const,
  margin: "16px 0 0",
};
