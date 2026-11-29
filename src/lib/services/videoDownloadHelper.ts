import fs from 'fs';
import path from 'path';
import http from 'http';
import https from 'https';
import { execSync } from 'child_process';

function checkUrlHead(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const client = url.startsWith('https') ? https : http;
      const req = client.request(url, { method: 'HEAD', timeout: 5000 }, (res) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    } catch {
      resolve(false);
    }
  });
}

function streamDownload(url: string, destPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    const client = url.startsWith('https') ? https : http;
    client.get(url, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return streamDownload(response.headers.location, destPath).then(resolve).catch(reject);
      }
      if (response.statusCode !== 200) {
        fs.unlink(destPath, () => {});
        return reject(new Error(`İndirme başarısız: HTTP ${response.statusCode}`));
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

export async function downloadVideoToTemp(url: string, extension = 'mp4'): Promise<string> {
  if (url.startsWith('/') && fs.existsSync(url)) {
    return url;
  }
  if (url.startsWith('/output/') || url.startsWith('/branding/') || url.startsWith('/audio/')) {
    const local = path.join(process.cwd(), 'public', url);
    if (fs.existsSync(local)) return local;
  }

  const tempPath = path.join('/tmp', `vid_dl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${extension}`);

  if (url.includes('.m3u8') || url.includes('/videos/iht/hls/') || url.includes('/videos/mc/hls/')) {
    console.log(`[DOWNLOAD] Pinterest HLS bağlantısı tespit edildi: ${url}`);
    const direct720p = url.replace(/\/videos\/(iht|mc)\/hls\//, '/videos/mc/720p/').replace('.m3u8', '.mp4');
    const is720Available = await checkUrlHead(direct720p);
    if (is720Available) {
      try {
        await streamDownload(direct720p, tempPath);
        if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 50000) {
          return tempPath;
        }
      } catch (e) {
        console.warn(`[DOWNLOAD_720P_WARN]`, e);
      }
    }

    const cmfvVideo = url.replace('.m3u8', '_720w.cmfv');
    const cmfaAudio = url.replace('.m3u8', '_a.cmfa');
    const isCmfvAvailable = await checkUrlHead(cmfvVideo);

    if (isCmfvAvailable) {
      const hasAudio = await checkUrlHead(cmfaAudio);
      try {
        const cmd = hasAudio
          ? `ffmpeg -y -i "${cmfvVideo}" -i "${cmfaAudio}" -c copy "${tempPath}"`
          : `ffmpeg -y -i "${cmfvVideo}" -c copy "${tempPath}"`;
        execSync(cmd, { stdio: 'ignore', timeout: 45000 });
        if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 50000) {
          return tempPath;
        }
      } catch (e) {
        console.warn(`[DOWNLOAD_CMFV_WARN]`, e);
      }
    }

    try {
      execSync(`ffmpeg -y -i "${url}" -c copy -bsf:a aac_adtstoasc "${tempPath}"`, { stdio: 'ignore', timeout: 45000 });
      if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 50000) {
        return tempPath;
      }
    } catch (e) {
      console.warn(`[DOWNLOAD_HLS_WARN]`, e);
    }
  }

  await streamDownload(url, tempPath);
  return tempPath;
}
