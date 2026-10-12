import * as React from "react";
import { Body, Container, Head, Html, Preview, Text } from "@react-email/components";
import type { TemplateEntry } from "./registry";

interface Props {
  subject?: string;
  message?: string;
  adminName?: string;
}

const Email = ({
  subject = "Re: your message",
  message = "",
  adminName = "Pixelabs Support",
}: Props) => {
  const lines = (message || "").split("\n");
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{subject}</Preview>
      <Body style={main}>
        <Container style={container}>
          {lines.map((line, i) => (
            <Text key={i} style={text}>
              {line.length === 0 ? "\u00A0" : line}
            </Text>
          ))}
          <Text style={signature}>
            — {adminName}
            <br />
            hello@pixelabs.in
          </Text>
        </Container>
      </Body>
    </Html>
  );
};

export const template = {
  component: Email,
  subject: (d: Record<string, unknown>) =>
    typeof d.subject === "string" ? d.subject : "Re: your message",
  displayName: "Inbox reply",
  previewData: {
    subject: "Re: Login issue",
    message:
      "Hi Vishal,\n\nWe have looked into your account and reset the session. Please try logging in again.\n\nThanks!",
    adminName: "Akhilesh",
  },
} satisfies TemplateEntry;

const main = {
  backgroundColor: "#ffffff",
  fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
  margin: 0,
  padding: "24px 0",
};
const container = { maxWidth: "600px", margin: "0 auto", padding: "0 20px" };
const text = { fontSize: "15px", lineHeight: "1.6", color: "#1a1a2e", margin: "0 0 8px" };
const signature = { fontSize: "14px", lineHeight: "1.6", color: "#52525b", margin: "24px 0 0" };

export default Email;
