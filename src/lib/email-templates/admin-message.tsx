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
  subject?: string;
  messageBody?: string;
  senderName?: string;
}

const Email = ({
  siteName = "Pixelabs.in",
  subject = "A message from Pixelabs.in",
  messageBody = "",
  senderName = "Pixelabs team",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{subject}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>
            Pixelabs<span style={brandDot}>.in</span>
          </Text>
        </Section>
        <Section style={card}>
          <Heading style={h1}>{subject}</Heading>
          <Section style={quote}>
            <Text style={quoteText}>{messageBody}</Text>
          </Section>
          <Hr style={hr} />
          <Text style={footer}>— {senderName}</Text>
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
    typeof d.subject === "string" ? d.subject : "A message from Pixelabs.in",
  displayName: "Admin message",
  previewData: {
    siteName: "Pixelabs.in",
    subject: "Quick note from the team",
    messageBody: "Hello — this is a message from the Pixelabs team.",
    senderName: "Akhilesh",
  },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
  margin: 0,
  padding: "24px 0",
};
const container = { maxWidth: "560px", margin: "0 auto", padding: "0 16px" };
const brandBar = { padding: "8px 0 20px" };
const brandMark = {
  fontSize: "20px",
  fontWeight: 700 as const,
  color: "#1a1a2e",
  letterSpacing: "-0.01em",
  margin: 0,
};
const brandDot = { color: "#d35a2a" };
const card = {
  backgroundColor: "#fafaf7",
  border: "1px solid #ebe6dd",
  borderRadius: "12px",
  padding: "32px 28px",
};
const h1 = { fontSize: "22px", fontWeight: 600 as const, color: "#1a1a2e", margin: "0 0 16px" };
const quote = {
  borderLeft: "3px solid #d35a2a",
  backgroundColor: "#ffffff",
  padding: "14px 18px",
  borderRadius: "4px",
  margin: "0 0 16px",
};
const quoteText = {
  fontSize: "15px",
  lineHeight: "1.6",
  color: "#3f3f46",
  margin: 0,
  whiteSpace: "pre-wrap" as const,
};
const hr = { borderColor: "#ebe6dd", margin: "20px 0 14px" };
const footer = { fontSize: "14px", color: "#3f3f46", margin: 0 };
const legal = {
  fontSize: "12px",
  color: "#a1a1aa",
  textAlign: "center" as const,
  margin: "20px 0 0",
};

export default Email;
