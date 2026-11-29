const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('../serviceAccountKey.json');

try {
  initializeApp({ credential: cert(serviceAccount) });
} catch (e) {}

const db = getFirestore();

async function run() {
  await db.collection('instagram_accounts').doc('acc-main').set({
    isConnected: true,
    isTestMode: false,
    instagramAccountId: '70627299746',
    browserProfilePath: '/var/www/instaotomasyon/browser_profiles/acc-main',
    browserLoginVerified: true,
    hasReelsPermission: true,
    hasInsightsPermission: true,
    lastVerifiedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }, { merge: true });

  await db.collection('instagram_settings').doc('config').set({
    isConnected: true,
    isTestMode: false,
    instagramAccountId: '70627299746',
    activeAccountId: 'acc-main',
    updatedAt: new Date().toISOString()
  }, { merge: true });

  console.log('[OK] Firestore acc-main ve settings/config BAŞARIYLA GÜNCELLENDİ!');
}

run().catch(console.error);
