/**
 * Pre-deploy SSR smoke test.
 *
 * Why this exists: on 2026-11-04 a dependency sweep passed lint, unit tests, the
 * audit, the build and the Azure deploy — and then served HTTP 500 on every page,
 * because none of those steps ever renders a page. This boots the built server on
 * the runner and requests real routes, so a runtime break fails the pipeline
 * instead of production.
 *
 * Exits non-zero on: a 5xx, the error page body, or a server that never comes up.
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = process.env.SMOKE_PORT ?? "3000";
const BASE = `http://127.0.0.1:${PORT}`;
const ROUTES = (process.env.SMOKE_ROUTES ?? "/,/articles,/auth,/guidelines,/api/v1/posts/")
  .split(",")
  .map((r) => r.trim())
  .filter(Boolean);
const ERROR_MARKER = "This page didn't load";
const BOOT_TIMEOUT_MS = Number(process.env.SMOKE_BOOT_TIMEOUT_MS ?? 90_000);

let log = "";
const child = spawn(process.execPath, [".output/server/index.mjs"], {
  env: { ...process.env, PORT, NITRO_PORT: PORT, HOST: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => (log += d.toString()));
child.stderr.on("data", (d) => (log += d.toString()));

function stop() {
  try {
    child.kill("SIGTERM");
  } catch {}
}

async function waitForBoot() {
  const started = Date.now();
  while (Date.now() - started < BOOT_TIMEOUT_MS) {
    if (child.exitCode !== null) return false;
    try {
      await fetch(`${BASE}/`, { redirect: "manual" });
      return true;
    } catch {
      await sleep(1000);
    }
  }
  return false;
}

async function probe(route) {
  try {
    const res = await fetch(BASE + route, {
      redirect: "manual",
      headers: { accept: "text/html" },
      signal: AbortSignal.timeout(30_000),
    });
    const body = await res.text();
    const servedErrorPage = body.includes(ERROR_MARKER);
    return { route, status: res.status, bytes: body.length, servedErrorPage };
  } catch (error) {
    return { route, status: 0, bytes: 0, servedErrorPage: false, error: String(error) };
  }
}

const booted = await waitForBoot();
if (!booted) {
  stop();
  console.error("SSR server did not answer within", BOOT_TIMEOUT_MS, "ms");
  console.error("--- server log (tail) ---");
  console.error(log.split("\n").slice(-60).join("\n"));
  process.exit(1);
}

const results = [];
for (const route of ROUTES) results.push(await probe(route));
stop();

let failed = 0;
console.log("route                     status   bytes   verdict");
for (const r of results) {
  const bad = r.status === 0 || r.status >= 500 || r.servedErrorPage;
  if (bad) failed += 1;
  const verdict = bad ? "FAIL" : "ok";
  console.log(
    `${r.route.padEnd(24)}  ${String(r.status).padEnd(6)}  ${String(r.bytes).padEnd(6)}  ${verdict}`,
  );
}

if (failed > 0) {
  console.error(`\n${failed} of ${results.length} routes failed the SSR smoke test.`);
  console.error("--- server log (tail) ---");
  console.error(log.split("\n").slice(-80).join("\n"));
  process.exit(1);
}

console.log(`\nAll ${results.length} routes rendered.`);
