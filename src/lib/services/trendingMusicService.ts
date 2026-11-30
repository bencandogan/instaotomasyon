import fs from 'fs';
import path from 'path';
import { exec, execSync } from 'child_process';
import util from 'util';

const execPromise = util.promisify(exec);

export interface TrendingTrack {
  id: string;
  title: string;
  artist: string;
  filename: string;
  path: string;
  addedAt: string;
}

export interface TrendingManifest {
  lastRefreshedAt: string;
  totalTracks: number;
  tracks: TrendingTrack[];
}

export class TrendingMusicService {
  private static isRefreshing = false;

  // Türkiye'de evlilik, aşk, çift ve reels videolarına en çok yakışan popüler & trend şarkı aramaları
  private static readonly CURATED_TRENDING_QUERIES = [
    { id: 'mert_demir_atese_dustum', title: 'Ateşe Düştüm', artist: 'Mert Demir', query: 'Mert Demir Ateşe Düştüm audio' },
    { id: 'semicenk_canin_sag_olsun', title: 'Canın Sağ Olsun', artist: 'Semicenk', query: 'Semicenk Canın Sağ Olsun audio' },
    { id: 'madrigal_seni_dert_etmeler', title: 'Seni Dert Etmeler', artist: 'Madrigal', query: 'Madrigal Seni Dert Etmeler audio' },
    { id: 'emircan_igrek_kor', title: 'Kor', artist: 'Emir Can İğrek', query: 'Emir Can İğrek Kor audio' },
    { id: 'dedubluman_belki', title: 'Belki', artist: 'Dedublüman', query: 'Dedublüman Belki akustik audio' },
    { id: 'canozan_toprak_yagmura', title: 'Toprak Yağmura', artist: 'Canozan', query: 'Canozan Toprak Yağmura audio' },
    { id: 'yalin_bir_tek_sen_eksiksin', title: 'Bir Tek Sen Eksiksin', artist: 'Yalın', query: 'Yalın Bir Tek Sen Eksiksin audio' },
    { id: 'kofn_bi_tek_ben_anlarim', title: 'Bi Tek Ben Anlarım', artist: 'KÖFN', query: 'KÖFN Bi Tek Ben Anlarım audio' },
    { id: 'zeynep_bastik_lan', title: 'Lan', artist: 'Zeynep Bastık', query: 'Zeynep Bastık Lan audio' },
    { id: 'simge_askin_olayim', title: 'Aşkın Olayım', artist: 'Simge', query: 'Simge Aşkın Olayım akustik audio' },
    { id: 'melike_sahin_diva_yorgun', title: 'Diva Yorgun', artist: 'Melike Şahin', query: 'Melike Şahin Diva Yorgun audio' },
    { id: 'ikilem_kaybolurum_gulusunde', title: 'Kaybolurum Gülüşünde', artist: 'İkilem', query: 'İkilem Kaybolurum Gülüşünde audio' },
    { id: 'sezen_aksu_biliyorsun', title: 'Biliyorsun', artist: 'Sezen Aksu', query: 'Sezen Aksu Biliyorsun audio' },
    { id: 'mabel_matiz_antidepresan', title: 'Antidepresan', artist: 'Mabel Matiz', query: 'Mabel Matiz Antidepresan audio' },
  ];

