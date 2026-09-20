# Pixelabs.in

Pixelabs.in — a blogging and social platform. Share thoughts, publish
articles, and engage through comments, likes, and more.

**Live site**: https://web.pixelabs.in

## Tech Stack

- **Frontend** — React + TanStack Start, Tailwind CSS
- **Backend & Auth** — Supabase (Postgres, RLS, Auth)
- **Media storage** — Cloudflare R2 (presigned uploads, CDN-cached)
- **AI** — Cloudflare Workers AI (bge-m3 embeddings for recommendations and semantic search)
- **Hosting** — Azure Static Web Apps

## Development

You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
