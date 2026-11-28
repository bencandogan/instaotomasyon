const puppeteer = require('/var/www/instaotomasyon/node_modules/puppeteer-core');
const fs = require('fs');

async function run() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,1024']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1024 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');

  console.log('Navigating to Pinterest login...');
  await page.goto('https://tr.pinterest.com/login/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));

  // Find QR code image or element
  await page.screenshot({ path: '/tmp/pinterest_qr_full.png' });
  console.log('Saved full login screenshot to /tmp/pinterest_qr_full.png');

  // Let's also crop or clip the QR code if possible
  const qrElement = await page.$('div:has(svg), canvas, img[src*="qr"], div[data-test-id*="qr"]');
  
  console.log('Waiting for user to scan QR code (up to 120s)...');
  const startTime = Date.now();
  let authenticated = false;

  while (Date.now() - startTime < 120000) {
    const cookies = await page.cookies();
    const hasAuth = cookies.some(c => c.name === '_auth' && c.value === '1');
    const hasSess = cookies.some(c => c.name === '_pinterest_sess');
    if (hasAuth || hasSess) {
      console.log('SUCCESS! Authenticated cookies detected!');
      const cookieString = cookies.map(c => c.name + '=' + c.value).join('; ');
      fs.writeFileSync('/tmp/pinterest_cookies.txt', cookieString);
      
      // Update .env.local
      const envPath = '/var/www/instaotomasyon/.env.local';
      let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
      if (envContent.includes('PINTEREST_COOKIES=')) {
        envContent = envContent.replace(/PINTEREST_COOKIES=.*/, 'PINTEREST_COOKIES="' + cookieString.replace(/"/g, '\\"') + '"');
      } else {
        envContent += '\nPINTEREST_COOKIES="' + cookieString.replace(/"/g, '\\"') + '"\n';
      }
      fs.writeFileSync(envPath, envContent);
      authenticated = true;
      break;
    }
    await new Promise(r => setTimeout(r, 2000));
  }

  if (authenticated) {
    console.log('Pinterest QR Login completed successfully!');
    await page.screenshot({ path: '/tmp/qr_after_auth.png' });
  } else {
    console.log('Timeout waiting for QR scan.');
  }

  await browser.close();
}

run().catch(console.error);