  /**
   * Müzik dizinini döndürür (yerel veya sunucu)
   */
  public static getTrendingDir(): string {
    const dir = path.join(process.cwd(), 'public', 'audio', 'trending');
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
        // ignore
      }
    }
    return dir;
  }

  /**
   * Manifest dosya yolu
   */
  public static getManifestPath(): string {
    return path.join(this.getTrendingDir(), 'manifest.json');
  }

  /**
   * Varsayılan fon müziği (fallback)
   */
  public static getFallbackTrack(): string {
    const fallbackPath = path.join(process.cwd(), 'public', 'audio', 'romantic-bg.mp3');
    if (fs.existsSync(fallbackPath)) {
      return fallbackPath;
    }
    return '/var/www/instaotomasyon/public/audio/romantic-bg.mp3';
  }

  /**
   * Sistemdeki yt-dlp ikilisini bulur
   */
  private static findYtDlp(): string | null {
    const paths = ['/usr/local/bin/yt-dlp', '/usr/bin/yt-dlp', 'yt-dlp'];
    for (const p of paths) {
      try {
        const cmd = process.platform === 'win32' ? `where ${p}` : `which ${p}`;
        execSync(cmd, { stdio: 'ignore' });
        return p;
      } catch {
        // try next
      }
    }
    return null;
  }

  /**
   * Mevcut trend şarkı havuzundaki tüm parçaları listeler
   */
  public static getManifest(): TrendingManifest {
    const manifestPath = this.getManifestPath();
    if (fs.existsSync(manifestPath)) {
      try {
        const content = fs.readFileSync(manifestPath, 'utf8');
        return JSON.parse(content);
      } catch (err) {
        console.warn('[TRENDING_MUSIC] Manifest okuma hatası:', err);
      }
    }

    return {
      lastRefreshedAt: new Date(0).toISOString(),
      totalTracks: 0,
      tracks: [],
    };
  }

  /**
   * Reels montajı için trend havuzundan rastgele bir şarkı seçer.
   * Havuzda müzik yoksa fallback müziği (romantic-bg.mp3) döndürür.
   */
  public static getRandomTrendingTrack(): { path: string; title: string; artist: string } {
    const trendingDir = this.getTrendingDir();
    const manifest = this.getManifest();

    // Dizin içindeki fiziksel mp3 dosyalarını doğrula
    let validTracks: { path: string; title: string; artist: string }[] = [];

    if (fs.existsSync(trendingDir)) {
      const files = fs.readdirSync(trendingDir).filter((f) => f.endsWith('.mp3'));
      for (const file of files) {
        const fullPath = path.join(trendingDir, file);
        try {
          const stat = fs.statSync(fullPath);
          if (stat.size > 50000) { // En az 50KB
            const meta = manifest.tracks.find((t) => t.filename === file);
            validTracks.push({
              path: fullPath,
              title: meta?.title || file.replace('.mp3', ''),
              artist: meta?.artist || 'Popüler Müzik',
            });
          }
        } catch {
          // ignore broken file
        }
      }
    }

    if (validTracks.length === 0) {
      const fallback = this.getFallbackTrack();
      console.log(`[TRENDING_MUSIC] Trend havuzunda parça bulunamadı, varsayılan fon müziği kullanılıyor: ${fallback}`);
      return {
        path: fallback,
        title: 'Romantik Akustik Fon',
        artist: 'Evlilik İlanları',
      };
    }

    // Rastgele birini seç
    const selected = validTracks[Math.floor(Math.random() * validTracks.length)];
    console.log(`[TRENDING_MUSIC] Reels için trend müzik seçildi: "${selected.artist} - ${selected.title}" (${selected.path})`);
    return selected;
  }

  /**
   * Havuzun tazeliğini kontrol eder. 7 günden eskiyse veya havuzda < 5 şarkı varsa otomatik yeniler.
   */
  public static async ensureTrendingPool(): Promise<{ refreshed: boolean; totalTracks: number; reason?: string }> {
    const manifest = this.getManifest();
    const lastDate = new Date(manifest.lastRefreshedAt).getTime();
    const now = Date.now();
    const diffDays = (now - lastDate) / (1000 * 60 * 60 * 24);

    const trendingDir = this.getTrendingDir();
    const existingMp3Count = fs.existsSync(trendingDir)
      ? fs.readdirSync(trendingDir).filter((f) => f.endsWith('.mp3')).length
      : 0;

    if (existingMp3Count >= 5 && diffDays < 7) {
      return {
        refreshed: false,
        totalTracks: existingMp3Count,
        reason: `Havuz güncel (${diffDays.toFixed(1)} gün önce yenilendi, ${existingMp3Count} şarkı mevcut).`,
      };
    }

    console.log(`[TRENDING_MUSIC] Trend müzik havuzu yenileniyor (Geçen gün: ${diffDays.toFixed(1)}, Mevcut şarkı: ${existingMp3Count})...`);
    const res = await this.refreshWeeklyTrending(true);
    return {
      refreshed: true,
      totalTracks: res.totalTracks,
      reason: 'Haftalık süre dolduğu veya havuz eksik olduğu için parçalar yenilendi.',
    };
  }

  /**
   * Trend müzik havuzunu tarar, indirir, 30 saniyelik en can alıcı nakarat bölümünü keser ve havuza kaydeder.
   */
  public static async refreshWeeklyTrending(force = false): Promise<{ success: boolean; totalTracks: number; message: string }> {
    if (this.isRefreshing) {
      return { success: false, totalTracks: 0, message: 'Müzik indirme işlemi zaten devam ediyor.' };
    }

    const ytdlp = this.findYtDlp();
    if (!ytdlp) {
      return { success: false, totalTracks: 0, message: 'Sunucuda yt-dlp bulunamadı.' };
    }

    this.isRefreshing = true;
    const trendingDir = this.getTrendingDir();
    if (!fs.existsSync(trendingDir)) {
      fs.mkdirSync(trendingDir, { recursive: true });
    }

    const manifest = this.getManifest();
    const downloadedTracks: TrendingTrack[] = [];
    const nodeRuntime = fs.existsSync('/usr/bin/node') ? '--js-runtimes node:/usr/bin/node' : '';

    console.log(`[TRENDING_MUSIC] Haftalık trend şarkı tarama ve indirme başlatılıyor. Hedef: ${this.CURATED_TRENDING_QUERIES.length} şarkı.`);

    try {
      for (const item of this.CURATED_TRENDING_QUERIES) {
        const filename = `${item.id}.mp3`;
        const destPath = path.join(trendingDir, filename);

        // Eğer dosya zaten varsa ve boyutu sağlamsa tekrar indirmeyebiliriz (force değilse)
        if (!force && fs.existsSync(destPath) && fs.statSync(destPath).size > 100000) {
          downloadedTracks.push({
            id: item.id,
            title: item.title,
            artist: item.artist,
            filename,
            path: destPath,
            addedAt: new Date().toISOString(),
          });
          continue;
        }

        try {
          console.log(`[TRENDING_MUSIC] İndiriliyor: ${item.artist} - ${item.title}...`);
          const tempOutput = path.join(trendingDir, `temp_${item.id}.%(ext)s`);

          // 30. saniyeden 65. saniyeye kadar 35 saniyelik en tatlı nakarat/söz bölümünü kes
          const cmd = `${ytdlp} ${nodeRuntime} -x --audio-format mp3 -o "${tempOutput}" --postprocessor-args "-ss 00:00:25 -to 00:01:00" "ytsearch1:${item.query}"`;
          
          await execPromise(cmd, { timeout: 45000 });

          const tempMp3 = path.join(trendingDir, `temp_${item.id}.mp3`);
          if (fs.existsSync(tempMp3) && fs.statSync(tempMp3).size > 50000) {
            if (fs.existsSync(destPath)) {
              fs.unlinkSync(destPath);
            }
            fs.renameSync(tempMp3, destPath);

            downloadedTracks.push({
              id: item.id,
              title: item.title,
              artist: item.artist,
              filename,
              path: destPath,
              addedAt: new Date().toISOString(),
            });
            console.log(`[TRENDING_MUSIC] Başarıyla eklendi: ${item.artist} - ${item.title}`);
          } else {
            console.warn(`[TRENDING_MUSIC] Şarkı indirilemedi veya boyutu yetersiz: ${item.title}`);
          }
        } catch (itemErr: unknown) {
          const msg = itemErr instanceof Error ? itemErr.message : String(itemErr);
          console.warn(`[TRENDING_MUSIC] "${item.title}" indirme hatası: ${msg}`);
        }
      }

      // Manifesti güncelle
      const newManifest: TrendingManifest = {
        lastRefreshedAt: new Date().toISOString(),
        totalTracks: downloadedTracks.length,
        tracks: downloadedTracks,
      };

      fs.writeFileSync(this.getManifestPath(), JSON.stringify(newManifest, null, 2), 'utf8');

      return {
        success: true,
        totalTracks: downloadedTracks.length,
        message: `${downloadedTracks.length} popüler trend şarkı havuza eklendi ve güncellendi.`,
      };
    } finally {
      this.isRefreshing = false;
    }
  }
}
