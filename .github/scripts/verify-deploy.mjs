/**
 * Post-deploy verification: probes the environment that was just published and
 * fails the workflow if it is serving 5xx or the error page.
 *
 * Without this, a broken deploy stays green in Actions and is only noticed by
 * the uptime monitor (which is how the 2026-11-04 outage surfaced).
 */
const TARGET = process.env.VERIFY_TARGET;
const ROUTES = (process.env.VERIFY_ROUTES ?? "/,/articles,/auth,/guidelines,/version.txt")
  .split(",")
  .map((r) => r.trim())
  .filter(Boolean);
const ATTEMPTS = Number(process.env.VERIFY_ATTEMPTS ?? 8);
const DELAY_MS = Number(process.env.VERIFY_DELAY_MS ?? 15_000);
const EXPECTED_SHA = process.env.EXPECTED_SHA ?? "";
const ERROR_MARKER = "This page didn't load";

if (!TARGET) {
  console.error("VERIFY_TARGET is required");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(route) {
  try {
    const res = await fetch(TARGET + route, {
      redirect: "manual",
      headers: { accept: route.endsWith(".txt") ? "*/*" : "text/html" },
      signal: AbortSignal.timeout(30_000),
    });
    const body = await res.text();
    return {
      route,
      status: res.status,
      body,
      ok: res.status < 500 && !body.includes(ERROR_MARKER),
    };
  } catch (error) {
    return { route, status: 0, body: "", ok: false, error: String(error) };
  }
}

let last = [];
for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
  last = [];
  for (const route of ROUTES) last.push(await check(route));

  const versionRow = last.find((r) => r.route === "/version.txt");
  const versionOk =
    !EXPECTED_SHA || !versionRow || versionRow.body.trim().startsWith(EXPECTED_SHA.slice(0, 12));
  const allOk = last.every((r) => r.ok) && versionOk;

  console.log(
    `attempt ${attempt}/${ATTEMPTS}: ` + last.map((r) => `${r.route}=${r.status}`).join(" "),
  );
  if (allOk) {
    if (versionRow) console.log(`version.txt: ${versionRow.body.trim().slice(0, 12)}`);
    console.log("Deployed environment is healthy.");
    process.exit(0);
  }
  if (attempt < ATTEMPTS) await sleep(DELAY_MS);
}

console.error("\nDeployed environment is NOT healthy:");
for (const r of last) {
  console.error(`  ${r.route} -> ${r.status}${r.error ? " " + r.error : ""}`);
}
process.exit(1);
