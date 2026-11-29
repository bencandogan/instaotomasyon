const puppeteer = require('puppeteer-core');
const fs = require('fs');

function getDebugPort(accountId) {
  if (accountId === 'acc-main') return 9222;
  let hash = 0;
  for (let i = 0; i < accountId.length; i++) {
    hash = (hash << 5) - hash + accountId.charCodeAt(i);
    hash |= 0;
  }
  return 9223 + (Math.abs(hash) % 70);
}

async function detect() {
  const accountId = process.argv[2] || 'acc-main';
  const debugPort = process.argv[3] ? parseInt(process.argv[3], 10) : getDebugPort(accountId);
  const profileDir = `/var/insta_browser_profiles/${accountId}`;

  console.log(`[DETECT] Instagram hesabı tespit ediliyor (Hesap: ${accountId}, Port: ${debugPort}, Profil: ${profileDir})...`);

  let browser;
  let isConnected = false;

  // 1. Önce çalışan Chrome oturumuna uzaktan bağlanmayı dene
  try {
    browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${debugPort}`,
    });
    isConnected = true;
    console.log(`[DETECT] Canlı çalışan Chrome oturumuna bağlandı (${debugPort}).`);
  } catch (err) {
    console.log(`[DETECT] Canlı porta bağlanılamadı (${err.message}). Headless olarak profil açılıyor...`);
  }

  // 2. Canlı oturum yoksa izole profili headless başlat
  if (!browser) {
    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }
    browser = await puppeteer.launch({
      executablePath: '/usr/bin/google-chrome',
      headless: 'new',
      userDataDir: profileDir,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1280,900']
    });
  }

  try {
    let page;
    if (isConnected) {
      const pages = await browser.pages();
      page = pages.find(p => p.url().includes('instagram.com')) || pages[0];
      if (!page) {
        page = await browser.newPage();
      }
    } else {
      page = await browser.newPage();
    }

    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');
    
    // Sayfaya git veya mevcut sayfayı yenile
    if (!page.url().includes('instagram.com') || page.url().includes('/accounts/login/')) {
      await page.goto('https://www.instagram.com/', { waitUntil: 'networkidle2', timeout: 35000 });
    }

    const cookies = await page.cookies();
    const dsUserId = cookies.find(c => c.name === 'ds_user_id')?.value || '';
    const sessionCookie = cookies.find(c => c.name === 'sessionid')?.value || '';

    console.log(`[DETECT] Çerez kontrolü: ds_user_id=${dsUserId}, session=${Boolean(sessionCookie)}`);

    // Profil linkini bul (navigasyon menüsünde /username/ şeklinde yer alır)
    let detectedUsername = '';
    const links = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href]'))
        .map(a => a.getAttribute('href'))
        .filter(l => l && l.length > 2);
    });

    const excluded = ['/explore/', '/reels/', '/direct/inbox/', '/your_activity/', '/accounts/edit/', '/stories/', '/accounts/login/'];
    for (const l of links) {
      if (l.startsWith('/') && l.endsWith('/') && !excluded.some(x => l.startsWith(x)) && !l.includes('?')) {
        const clean = l.replace(/\//g, '').trim();
        if (clean.length > 1 && !clean.includes('instagram')) {
          detectedUsername = clean;
          break;
        }
      }
    }

    // Profil resmi ve alternatif kullanıcı adı kontrolü
    const profileData = await page.evaluate(() => {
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

    if (!detectedUsername && profileData?.href) {
      detectedUsername = profileData.href;
    }

    if (dsUserId && !detectedUsername) {
      try {
        const apiUser = await page.evaluate(async (uid) => {
          try {
            const r = await fetch(`/api/v1/users/${uid}/info/`);
            if (r.ok) {
              const j = await r.json();
              return j.user?.username;
            }
          } catch {}
          return null;
        }, dsUserId);
        if (apiUser) {
          detectedUsername = apiUser;
        }
      } catch {}
    }

    if (detectedUsername) {
      console.log(`[KESIN TESPIT EDILEN KULLANICI ADI]: @${detectedUsername} (ID: ${dsUserId})`);
      console.log(`[PROFILE IMAGE]: ${profileData?.imgSrc || ''}`);
      return { username: detectedUsername, userId: dsUserId, imgSrc: profileData?.imgSrc };
    }

    if (dsUserId) {
      console.log(`[OTURUM AÇILMIŞ FAKAT USERNAME YÜKLENİYOR] ID: ${dsUserId}`);
      // Sayfayı profil urlsi ile dene
      await page.goto('https://www.instagram.com/accounts/edit/', { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      const inputVal = await page.$eval('input[name="username"]', el => el.value).catch(() => '');
      if (inputVal) {
        console.log(`[KESIN TESPIT EDILEN KULLANICI ADI]: @${inputVal} (ID: ${dsUserId})`);
        return { username: inputVal, userId: dsUserId };
      }
    }

    console.log('[HATA] Instagram oturumu açık değil veya giriş henüz tamamlanmadı.');
    return { username: null, userId: null };

  } finally {
    if (browser) {
      if (isConnected) {
        browser.disconnect();
      } else {
        await browser.close().catch(() => {});
      }
    }
  }
}

detect().catch(err => {
  console.error('[DETECT_ERROR]', err);
  process.exit(1);
});
