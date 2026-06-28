import * as React from 'react'

import {
  Body,
  Button,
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

interface RecoveryEmailProps {
  siteName: string
  confirmationUrl: string
}

export const RecoveryEmail = ({
  siteName,
  confirmationUrl,
}: RecoveryEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Reset your {siteName} password — link expires in 1 hour</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={brandBar}>
          <Text style={brandMark}>Pixelabs<span style={brandDot}>.in</span></Text>
        </Section>

        <Section style={card}>
          <Heading style={h1}>Reset your password</Heading>
          <Text style={text}>
            Someone — hopefully you — asked to reset the password on your
            {' '}{siteName} account. Tap the button below to choose a new one.
            The link expires in 1 hour and can only be used once.
          </Text>

          <Section style={buttonWrap}>
            <Button style={button} href={confirmationUrl}>
              Set a new password
            </Button>
          </Section>

          <Text style={smallText}>
            Button not working? Paste this link into your browser:
          </Text>
          <Link href={confirmationUrl} style={linkStyle}>
            {confirmationUrl}
          </Link>

          <Hr style={hr} />

          <Text style={footer}>
            If you didn't request this, you can safely ignore this email — your
            password won't change.
          </Text>
        </Section>

        <Text style={legal}>
          Sent by {siteName} · You received this because a password reset was
          requested for your account.
        </Text>
      </Container>
    </Body>
  </Html>
)

export default RecoveryEmail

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
  margin: '0 0 24px',
}
const buttonWrap = { margin: '4px 0 24px' }
const button = {
  backgroundColor: '#d35a2a',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: 600 as const,
  borderRadius: '999px',
  padding: '13px 24px',
  textDecoration: 'none',
  display: 'inline-block',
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
  margin: '24px 0 16px',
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
