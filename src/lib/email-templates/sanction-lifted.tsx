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
}

const Email = ({
  siteName = "Pixelabs.in",
  displayName = "there",
  sanctionLabel = "Account restriction",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Your ${siteName} account restriction has been removed`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>
            Pixelabs<span style={brandDot}>.in</span>
          </Text>
        </Section>
        <Section style={card}>
          <Heading style={h1}>Restriction removed</Heading>
          <Text style={p}>Hi {displayName},</Text>
          <Text style={p}>
            Good news — the <strong>{sanctionLabel}</strong> on your {siteName} account has been
            lifted. Your account is fully active again.
          </Text>
          <Hr style={hr} />
          <Text style={muted}>
            Thanks for being part of the community. Please keep our community guidelines in mind
            while posting.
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
  subject: "Your Pixelabs.in account restriction has been lifted",
  displayName: "Sanction lifted",
  previewData: {
    siteName: "Pixelabs.in",
    displayName: "Alex",
    sanctionLabel: "Temporary ban",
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
const hr = { borderColor: "#e5e7eb", margin: "20px 0" };
const muted = { fontSize: "13px", lineHeight: "20px", color: "#6b7280", margin: 0 };
const legal = {
  fontSize: "12px",
  color: "#9ca3af",
  textAlign: "center" as const,
  margin: "16px 0 0",
};
