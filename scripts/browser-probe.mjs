import puppeteer from 'puppeteer';

const ORIGIN = 'https://web.pixelabs.in';

const browser = await puppeteer.launch({
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-blink-features=AutomationControlled',
    '--disable-dev-shm-usage',
  ],
});

const page = await browser.newPage();
await page.setUserAgent(
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36',
);

const captured = [];
page.on('response', async (res) => {
  const url = res.url();
  if (!url.includes('/_serverFn')) return;
  let bodySnippet = '<n/a>';
  try {
    const body = await res.text();
    bodySnippet = body.slice(0, 300);
  } catch (e) {
    bodySnippet = '<body read error: ' + e.message + '>';
  }
  const entry = {
    url,
    status: res.status(),
    contentType: res.headers()['content-type'] ?? null,
    xTssSerialized: res.headers()['x-tss-serialized'] ?? null,
    cfMitigated: res.headers()['cf-mitigated'] ?? null,
    bodySnippet,
  };
  captured.push(entry);
  console.log('SERVERFN RESPONSE:', JSON.stringify(entry, null, 2));
});

page.on('console', (msg) => {
  if (msg.type() === 'error' || msg.type() === 'warning') {
    console.log('PAGE ' + msg.type().toUpperCase() + ':', msg.text().slice(0, 400));
  }
});

page.on('pageerror', (err) => {
  console.log('PAGE ERROR:', String(err).slice(0, 400));
});

console.log('Navigating to', ORIGIN + '/support ...');
try {
  await page.goto(ORIGIN + '/support', { waitUntil: 'networkidle2', timeout: 60000 });
} catch (e) {
  console.log('goto error:', e.message);
}

// Give Cloudflare challenge time to auto-solve if presented
await new Promise((r) => setTimeout(r, 10000));

const title = await page.title().catch(() => '<n/a>');
console.log('PAGE TITLE:', title);
console.log('PAGE URL:', page.url());

// wait extra for the app to settle and fire its serverFn calls
await new Promise((r) => setTimeout(r, 10000));

const bodyText = await page
  .evaluate(() => document.body?.innerText?.slice(0, 600))
  .catch(() => '<n/a>');
console.log('BODY TEXT SNIPPET:', JSON.stringify(bodyText));

await page.screenshot({ path: '/tmp/support-page.png', fullPage: false }).catch(() => {});
console.log('CAPTURED SERVERFN CALLS:', captured.length);

await browser.close();
console.log('Browser probe complete.');
