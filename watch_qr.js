const puppeteer = require('/var/www/instaotomasyon/node_modules/puppeteer-core');
const fs = require('fs');
const { execSync } = require('child_process');

async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,1024']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1024 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');

  console.log('Navigating to login page...');
  await page.goto('https://tr.pinterest.com/login/', { waitUntil: 'networkidle2' });
  await new Promise(r => setTimeout(r, 2000));

  // Crop the QR code
  await page.screenshot({
    path: '/tmp/pinterest_qr_live.png',
    clip: { x: 740, y: 350, width: 250, height: 260 }
  });
  console.log('QR code saved to /tmp/pinterest_qr_live.png');
  fs.writeFileSync('/tmp/qr_ready', '1');

  console.log('Listening for QR scan (waiting for _auth=1)...');
  const start = Date.now();
  let success = false;

  while (Date.now() - start < 180000) { // 3 minutes timeout
    const cookies = await page.cookies();
    const isAuthed = cookies.some(c => c.name === '_auth' && c.value === '1');
    if (isAuthed) {
      console.log('AUTHENTICATION_SUCCESSFUL!');
      const cookieString = cookies.map(c => c.name + '=' + c.value).join('; ');
      fs.writeFileSync('/tmp/pinterest_cookies.txt', cookieString);

      const envPath = '/var/www/instaotomasyon/.env.local';
      let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
      if (envContent.includes('PINTEREST_COOKIES=')) {
        envContent = envContent.replace(/PINTEREST_COOKIES=.*/, 'PINTEREST_COOKIES="' + cookieString.replace(/"/g, '\\"') + '"');
      } else {
        envContent += '\nPINTEREST_COOKIES="' + cookieString.replace(/"/g, '\\"') + '"\n';
      }
      fs.writeFileSync(envPath, envContent);
      console.log('.env.local updated with PINTEREST_COOKIES');

      try {
        execSync('pm2 restart instaotomasyon --update-env', { stdio: 'inherit' });
      } catch (e) {
        console.error('Failed to restart PM2:', e);
      }

      success = true;
      break;
    }
    await new Promise(r => setTimeout(r, 1500));
  }

  if (!success) {
    console.log('QR scan timed out after 3 minutes.');
  }

  await browser.close();
}

main().catch(console.error);
