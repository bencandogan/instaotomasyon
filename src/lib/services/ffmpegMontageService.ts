// Evlilik İlanları - FFmpeg Video Montaj Motoru
// Ham videoları Instagram Reels standartlarında (9:16 dikey, Türkçe altyazı, marka filigranı, telifsiz fon müziği) montajlar.

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { downloadVideoToTemp } from './videoDownloadHelper';
import { TrendingMusicService } from './trendingMusicService';

export interface MontageSub {
  start?: number;
  end?: number;
  text: string;
}

export interface RenderReelParams {
  inputPath: string;
  subtitles?: MontageSub[];
  durationSeconds?: number;
  brandName?: string;
  ctaText?: string;
}

export class FFmpegMontageService {
  /**
   * Emojileri temizleyerek fontconfig karakter eşleşme hatalarını önler
   */
  private static cleanText(text: string): string {
    return text
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F1E0}-\u{1F1FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F900}-\u{1F9FF}\u{1F018}-\u{1F270}\u{2388}\u{200D}]/gu, '')
      .replace(/[💍✨❤️📲🌹🕊️💭🤲💬]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Saniyeyi ASS zaman formatına (H:MM:SS.cs) dönüştürür
   */
  private static formatAssTime(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const cs = Math.floor((seconds % 1) * 100);
    return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
  }

  static generateFFmpegCommand(options: { inputVideoUrl?: string; watermarkText?: string } = {}) {
    return {
      filterComplex: `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,drawtext=text='${options.watermarkText || 'Evlilik İlanları'}':fontsize=42:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=10:x=(w-text_w)/2:y=120[v]`,
    };
  }

  static generateAssSubtitles(subtitles: MontageSub[] = []): string {
    const header = `[Script Info]
Title: Evlilik İlanları Reels
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,52,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,3.5,1.5,2,40,40,240,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
    let dialogue = '';
    subtitles.forEach((s, idx) => {
      const start = s.start ?? idx * 3;
      const end = s.end ?? (idx + 1) * 3;
      dialogue += `Dialogue: 0,${this.formatAssTime(start)},${this.formatAssTime(end)},Default,,0,0,0,,{\\b1}${this.cleanText(s.text)}{\\b0}\n`;
    });
    return header + dialogue;
  }

  private static findFile(candidates: string[]): string | null {
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  /**
   * Ham videoyu alır; 9:16 dikey kırpar, üzerine:
   * 1. Üst Sabit Rozet (badge_top.png)
   * 2. Video Ortası Çıkartması (mid_sticker.png)
   * 3. Video Sonu Kapanış Kartı (outro_full.png)
   * 4. Dinamik Türkçe Altyazılar
   * 5. Telifsiz Romantik Fon Müziği (romantic-bg.mp3)
   * ekleyerek tam montajlı Instagram Reels / İndirilebilir MP4 oluşturur.
   */
  static async renderEditedReel(params: RenderReelParams): Promise<string> {
    const { inputPath, subtitles = [], durationSeconds = 14 } = params;

    // Eğer inputPath bir web URL'si ise geçici yerel dosyaya indir
    let localInputPath = inputPath;
    let isTempDownloaded = false;
    if (inputPath.startsWith('http://') || inputPath.startsWith('https://')) {
      console.log(`[FFMPEG_MONTAGE] Kaynak video indiriliyor: ${inputPath}`);
      localInputPath = await downloadVideoToTemp(inputPath);
      isTempDownloaded = true;
    }

    const outputPath = path.join('/tmp', `insta_montaged_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.mp4`);
    const assPath = path.join('/tmp', `insta_subs_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.ass`);

    // Marka ve görsel varlıkları bul
    const badgePath = this.findFile([
      path.join(process.cwd(), 'public', 'branding', 'badge_top.png'),
      '/var/www/instaotomasyon/public/branding/badge_top.png',
    ]);

    const stickerPath = this.findFile([
      path.join(process.cwd(), 'public', 'branding', 'mid_sticker.png'),
      '/var/www/instaotomasyon/public/branding/mid_sticker.png',
    ]);

    const outroPath = this.findFile([
      path.join(process.cwd(), 'public', 'branding', 'outro_full.png'),
      '/var/www/instaotomasyon/public/branding/outro_full.png',
    ]);

    const selectedMusic = TrendingMusicService.getRandomTrendingTrack();
    const audioPath = selectedMusic.path;
    console.log(`[FFMPEG_MONTAGE] Reels fon müziği seçildi: "${selectedMusic.artist} - ${selectedMusic.title}" (${audioPath})`);

    // Altyazı listesi hazırla
    const cleanSubs = subtitles.length > 0
      ? subtitles.map((s) => ({ ...s, text: this.cleanText(s.text) })).filter((s) => s.text.length > 0)
      : [
          { text: 'Gözlerinin içine baktığında huzur bulduğun biri...' },
          { text: 'İşte gerçek evlilik böyle bir güvende başlar.' },
          { text: 'Nasibin olan insan, kalbini asla yormaz.' },
        ];

    const targetDuration = Math.max(10, Math.min(20, durationSeconds));
    const outroDuration = 3.5;
    const contentDuration = targetDuration - outroDuration;
    const step = contentDuration / cleanSubs.length;

    // ASS altyazı dosyası oluştur (Alt kutulu, temiz okunabilir)
    const assHeader = `[Script Info]
Title: Evlilik İlanları Reels
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Subtitle,DejaVu Sans,48,&H00FFFFFF,&H000000FF,&H00000000,&H90000000,-1,0,0,0,100,100,0,0,3,16,0,2,50,50,260,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const subEvents = cleanSubs.map((sub, idx) => {
      const startSec = idx * step;
      const endSec = (idx + 1) * step;
      return `Dialogue: 0,${this.formatAssTime(startSec)},${this.formatAssTime(endSec)},Subtitle,,0,0,0,,{\\b1}${sub.text}{\\b0}`;
    });

    const fullAss = `${assHeader}${subEvents.join('\n')}\n`;
    fs.writeFileSync(assPath, fullAss, 'utf8');

    console.log(`[FFMPEG_MONTAGE] Montaj başlatılıyor. Rozet: ${Boolean(badgePath)}, Çıkartma: ${Boolean(stickerPath)}, Outro: ${Boolean(outroPath)}, Müzik: ${Boolean(audioPath)}`);
    const startTime = Date.now();

    try {
      // Girdileri topla
      const inputs: string[] = [`-i "${localInputPath}"`];
      let badgeIdx = -1;
      let stickerIdx = -1;
      let outroIdx = -1;
      let audioIdx = -1;

      if (badgePath) {
        inputs.push(`-loop 1 -i "${badgePath}"`);
        badgeIdx = inputs.length - 1;
      }
      if (stickerPath) {
        inputs.push(`-loop 1 -i "${stickerPath}"`);
        stickerIdx = inputs.length - 1;
      }
      if (outroPath) {
        inputs.push(`-loop 1 -i "${outroPath}"`);
        outroIdx = inputs.length - 1;
      }
      if (audioPath) {
        inputs.push(`-i "${audioPath}"`);
        audioIdx = inputs.length - 1;
      }

      // Filter graph inşa et
      const filterParts: string[] = [];
      filterParts.push(`[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[v0]`);

      let lastV = 'v0';

      // 1. Üst Rozet (badge_top)
      if (badgeIdx !== -1) {
        filterParts.push(`[${badgeIdx}:v]format=rgba[badge]`);
        filterParts.push(`[${lastV}][badge]overlay=(W-w)/2:90:enable='between(t,0,${contentDuration})'[v_badge]`);
        lastV = 'v_badge';
      }

      // 2. Orta Çıkartma (mid_sticker - videonun %35-%75 arası)
      if (stickerIdx !== -1) {
        const stickerStart = (contentDuration * 0.35).toFixed(1);
        const stickerEnd = (contentDuration * 0.85).toFixed(1);
        filterParts.push(`[${stickerIdx}:v]format=rgba[sticker]`);
        filterParts.push(`[${lastV}][sticker]overlay=(W-w)/2:1250:enable='between(t,${stickerStart},${stickerEnd})'[v_sticker]`);
        lastV = 'v_sticker';
      }

      // 3. Outro Kapanış Kartı (outro_full - son 3.5 sn)
      if (outroIdx !== -1) {
        filterParts.push(`[${outroIdx}:v]format=rgba,fade=t=in:st=${contentDuration}:d=0.5:alpha=1[outrofaded]`);
        filterParts.push(`[${lastV}][outrofaded]overlay=0:0:enable='gte(t,${contentDuration})'[v_outro]`);
        lastV = 'v_outro';
      }

      // 4. Altyazılar
      filterParts.push(`[${lastV}]subtitles='${assPath}':force_style='Alignment=2,MarginV=260,BorderStyle=3,Outline=16,OutlineColour=&H90000000,PrimaryColour=&H00FFFFFF,Fontsize=48'[v]`);

      // Ses akışı
      let mapAudio = '-map 0:a?';
      if (audioIdx !== -1) {
        filterParts.push(`[${audioIdx}:a]volume=0.85,afade=t=out:st=${targetDuration - 1.5}:d=1.5[a]`);
        mapAudio = '-map "[a]"';
      }

      const filterComplex = filterParts.join(';');
      const cmd = `ffmpeg -y ${inputs.join(' ')} -filter_complex "${filterComplex}" -map "[v]" ${mapAudio} -c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 192k -t ${targetDuration} "${outputPath}"`;

      execSync(cmd, { timeout: 90000 });

      if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size < 100000) {
        throw new Error('Montaj çıktısı oluşturulamadı veya dosya boyutu çok küçük.');
      }

      const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
      const outSizeMb = (fs.statSync(outputPath).size / (1024 * 1024)).toFixed(2);
      console.log(`[FFMPEG_MONTAGE] Montaj başarıyla tamamlandı: ${outputPath} (${outSizeMb} MB, ${elapsedSec}s)`);

      return outputPath;
    } finally {
      try {
        if (fs.existsSync(assPath)) fs.unlinkSync(assPath);
        if (isTempDownloaded && fs.existsSync(localInputPath)) fs.unlinkSync(localInputPath);
      } catch {}
    }
  }
}
