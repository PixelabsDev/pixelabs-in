## Goal
Produce a downloadable PDF security report for pixelabs.in containing current scan results.

## Current state (verified)
Stored scan results were just loaded: all six scanners (agent security, app MCP, connector security, Supabase, Supabase advisors, supply chain) currently report **zero open findings**, but five of the six are marked stale (`up_to_date: false`) — they predate the latest fixes. So the report must be built on fresh scans, not the cached ones.

## Steps
1. Refresh the data:
   - Run the backend security scan (RLS, policies, exposed data).
   - Run the database linter (security/config advisors).
   - Run the dependency scan (npm audit, high/critical).
   - Re-read stored findings so any persisted/ignored items are included.
2. Build the PDF with Python + ReportLab:
   - Cover block: project name, report date, scope, overall posture summary.
   - Summary table: scanner, last run timestamp, counts by severity.
   - Findings section: one entry per finding (title, severity, scanner, affected object, description, recommended fix). If a scanner is clean, state that explicitly.
   - Appendix: previously resolved/ignored items with the reason, plus scan methodology and limitations note (automated scanners are not penetration testing).
   - Styling matched to the site's look; Unicode-safe font registration.
3. QA: render every page to images, inspect each for clipped/overlapping text, table alignment and blank pages; fix and re-render until clean.
4. Save to `/mnt/documents/pixelabs-security-report.pdf` and surface it as a downloadable artifact.

## Technical notes
- Report generation is a one-off script under `/tmp`; no application code changes.
- No database or app configuration is modified — scans are read-only.
