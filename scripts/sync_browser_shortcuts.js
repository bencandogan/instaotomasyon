const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccount = require('../serviceAccountKey.json');
try {
  initializeApp({ credential: cert(serviceAccount) });
} catch (e) {}

const db = getFirestore();

async function syncShortcuts() {
  const desktopDir = '/root/Desktop';
  const profilesBaseDir = '/var/www/instaotomasyon/browser_profiles';

  if (!fs.existsSync(profilesBaseDir)) {
    fs.mkdirSync(profilesBaseDir, { recursive: true });
  }

  const snap = await db.collection('instagram_accounts').get();
  console.log(`[SYNC] ${snap.size} adet Instagram hesabı için izole tarayıcı profilleri oluşturuluyor...`);

  const accounts = [];
  snap.forEach(doc => {
    accounts.push({ id: doc.id, ...doc.data() });
  });

  accounts.forEach((acc, index) => {
    const accId = acc.id;
    const cleanUsername = (acc.instagramUsername || acc.name || accId).replace(/[^a-zA-Z0-9_@.-]/g, '_');
    const profileDir = path.join(profilesBaseDir, accId);
    const debugPort = 9222 + index;

    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
      console.log(`[OK] Profil dizini oluşturuldu: ${profileDir}`);
    }

    if (fs.existsSync(desktopDir)) {
      const desktopFileName = `Instagram_${cleanUsername}.desktop`;
      const desktopFilePath = path.join(desktopDir, desktopFileName);

      const desktopContent = `[Desktop Entry]
Version=1.0
Type=Application
Name=Instagram - ${acc.name || acc.instagramUsername} (${cleanUsername})
Comment=Tamamen Izole Instagram Profili (${accId} - Port ${debugPort})
Exec=/usr/bin/google-chrome --user-data-dir=${profileDir} --no-sandbox --disable-dev-shm-usage --remote-debugging-port=${debugPort} --window-size=1280,900 https://www.instagram.com/
Icon=google-chrome
Terminal=false
StartupNotify=true
Categories=Network;WebBrowser;
`;

      fs.writeFileSync(desktopFilePath, desktopContent, 'utf8');
      fs.chmodSync(desktopFilePath, '755');
      console.log(`[OK] Masaüstü kısayolu oluşturuldu (Port ${debugPort}): ${desktopFilePath}`);
    }
  });

  console.log('[COMPLETED] Tüm izole tarayıcı profilleri ve masaüstü kısayolları hazır.');
}

syncShortcuts().catch(err => {
  console.error('[ERROR] Kısayol senkronizasyon hatası:', err);
});
