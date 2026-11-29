const puppeteer = require('puppeteer-core');

async function detect() {
  console.log('[DETECT] Giriş yapılan Instagram hesabının kullanıcı adı tespit ediliyor...');
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    userDataDir: '/var/www/instaotomasyon/browser_profiles/acc-main',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1280,900']
  });

  try {
    const page = await browser.newPage();
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');
    await page.goto('https://www.instagram.com/', { waitUntil: 'networkidle2', timeout: 35000 });

    const info = await page.evaluate(async () => {
      // 1. Profil linkini bul (navigasyon menüsünde /username/ şeklinde yer alır)
      const allLinks = Array.from(document.querySelectorAll('a[href^="/"]')).map(a => a.getAttribute('href'));
      const profileLinks = allLinks.filter(l => 
        l && 
        l.length > 2 && 
        !['/', '/explore/', '/reels/', '/direct/inbox/', '/your_activity/', '/accounts/edit/', '/stories/'].some(x => l.startsWith(x)) &&
        !l.includes('?') &&
        l.endsWith('/')
      );

      // 2. Local storage ve cookies
      let rawUserId = '';
      const cookieMatch = document.cookie.match(/ds_user_id=([0-9]+)/);
      if (cookieMatch) rawUserId = cookieMatch[1];

      // 3. title
      const title = document.title;

      return {
        profileLinks,
        rawUserId,
        title,
        url: window.location.href
      };
    });

    console.log('[BILGI]', JSON.stringify(info, null, 2));

    console.log('[DETECT] Instagram API kullanıcı sorgusu yapılıyor...');
    const apiRes = await page.evaluate(async (userId) => {
      try {
        const r = await fetch(`/api/v1/users/${userId}/info/`, {
          headers: {
            'X-IG-App-ID': '936619743392459',
            'X-Requested-With': 'XMLHttpRequest'
          }
        });
        const data = await r.json();
        return { status: r.status, data };
      } catch (err) {
        return { error: err.message };
      }
    }, info.rawUserId);

    console.log('[API RESULT]', JSON.stringify(apiRes, null, 2));

    let detectedUsername = apiRes?.data?.user?.username || '';
    let fullName = apiRes?.data?.user?.full_name || '';

    if (!detectedUsername) {
      await page.screenshot({ path: '/tmp/insta_logged_in.png' });
      console.log('[SCREENSHOT] /tmp/insta_logged_in.png kaydedildi.');
    }

    console.log(`[TESPIT EDILEN HESAP]: @${detectedUsername} - "${fullName}" (ID: ${info.rawUserId})`);
    return { username: detectedUsername, fullName, userId: info.rawUserId };

  } finally {
    await browser.close();
  }
}

detect().catch(console.error);
