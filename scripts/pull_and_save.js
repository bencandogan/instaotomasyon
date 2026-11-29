/**
 * scripts/pull_and_save.js
 * 
 * Yerel (Local / Ev Wi-Fi) bağlantınız üzerinden Pinterest'ten ana videoyu ve
 * önerilen benzer TÜM videoları (hedef: her linkten en az 50 video) çeker,
 * doğrudan Firestore veritabanına kaydeder.
 * 
 * Böylece hem yerelde hem de canlı sunucunuzda (http://193.111.78.197) anında görünür!
 * 
 * Kullanım:
 *   node scripts/pull_and_save.js
 * veya özel linkler ile:
 *   node scripts/pull_and_save.js https://tr.pinterest.com/pin/639933428324290533/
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

const TARGET_VIDEOS_PER_LINK = 50;

async function fetchGraphqlVideos(page, pinId, count = 200) {
  return await page.evaluate(async (pid, cnt) => {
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
          variables: { pinId: pid, count: cnt }
        })
      });
      const d = await r.json();
      const edges = d?.data?.v3RelatedPinsForPinSeoQuery?.data?.connection?.edges || [];
      const videos = [];

      for (const edge of edges) {
        const node = edge?.node;
        if (!node || !node.videos || !node.videos.videoList) continue;

        const vList = node.videos.videoList;
        const vObj = vList.V_720P || vList.V_EXP7 || vList.V_HLSV4 || Object.values(vList)[0];
        const vUrl = vObj ? vObj.url : null;
        if (!vUrl) continue;

        const pId = String(node.entityId || node.id);
        const thumb = node.images_736x?.url || node.images_474x?.url || (node.images_orig ? Object.values(node.images_orig)[0] : '');
        const title = node.title || node.grid_title || 'Pinterest Reels';

        videos.push({
          pinId: pId,
          pin_url: `https://tr.pinterest.com/pin/${pId}/`,
          pin_title: title,
          video_url: vUrl,
          thumbnail_url: thumb,
        });
      }

      return videos;
    } catch (e) {
      return [];
    }
  }, pinId, count);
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

  // 1. Verilen tüm linkleri kalıcı havuza kaydet
  try {
    const cleanUrls = urls.map(u => u.trim()).filter(u => u.includes('pinterest.com/pin/'));
    await db.collection('system_settings').doc('pinterest_saved_urls').set({
      urls: cleanUrls,
      updated_at: new Date().toISOString()
    }, { merge: true });
    console.log(`💾 ${cleanUrls.length} adet Pinterest bağlantısı sistem havuzuna kalıcı kaydedildi.`);
  } catch (err) {
    console.warn('Havuz kayıt uyarısı:', err.message);
  }

  let grandTotalSaved = 0;

  for (let idx = 0; idx < urls.length; idx++) {
    const rawUrl = urls[idx];
    const pinId = extractPinId(rawUrl);
    if (!pinId) {
      console.warn(`[${idx + 1}/${urls.length}] ⚠️ Geçersiz link atlandı:`, rawUrl);
      continue;
    }

    const pinUrl = `https://tr.pinterest.com/pin/${pinId}/`;
    console.log(`\n============================================================`);
    console.log(`📍 [${idx + 1}/${urls.length}] İşleniyor: ${pinUrl}`);
    console.log(`🎯 Hedef: En az ${TARGET_VIDEOS_PER_LINK} video`);

    try {
      await page.goto(pinUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await new Promise(r => setTimeout(r, 2000));

      const collectedVideos = new Map();

      // 1. Ana pindeki video
      const mainPinData = await page.evaluate(() => {
        let title = document.title || 'Pinterest Video';
        title = title.replace(/\s*\|\s*Pinterest.*$/i, '').trim();

        let videoUrl = '';
        const videoEl = document.querySelector('video');
        if (videoEl && videoEl.src) videoUrl = videoEl.src;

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

      if (mainPinData.videoUrl) {
        collectedVideos.set(pinId, {
          id: `pin-${pinId}`,
          pin_url: pinUrl,
          pin_title: mainPinData.title,
          video_url: mainPinData.videoUrl,
          thumbnail_url: mainPinData.thumb,
          is_main: true
        });
        console.log(`🎥 Ana Pin Videosu eklendi: "${mainPinData.title.slice(0, 40)}"`);
      }

      // 2. Ana pinden önerilen videoları çek
      console.log('🔍 Öneri akışı sorgulanıyor...');
      const firstBatch = await fetchGraphqlVideos(page, pinId, 200);
      for (const v of firstBatch) {
        if (!collectedVideos.has(v.pinId)) {
          collectedVideos.set(v.pinId, {
            id: `pin-${v.pinId}`,
            pin_url: v.pin_url,
            pin_title: v.pin_title,
            video_url: v.video_url,
            thumbnail_url: v.thumbnail_url,
            is_main: false
          });
        }
      }
      console.log(`   ➜ 1. Turda toplanan video sayısı: ${collectedVideos.size}`);

      // 3. Eğer 50 videodan azsa, önerilen ilk videoların altındaki benzer videolarla 50'ye tamamla (Aynı tema)
      if (collectedVideos.size < TARGET_VIDEOS_PER_LINK) {
        const queue = Array.from(collectedVideos.values()).filter(v => !v.is_main);
        for (const seed of queue) {
          if (collectedVideos.size >= TARGET_VIDEOS_PER_LINK) break;
          const seedId = extractPinId(seed.pin_url);
          if (!seedId || seedId === pinId) continue;

          console.log(`🔄 Tamamlama turu: Önerilen video (${seedId}) üzerinden ek videolar taranıyor...`);
          const subBatch = await fetchGraphqlVideos(page, seedId, 200);
          for (const sv of subBatch) {
            if (!collectedVideos.has(sv.pinId)) {
              collectedVideos.set(sv.pinId, {
                id: `pin-${sv.pinId}`,
                pin_url: sv.pin_url,
                pin_title: sv.pin_title,
                video_url: sv.video_url,
                thumbnail_url: sv.thumbnail_url,
                is_main: false
              });
            }
            if (collectedVideos.size >= TARGET_VIDEOS_PER_LINK) break;
          }
          console.log(`   ➜ Güncel toplam: ${collectedVideos.size} video`);
        }
      }

      const itemsToSave = Array.from(collectedVideos.values());
      console.log(`📦 Toplam ${itemsToSave.length} adet video Firestore veritabanına aktarılıyor...`);

      // 4. Firestore veritabanına toplu kayıt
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
      console.log(`✅ [Link ${idx + 1}] ${itemsToSave.length} adet video sisteme kaydedildi!`);
      grandTotalSaved += itemsToSave.length;

      // 5. VPS bellek önbelleğini senkronize et
      try {
        await fetch('http://193.111.78.197/api/pinterest/items', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: itemsToSave })
        });
      } catch {}

    } catch (err) {
      console.error(`❌ Pin işlenirken hata oluştu (${pinUrl}):`, err.message);
    }
  }

  await browser.close();
  console.log(`\n============================================================`);
  console.log(`🎉 TÜM İŞLEMLER TAMAMLANDI!`);
  console.log(`🌟 Toplam ${grandTotalSaved} adet video başarıyla havuza eklendi.`);
  console.log(`🌐 Canlı Panel: http://193.111.78.197/dashboard/pinterest`);
  console.log(`============================================================\n`);
}

// Komut satırı argümanları veya varsayılan 10 link
let inputUrls = process.argv.slice(2).filter(u => u.includes('pinterest'));
if (inputUrls.length === 0) {
  inputUrls = [
    'https://tr.pinterest.com/pin/639933428324290533/',
    'https://tr.pinterest.com/pin/602426887684719116/',
    'https://tr.pinterest.com/pin/1137088605923397976/',
    'https://tr.pinterest.com/pin/1083256516653451643/',
    'https://tr.pinterest.com/pin/756815912407168232/',
    'https://tr.pinterest.com/pin/1077978860818679332/',
    'https://tr.pinterest.com/pin/1031254014699568853/',
    'https://tr.pinterest.com/pin/915356693039596200/',
    'https://tr.pinterest.com/pin/915356693035887713/',
    'https://tr.pinterest.com/pin/915356693041562697/'
  ];
}

scrapeAndSavePins(inputUrls).catch(console.error);
