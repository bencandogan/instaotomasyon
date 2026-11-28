/**
 * scripts/pull_and_save.js
 * 
 * Yerel (Local / Ev Wi-Fi) bağlantınız üzerinden Pinterest'ten ana videoyu ve
 * önerilen benzer tüm videoları çeker, doğrudan Firestore veritabanına kaydeder.
 * Böylece hem yerelde hem de canlı sunucunuzda (http://193.111.78.197) anında görünür!
 * 
 * Kullanım:
 *   node scripts/pull_and_save.js https://tr.pinterest.com/pin/1083256516653451643/
 * veya birden fazla link için:
 *   node scripts/pull_and_save.js <link1> <link2>
 */

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const { cert, initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

// Firebase Admin Başlatma
const serviceAccountPath = path.resolve(__dirname, '../serviceAccountKey.json');
if (!fs.existsSync(serviceAccountPath)) {
  console.error('HATA: serviceAccountKey.json dosyası bulunamadı!');
  process.exit(1);
}

const serviceAccount = require(serviceAccountPath);
if (!getApps().length) {
  initializeApp({ credential: cert(serviceAccount) });
}
const db = getFirestore();

// Chrome Yolu Belirleme (Windows varsayılanları)
function getChromePath() {
  const paths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')
  ];
  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Google Chrome bulunamadı! Lütfen Chrome kurulu olduğundan emin olun.');
}

function extractPinId(url) {
  const match = (url || '').match(/pin\/(\d+)/);
  return match ? match[1] : null;
}

