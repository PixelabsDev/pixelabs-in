import * as React from 'react'

import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from '@react-email/components'

interface MagicLinkEmailProps {
  siteName: string
  confirmationUrl: string
  token?: string
}

export const MagicLinkEmail = ({
  siteName,
  confirmationUrl,
  token,
}: MagicLinkEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your {siteName} sign-in code — expires in 10 minutes</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>Pixelabs<span style={brandDot}>.in</span></Text>
        </Section>

        <Section style={card}>
          <Heading style={h1}>Your sign-in code</Heading>
          <Text style={text}>
            Enter this 6-digit code on the {siteName} sign-in page to finish
            logging in. The code expires in 10 minutes and can only be used once.
          </Text>

          {token && (
            <Section style={codeWrap}>
              <Text style={codeStyle}>{token}</Text>
            </Section>
          )}

          <Hr style={hr} />

          <Text style={smallText}>
            Prefer a link? Tap below to sign in instantly:
          </Text>
          <Link href={confirmationUrl} style={linkStyle}>
            {confirmationUrl}
          </Link>

          <Hr style={hr} />

          <Text style={footer}>
            If you didn't try to sign in, you can safely ignore this email —
            no one can access your account without this code.
          </Text>
        </Section>

        <Text style={legal}>
          Sent by {siteName} · You received this because a sign-in was
          requested for your account.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default MagicLinkEmail

const main = {
  backgroundColor: '#ffffff',
  fontFamily:
    'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
  margin: 0,
  padding: '24px 0',
}
const container = { maxWidth: '560px', margin: '0 auto', padding: '0 16px' }
const brandBar = { padding: '8px 0 20px' }
const brandMark = {
  fontSize: '20px',
  fontWeight: 700 as const,
  color: '#1a1a2e',
  letterSpacing: '-0.01em',
  margin: 0,
}
const brandDot = { color: '#d35a2a' }
const card = {
  backgroundColor: '#fafaf7',
  border: '1px solid #ebe6dd',
  borderRadius: '12px',
  padding: '32px 28px',
}
const h1 = {
  fontSize: '24px',
  fontWeight: 600 as const,
  color: '#1a1a2e',
  letterSpacing: '-0.01em',
  margin: '0 0 12px',
}
const text = {
  fontSize: '15px',
  lineHeight: '1.6',
  color: '#3f3f46',
  margin: '0 0 20px',
}
const codeWrap = {
  textAlign: 'center' as const,
  margin: '8px 0 8px',
}
const codeStyle = {
  display: 'inline-block',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  fontSize: '34px',
  fontWeight: 700 as const,
  letterSpacing: '0.35em',
  color: '#1a1a2e',
  backgroundColor: '#ffffff',
  border: '1px solid #ebe6dd',
  borderRadius: '10px',
  padding: '14px 22px 14px 30px',
  margin: 0,
}
const smallText = {
  fontSize: '13px',
  color: '#71717a',
  margin: '0 0 4px',
}
const linkStyle = {
  fontSize: '13px',
  color: '#d35a2a',
  wordBreak: 'break-all' as const,
}
const hr = {
  borderColor: '#ebe6dd',
  margin: '20px 0 16px',
}
const footer = {
  fontSize: '13px',
  color: '#71717a',
  margin: 0,
}
const legal = {
  fontSize: '12px',
  color: '#a1a1aa',
  textAlign: 'center' as const,
  margin: '20px 0 0',
}
