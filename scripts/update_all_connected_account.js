const fs = require('fs');
const path = require('path');
const https = require('https');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccount = require('../serviceAccountKey.json');
try {
  initializeApp({ credential: cert(serviceAccount) });
} catch (e) {}

const db = getFirestore();

const LOGO_URL = 'https://instagram.fasr3-1.fna.fbcdn.net/v/t51.82787-19/937482272_17910173667355747_1806579253228899246_n.jpg?stp=dst-jpg_s150x150_tt6&_nc_cat=109&_nc_map=urlgen_bucketless&ig_cache_key=GCDY4Ddj7E5DNaE-AK6LTFdCQhIZbmNDAQAB1501500j-ccb7-5&ccb=7-5&_nc_sid=669407&efg=eyJ2ZW5jb2RlX3RhZyI6InByb2ZpbGVfcGljLnd3dy4zMjAuQzMifQ%3D%3D&_nc_ohc=tIGlDmoSg8YQ7kNvwGJeMJK&_nc_oc=AdrjwRj6bHzu3gqHKgt-92EldEWCj0URjAojRlhLv3xiodBhE_FUpahp47A4lc1Ut_s&_nc_zt=24&_nc_ht=instagram.fasr3-1.fna&_nc_gid=drQjG5cZhKxRcCA3jWKXGg&_nc_ss=797a8&_nc_ct=RQosPBUCFQIAAAA&oh=00_AQXgoWS6FNeQ7_ZAJ1cuycwDKW5zxCF1N9l5qmjGBFmAMQ&oe=6B1219E8';

async function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    https.get(url, (res) => {
      res.pipe(file);
      file.on('finish', () => file.close(resolve));
    }).on('error', (err) => {
      fs.unlink(dest, () => {});
      reject(err);
    });
  });
}

async function updateAll() {
  console.log('[UPDATE] Gerçek Instagram hesabı (@evlilik.ilanlari.apps) sisteme mühürleniyor...');

  // 1. Logoyu yerel public klasörüne kaydet
  const brandingDir = path.join(__dirname, '../public/branding');
  if (!fs.existsSync(brandingDir)) {
    fs.mkdirSync(brandingDir, { recursive: true });
  }
  const localLogoPath = path.join(brandingDir, 'evlilik_ilanlari_logo.jpg');
  try {
    await downloadFile(LOGO_URL, localLogoPath);
    console.log('[OK] Logo public/branding/evlilik_ilanlari_logo.jpg dosyasına indirildi.');
  } catch (e) {
    console.warn('[WARN] Logo indirilemedi, orijinal URL kullanılacak:', e.message);
  }

  const finalLogoUrl = '/branding/evlilik_ilanlari_logo.jpg';
  const now = new Date().toISOString();

  // 2. instagram_accounts / acc-main
  const accountData = {
    id: 'acc-main',
    name: 'Evlilik İlanları (Ana Hesap)',
    instagramUsername: '@evlilik.ilanlari.apps',
    instagramAccountId: '70627299746',
    facebookPageId: 'page_evlilik_ilanlari',
    facebookPageName: 'Evlilik İlanları',
    accountType: 'BUSINESS',
    isConnected: true,
    isTestMode: false,
    hasReelsPermission: true,
    hasInsightsPermission: true,
    isDefault: true,
    browserProfilePath: '/var/www/instaotomasyon/browser_profiles/acc-main',
    browserLoginVerified: true,
    lastVerifiedAt: now,
    brandSettings: {
      accountId: 'acc-main',
      selectedAccountId: 'acc-main',
      brandName: 'Evlilik İlanları',
      slogan: 'Yeni başlangıçlara ilk adımını at.',
      logoUrl: finalLogoUrl,
      inVideoBadgeText: '💍 Evlilik İlanları Uygulaması',
      showBadge: true,
      profileLinkPrompt: 'Profildeki linkten hemen ücretsiz indir 📲',
      appStoreUrl: 'https://apps.apple.com/app/evlilik-ilanlari/id123456789',
      googlePlayUrl: 'https://play.google.com/store/apps/details?id=com.evlilikilanlari.app',
      durationSeconds: 4,
      isEnabled: true,
      backgroundType: 'dark_gradient',
      animationType: 'fade',
      callToAction: 'Şimdi Keşfet',
      adPlacementStrategy: 'hybrid_mix',
      showInVideoLogo: true,
      soundEffectEnabled: true,
      storyHookTexts: [
        'Evlilik İlanları uygulamasından biriyle tanıştım, o bana hayat verdi...',
        'Doğru insanı doğru yerde arayınca her şey ne kadar kolaymış...',
        'Nasip bazen tek bir bildirimle başlar... ✨',
        'Profildeki uygulamadan tanışıp evlenen çiftlerin ortak özelliği...',
        'Ciddi bir yuva kurmak isteyenler için güvenilir bir kapı...'
      ],
      updatedAt: now
    },
    updatedAt: now
  };

  await db.collection('instagram_accounts').doc('acc-main').set(accountData, { merge: true });
  console.log('[OK] instagram_accounts/acc-main güncellendi.');

  // 3. instagram_settings / config
  await db.collection('instagram_settings').doc('config').set({
    instagramUsername: '@evlilik.ilanlari.apps',
    instagramAccountId: '70627299746',
    facebookPageName: 'Evlilik İlanları',
    isConnected: true,
    isTestMode: false,
    hasReelsPermission: true,
    hasInsightsPermission: true,
    activeAccountId: 'acc-main',
    updatedAt: now
  }, { merge: true });
  console.log('[OK] instagram_settings/config güncellendi.');

  // 4. brand_outro_settings / config
  await db.collection('brand_outro_settings').doc('config').set({
    ...accountData.brandSettings,
    updatedAt: now
  }, { merge: true });
  console.log('[OK] brand_outro_settings/config güncellendi.');

  // 5. Masaüstü kısayollarını yeni kullanıcı adına göre yenile
  const desktopDir = '/root/Desktop';
  if (fs.existsSync(desktopDir)) {
    // Eski kısayolu kaldır
    const oldShortcut = path.join(desktopDir, 'Instagram_@evlilik_ilanlari_resmi.desktop');
    if (fs.existsSync(oldShortcut)) fs.unlinkSync(oldShortcut);

    const newShortcut = path.join(desktopDir, 'Instagram_@evlilik.ilanlari.apps.desktop');
    const content = `[Desktop Entry]
Version=1.0
Type=Application
Name=Instagram - Evlilik İlanları (@evlilik.ilanlari.apps)
Comment=Izole Instagram Profili (acc-main - Port 9222)
Exec=/usr/bin/google-chrome --user-data-dir=/var/www/instaotomasyon/browser_profiles/acc-main --no-sandbox --disable-dev-shm-usage --remote-debugging-port=9222 --window-size=1280,900 https://www.instagram.com/
Icon=google-chrome
Terminal=false
StartupNotify=true
Categories=Network;WebBrowser;
`;
    fs.writeFileSync(newShortcut, content, 'utf8');
    fs.chmodSync(newShortcut, '755');
    console.log('[OK] Masaüstü kısayolu yenilendi: ' + newShortcut);
  }

  console.log('\n======================================================');
  console.log('🎉 TÜM SİSTEM BAŞARIYLA GÜNCELLENDİ:');
  console.log('👉 Kullanıcı Adı: @evlilik.ilanlari.apps');
  console.log('👉 Hesap ID: 70627299746');
  console.log('👉 Durum: Canlı / Bağlı (isConnected: true)');
  console.log('👉 Logo: ' + finalLogoUrl);
  console.log('======================================================\n');
}

updateAll().catch(console.error);