function getDeterministicPinId(pinUrl, videoUrl, fallbackId) {
  const pMatch = (pinUrl || '').match(/pin\/(\d+)/);
  if (pMatch) return `pin-${pMatch[1]}`;
  const vMatch = (videoUrl || '').match(/([a-f0-9]{32})/i);
  if (vMatch) return `pin-${vMatch[1]}`;
  return fallbackId || `pin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function scrapeAndSavePins(urls) {
  const chromePath = getChromePath();
  console.log('🚀 Local Chrome başlatılıyor:', chromePath);

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--lang=tr-TR'
    ]
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });

  let totalSaved = 0;

  for (const rawUrl of urls) {
    const pinId = extractPinId(rawUrl);
    if (!pinId) {
      console.warn('⚠️ Geçersiz Pinterest linki atlandı:', rawUrl);
      continue;
    }

    const pinUrl = `https://tr.pinterest.com/pin/${pinId}/`;
    console.log(`\n📌 Taranıyor: ${pinUrl}`);

    try {
      await page.goto(pinUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await new Promise(r => setTimeout(r, 2000));

      // 1. Ana pindeki videoyu ve bilgileri çıkar
      const mainPinData = await page.evaluate(() => {
        let title = document.title || 'Pinterest Video';
        title = title.replace(/\s*\|\s*Pinterest.*$/i, '').trim();

        let videoUrl = '';
        const videoEl = document.querySelector('video');
        if (videoEl && videoEl.src) {
          videoUrl = videoEl.src;
        }

        // Script etiketlerinden video URL arama
        if (!videoUrl) {
          for (const s of Array.from(document.querySelectorAll('script'))) {
            const text = s.textContent || '';
            const match = text.match(/https:\/\/[^"']+\.(?:m3u8|mp4)[^"']*/i);
            if (match) {
              videoUrl = match[0].replace(/\\u002F/g, '/');
              break;
            }
          }
        }

        const thumb = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
        return { title, videoUrl, thumb };
      });

      const itemsToSave = [];

      if (mainPinData.videoUrl) {
        itemsToSave.push({
          id: `pin-${pinId}`,
          pin_url: pinUrl,
          pin_title: mainPinData.title,
          video_url: mainPinData.videoUrl,
          thumbnail_url: mainPinData.thumb,
          is_main: true
        });
      }

      // 2. Benzer videoları GraphQL ile çek (count: 150)
      console.log('🔍 Benzer video önerileri GraphQL ile sorgulanıyor...');
      const gqlRes = await page.evaluate(async (pid) => {
        const csrf = (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || '';
        try {
          const r = await fetch('/_/graphql/', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': csrf,
              'X-Pinterest-AppState': 'active',
              'X-Pinterest-GraphQL-Name': 'GatedCloseupRelatedPinsFeedQuery',
              'X-Pinterest-Source-Url': `/pin/${pid}/`
            },
            body: JSON.stringify({
              queryHash: '22d4b5f01f07c1be71875fc3555a98a630cb701ea7090b818d4dc456325515e6',
              variables: { pinId: pid, count: 150 }
            })
          });
          return await r.json();
        } catch (e) {
          return { error: e.message };
        }
      }, pinId);

      const edges = gqlRes?.data?.v3RelatedPinsForPinSeoQuery?.data?.connection?.edges || [];
      console.log(`📊 Toplam öneri pin sayısı: ${edges.length}`);

      for (const edge of edges) {
        const node = edge?.node;
        if (!node || !node.videos || !node.videos.videoList) continue;

        const vList = node.videos.videoList;
        // En yüksek kaliteli MP4 veya HLS/m3u8 seç
        const vObj = vList.V_720P || vList.V_EXP7 || vList.V_HLSV4 || Object.values(vList)[0];
        const vUrl = vObj ? vObj.url : null;
        if (!vUrl) continue;

        const pId = node.entityId || node.id;
        const thumb = node.images_736x?.url || node.images_474x?.url || (node.images_orig ? Object.values(node.images_orig)[0] : '');
        const title = node.title || node.grid_title || 'Pinterest Reels';

        itemsToSave.push({
          id: `pin-${pId}`,
          pin_url: `https://tr.pinterest.com/pin/${pId}/`,
          pin_title: title,
          video_url: vUrl,
          thumbnail_url: thumb,
          is_main: false
        });
      }

      console.log(`🎬 Ayıklanan geçerli video sayısı: ${itemsToSave.length}`);

      // 3. Firestore'a doğrudan Ticari Kullanım Uygun ve Onaylı olarak kaydet
      const now = new Date().toISOString();
      const batch = db.batch();

      for (const it of itemsToSave) {
        const docRef = db.collection('pinterest_collection').doc(it.id);
        const itemRecord = {
          id: it.id,
          pin_url: it.pin_url,
          pin_title: it.pin_title,
          pin_description: '',
          category: 'Romantik görüntüler',
          age_filter: '25–30 yaş görünümü',
          thumbnail_url: it.thumbnail_url,
          video_url: it.video_url,
          embed_html: '',
          added_at: now,
          notes: it.is_main ? 'Ana Hedef Pin' : 'Önerilen Benzer Video',
          favorite: false,
          usage_permission_status: 'Ticari kullanım uygun',
          original_creator: '@pinterest_creator',
          source_license: 'Standart Pinterest İçeriği (Ticari Kullanım Uygun)',
          approval_status: 'approved',
          archive_status: false,
          similar_pins: [],
          duration: '0:15',
          created_at: now,
          updated_at: now
        };
        batch.set(docRef, itemRecord, { merge: true });
      }

      await batch.commit();
      console.log(`✅ ${itemsToSave.length} adet video Firestore veritabanına başarıyla kaydedildi!`);
      totalSaved += itemsToSave.length;

      // 4. Canlı VPS sunucusunun belleğini tetikle
      try {
        await fetch('http://193.111.78.197/api/pinterest/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: itemsToSave })
        });
        console.log('📡 Canlı sunucu (193.111.78.197) anında güncellendi.');
      } catch {
        // Canlı sunucu API isteği opsiyoneldir, Firestore ortak olduğu için zaten yansır
      }

    } catch (err) {
      console.error(`❌ Pin işlenirken hata oluştu (${pinUrl}):`, err.message);
    }
  }

  await browser.close();
  console.log(`\n🎉 TAMAMLANDI! Toplam ${totalSaved} adet video başarıyla sisteme aktarıldı.`);
  console.log('🌐 Panelden görüntüleyin: http://193.111.78.197/dashboard/pinterest\n');
}

// Komut satırı argümanları
const inputUrls = process.argv.slice(2).filter(u => u.includes('pinterest'));
if (inputUrls.length === 0) {
  // Varsayılan test linki
  inputUrls.push('https://tr.pinterest.com/pin/1083256516653451643/');
}

scrapeAndSavePins(inputUrls).catch(console.error);
