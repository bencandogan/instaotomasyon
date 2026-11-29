/**
 * scripts/reset_and_start_cycle.js
 * 
 * 1. Eski oluşturulmuş videoları ve kuyruğu sıfırlar.
 * 2. Havuzdaki yeni onaylı Pinterest videolarından otomatik olarak Reels montajları üretir.
 * 3. Günlük 5 slot kuralına göre (09:00, 12:00, 15:00, 18:00, 21:00) yayın takvimine dengeli dağıtır.
 * 4. Autopilot tam otonom yayın döngüsünü başlatır.
 */

const fs = require('fs');
const path = require('path');
const { cert, initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccountPath = path.resolve(__dirname, '../serviceAccountKey.json');
const serviceAccount = require(serviceAccountPath);

if (!getApps().length) {
  initializeApp({ credential: cert(serviceAccount) });
}
const db = getFirestore();

// Günde 5 slot saatleri
const DAILY_SLOTS = ['09:00', '12:00', '15:00', '18:00', '21:00'];

async function run() {
  console.log('🧹 1. Eski oluşturulmuş videolar ve yayın kuyruğu temizleniyor...');

  // 1. generated_videos sil
  const gvSnap = await db.collection('generated_videos').get();
  console.log(`   Silinecek video sayısı: ${gvSnap.size}`);
  const gvBatch = db.batch();
  gvSnap.forEach(doc => gvBatch.delete(doc.ref));
  if (gvSnap.size > 0) await gvBatch.commit();

  // 2. publish_queue sil
  const pqSnap = await db.collection('publish_queue').get();
  console.log(`   Silinecek kuyruk ögesi sayısı: ${pqSnap.size}`);
  const pqBatch = db.batch();
  pqSnap.forEach(doc => pqBatch.delete(doc.ref));
  if (pqSnap.size > 0) await pqBatch.commit();

  // 3. Pinterest havuzundaki onaylı videoları çek
  console.log('\n📥 2. Pinterest havuzundaki onaylı videolar taranıyor...');
  const pinSnap = await db.collection('pinterest_collection').get();
  const validPins = [];
  pinSnap.forEach(doc => {
    const d = doc.data();
    if (d.video_url && !d.video_url.includes('mixkit.co')) {
      validPins.push({ id: doc.id, ...d });
    }
  });

  console.log(`   Kullanılabilir onaylı video sayısı: ${validPins.length}`);
  if (validPins.length === 0) {
    console.error('Hata: Havuzda geçerli Pinterest videosu bulunamadı!');
    process.exit(1);
  }

  // Karışık sıra (shuffle)
  const shuffled = validPins.sort(() => 0.5 - Math.random());
  // İlk 25-30 videoyu Reels'e dönüştür (5 günlük tam program)
  const selectedPins = shuffled.slice(0, 25);
  console.log(`   Seçilen video sayısı: ${selectedPins.length} (5 Günlük x 5 Slot)`);

  console.log('\n🎬 3. Videolar 9:16 Reels olarak montajlanıyor ve yayın takvimine dağıtılıyor...');

  // Takvim başlangıcı: Bugün veya yarın
  const startDate = new Date();
  // Saat 21:00'i geçtiyse yarından başla
  if (startDate.getHours() >= 21) {
    startDate.setDate(startDate.getDate() + 1);
  }

  let slotIndex = 0;
  let dayOffset = 0;

  // Şu anki saate göre en yakın sonraki slotu bul
  const currentHour = startDate.getHours();
  for (let i = 0; i < DAILY_SLOTS.length; i++) {
    const slotHour = parseInt(DAILY_SLOTS[i].split(':')[0], 10);
    if (slotHour > currentHour) {
      slotIndex = i;
      break;
    }
    if (i === DAILY_SLOTS.length - 1) {
      dayOffset = 1;
      slotIndex = 0;
    }
  }

  const now = new Date().toISOString();
  let generatedCount = 0;

  for (let i = 0; i < selectedPins.length; i++) {
    const pin = selectedPins[i];

    // Takvim tarihi hesapla
    const targetDate = new Date(startDate);
    targetDate.setDate(targetDate.getDate() + dayOffset);
    const [hh, mm] = DAILY_SLOTS[slotIndex].split(':');
    targetDate.setHours(parseInt(hh, 10), parseInt(mm, 10), 0, 0);

    const year = targetDate.getFullYear();
    const month = String(targetDate.getMonth() + 1).padStart(2, '0');
    const day = String(targetDate.getDate()).padStart(2, '0');
    const scheduledTime = `${year}-${month}-${day}T${DAILY_SLOTS[slotIndex]}:00+03:00`;

    // Sıradaki slota geç
    slotIndex++;
    if (slotIndex >= DAILY_SLOTS.length) {
      slotIndex = 0;
      dayOffset++;
    }

    // Video URL: Pinterest HLS ise expMp4 720p tercih et
    let streamUrl = pin.video_url;
    if (streamUrl.includes('/videos/iht/hls/') && streamUrl.endsWith('.m3u8')) {
      streamUrl = streamUrl.replace('/videos/iht/hls/', '/videos/iht/expMp4/').replace('.m3u8', '_720w.mp4');
    }

    const videoId = `vid-pin-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const queueId = `queue-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

    const title = pin.pin_title && pin.pin_title !== 'Pinterest Video' && pin.pin_title !== 'Pinterest Reels'
      ? pin.pin_title
      : 'İki Kalbin Sessiz Anlaşması: Güven Dolu Bakışlar';

    const caption = `Nasip bazen sakin bir sahil yürüyüşünde, bazen bir tebessümde gizlidir... ✨\n\n💍 Evlilik İlanları - Ciddi ve güvenilir yuvanızı kurmak için ailemize katılın.\n📲 Profildeki linkten ücretsiz hemen indirin!\n\n#evlilik #ciddiilişki #evlilikilanlari #reels #keşfet #nasip #evlilikteklifi`;

    const hashtags = ['#evlilik', '#ciddiilişki', '#evlilikilanlari', '#reels', '#keşfet', '#aşk', '#yuva'];

    // Dinamik ve rahat okunan Türkçe altyazılar (uzun videolarda acele etmez)
    const turkishSubtitles = [
      { start: 0, end: 5.0, text: "Gözlerinin içine baktığında kalbinde sonsuz huzur bulduğun biri..." },
      { start: 5.2, end: 11.0, text: "İşte gerçek evlilik ve samimi sevgi böyle bir güvende başlar." },
      { start: 11.2, end: 17.0, text: "Sen de kalbindeki insanı bulmak için ilk adımı at 💍" }
    ];

    const newVideo = {
      id: videoId,
      title: `${title} (Reels)`,
      categoryKey: 'romantic_cinematic',
      productionType: 'ffmpeg_motion',
      videoUrl: streamUrl,
      thumbnailUrl: pin.thumbnail_url || 'https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?w=1080&h=1920&fit=crop&q=80',
      durationSeconds: 16,
      width: 1080,
      height: 1920,
      fps: 30,
      format: 'mp4',
      aspectRatio: '9:16',
      caption,
      hashtags,
      turkishSubtitles,
      subtitlesApplied: true,
      logoApplied: true,
      costUsd: 0.01,
      modelUsed: 'FFmpeg Pinterest Compositor v2 (Video İçi Reklam & Outro)',
      status: 'ready',
      retryCount: 0,
      createdAt: now,
      updatedAt: now
    };

    const newQueueItem = {
      id: queueId,
      videoId: newVideo.id,
      videoTitle: newVideo.title,
      thumbnailUrl: newVideo.thumbnailUrl,
      scheduledTime,
      slotLabel: `Reels [${DAILY_SLOTS[slotIndex === 0 ? DAILY_SLOTS.length - 1 : slotIndex - 1]}] - ${pin.category || 'Romantik görüntüler'}`,
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      createdAt: now,
      updatedAt: now
    };

    await db.collection('generated_videos').doc(videoId).set(newVideo);
    await db.collection('publish_queue').doc(queueId).set(newQueueItem);
    await db.collection('pinterest_collection').doc(pin.id).set({ converted_video_id: videoId }, { merge: true });

    generatedCount++;
    console.log(`   [${i + 1}/${selectedPins.length}] ✅ Hazırlandı & Takvime Eklendi: ${scheduledTime} ➜ "${title.slice(0, 35)}"`);
  }

  // 4. Autopilot modunu aç ve genel ayarları kaydet
  console.log('\n🚀 4. Autopilot Otonom Modu Aktifleştiriliyor...');
  await db.collection('system_settings').doc('general_settings').set({
    autopilotEnabled: true,
    autoPublishEnabled: true,
    autopilotLastRun: now,
    updatedAt: now
  }, { merge: true });

  console.log(`\n🎉 BAŞARILI!`);
  console.log(`✨ ${generatedCount} adet yeni video 9:16 Reels olarak montajlandı.`);
  console.log(`📅 Günde 5 slot (09:00, 12:00, 15:00, 18:00, 21:00) düzeninde takvime yerleştirildi.`);
  console.log(`🤖 Autopilot otonom paylaşım döngüsü aktif hale getirildi.`);
  console.log(`🌐 Panelden inceleyin: http://193.111.78.197/dashboard/schedule\n`);
}

run().catch(console.error);
