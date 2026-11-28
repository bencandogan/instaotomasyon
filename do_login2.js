const puppeteer = require('/var/www/instaotomasyon/node_modules/puppeteer-core');
const fs = require('fs');

async function login() {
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
  await new Promise(r => setTimeout(r, 1500));

  console.log('Setting React input values...');
  await page.evaluate(() => {
    function setVal(selector, val) {
      const el = document.querySelector(selector);
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(el, val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    setVal('#email', 'candogan12407@gmail.com');
    setVal('#password', '---123can');
  });

  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: '/tmp/inputs_filled.png' });

  console.log('Clicking submit button...');
  await page.click('button[type="submit"]');

  await new Promise(r => setTimeout(r, 8000));
  await page.screenshot({ path: '/tmp/after_submit2.png' });

  const cookies = await page.cookies();
  console.log('Total cookies captured:', cookies.length);
  const cookieNames = cookies.map(c => c.name);
  console.log('Cookie names:', cookieNames);

  const cookieString = cookies.map(c => c.name + '=' + c.value).join('; ');
  fs.writeFileSync('/tmp/pinterest_cookies.txt', cookieString);

  const isAuthed = cookies.some(c => c.name === '_auth' && c.value === '1') || cookies.some(c => c.name === '_pinterest_sess');
  console.log('Is authenticated:', isAuthed);

  await browser.close();
}

login().catch(console.error);
