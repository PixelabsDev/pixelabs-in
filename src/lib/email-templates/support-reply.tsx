import * as React from "react";
import {
  Body,
  Button,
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
  ticketTitle?: string;
  ticketUrl?: string;
  replyPreview?: string;
  adminName?: string;
}

const Email = ({
  siteName = "Pixelabs.in",
  ticketTitle = "Your support ticket",
  ticketUrl = "https://pixelabs.in/support",
  replyPreview = "A new reply was posted on your ticket.",
  adminName = "Pixelabs support",
}: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`New reply on: ${ticketTitle}`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>
            Pixelabs<span style={brandDot}>.in</span>
          </Text>
        </Section>
        <Section style={card}>
          <Heading style={h1}>New reply on your ticket</Heading>
          <Text style={text}>
            <strong>{adminName}</strong> replied on <em>{ticketTitle}</em>.
          </Text>
          <Section style={quote}>
            <Text style={quoteText}>{replyPreview}</Text>
          </Section>
          <Section style={buttonWrap}>
            <Button style={button} href={ticketUrl}>
              Open ticket
            </Button>
          </Section>
          <Hr style={hr} />
          <Text style={footer}>
            Please reply on the support page on {siteName}. Replies sent back to this email address
            are <strong>not monitored</strong>.
          </Text>
        </Section>
        <Text style={legal}>
          Sent by {siteName} · You received this because you opened a support ticket on your
          account.
        </Text>
      </Container>
    </Body>
  </Html>
);

export const template = {
  component: Email,
  subject: (d: Record<string, unknown>) =>
    `New reply: ${typeof d.ticketTitle === "string" ? d.ticketTitle : "your support ticket"}`,
  displayName: "Support reply",
  previewData: {
    siteName: "Pixelabs.in",
    ticketTitle: "Cannot upload cover image",
    ticketUrl: "https://pixelabs.in/support",
    replyPreview: "Thanks for the report — we just shipped a fix, please retry.",
    adminName: "Akhilesh",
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
const h1 = { fontSize: "22px", fontWeight: 600 as const, color: "#1a1a2e", margin: "0 0 12px" };
const text = { fontSize: "15px", lineHeight: "1.6", color: "#3f3f46", margin: "0 0 20px" };
const quote = {
  borderLeft: "3px solid #d35a2a",
  backgroundColor: "#ffffff",
  padding: "12px 16px",
  borderRadius: "4px",
  margin: "0 0 20px",
};
const quoteText = {
  fontSize: "14px",
  lineHeight: "1.6",
  color: "#3f3f46",
  margin: 0,
  whiteSpace: "pre-wrap" as const,
};
const buttonWrap = { margin: "4px 0 20px" };
const button = {
  backgroundColor: "#d35a2a",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: 600 as const,
  borderRadius: "999px",
  padding: "13px 24px",
  textDecoration: "none",
  display: "inline-block",
};
const hr = { borderColor: "#ebe6dd", margin: "20px 0 14px" };
const footer = { fontSize: "13px", color: "#71717a", margin: 0 };
const legal = {
  fontSize: "12px",
  color: "#a1a1aa",
  textAlign: "center" as const,
  margin: "20px 0 0",
};

export default Email;
