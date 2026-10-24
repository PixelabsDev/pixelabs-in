## 2024-10-24 - Do not load all env vars globally in Vite builds
**Vulnerability:** Loading all env vars unconditionally via `loadEnv(..., "")` and injecting them into `process.env` in `vite.config.ts`.
**Learning:** This exposes backend secrets globally during the client build process, increasing the risk of leaking secrets via plugins or custom build scripts.
**Prevention:** Avoid injecting full `.env` contents globally. Instead, only expose required client variables via `VITE_` prefix and explicitly access server secrets strictly within backend/server-side code.
