const puppeteer = require('/var/www/instaotomasyon/node_modules/puppeteer-core');

async function test() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,1024']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1024 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');

  const raw = 'csrftoken=1eb55546a761e31a1ae90ad7fcc12c55; _b="AZJhtwyGhGBNO4jdYrkA4+89SDd9x0fhLR6x8/rTtVhPATVNZhMGoeLbZ1F2+TfR5bc="; _pinterest_cm=TWc9PSZxQ3lESzQ0UlJQeU15YjJXTVdOQnJYRld1cjFkRU9Rci9Cc1JrVXRKdno1WmZFYUo3cWV';
  const cookies = [];
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    let val = part.slice(idx + 1).trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    cookies.push({
      name: part.slice(0, idx).trim(),
      value: val,
      domain: '.pinterest.com',
      path: '/'
    });
  }
  await page.setCookie(...cookies);

  console.log('Navigating with cookies...');
  await page.goto('https://tr.pinterest.com/pin/1083256516653451643/', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: '/tmp/cookie_test.png' });
  
  const res = await page.evaluate(async () => {
    const csrf = (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || '';
    const r = await fetch('/_/graphql/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrf,
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-GraphQL-Name': 'GatedCloseupRelatedPinsFeedQuery',
        'X-Pinterest-Source-Url': '/pin/1083256516653451643/'
      },
      body: JSON.stringify({
        queryHash: '22d4b5f01f07c1be71875fc3555a98a630cb701ea7090b818d4dc456325515e6',
        variables: { pinId: '1083256516653451643', count: 50 }
      })
    });
    return await r.json();
  });
  console.log('Res:', JSON.stringify(res, null, 2).slice(0, 500));
  await browser.close();
}
test().catch(console.error);
