import type { ComponentType } from 'react'
import { template as supportReply } from './support-reply'
import { template as adminMessage } from './admin-message'
import { template as inboxReply } from './inbox-reply'
import { template as sanctionApplied } from './sanction-applied'
import { template as sanctionLifted } from './sanction-lifted'

export interface TemplateEntry {
  component: ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  displayName?: string
  previewData?: Record<string, any>
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string
}

export const TEMPLATES: Record<string, TemplateEntry> = {
  'support-reply': supportReply,
  'admin-message': adminMessage,
  'inbox-reply': inboxReply,
  'sanction-applied': sanctionApplied,
  'sanction-lifted': sanctionLifted,
}
