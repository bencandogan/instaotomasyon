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

    const profileData = await page.evaluate(() => {
      // Sol menüdeki profil ikonunun linkini bul
      const allLinks = Array.from(document.querySelectorAll('a'));
      for (const a of allLinks) {
        const href = a.getAttribute('href');
        const img = a.querySelector('img');
        if (img && href && href.length > 2 && href.startsWith('/') && !href.startsWith('/explore') && !href.startsWith('/reels') && !href.startsWith('/stories')) {
          return {
            href: href.replace(/\//g, ''),
            imgSrc: img.src
          };
        }
      }
      return null;
    });

    console.log('[PROFILE ELEMENT DATA]', profileData);
    let detectedUsername = profileData?.href || '';

    if (detectedUsername) {
      await page.goto(`https://www.instagram.com/${detectedUsername}/`, { waitUntil: 'domcontentloaded' });
      const fullTitle = await page.title();
      console.log(`[PROFILE PAGE] Title: "${fullTitle}"`);
    }

    console.log(`[KESIN TESPIT EDILEN KULLANICI ADI]: @${detectedUsername} (ID: ${info.rawUserId})`);
    return { username: detectedUsername, userId: info.rawUserId, imgSrc: profileData?.imgSrc };

  } finally {
    await browser.close();
  }
}

detect().catch(console.error);
