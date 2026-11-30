const puppeteer = require('puppeteer-core');

async function uploadToTikTok({ videoPath, caption }) {
  console.log('[TIKTOK] Connecting to browser...');
  const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222' });
  const p = await browser.newPage();
  await p.setViewport({ width: 1366, height: 900 });

  try {
    console.log('[TIKTOK] Navigating to TikTok Studio Upload...');
    await p.goto('https://www.tiktok.com/tiktokstudio/upload', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await new Promise((r) => setTimeout(r, 5000));

    console.log('[TIKTOK] Waiting for file input...');
    const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
    if (!fileInput) throw new Error('TikTok file input not found');

    console.log('[TIKTOK] Uploading file:', videoPath);
    await fileInput.uploadFile(videoPath);
    await new Promise((r) => setTimeout(r, 8000));

    await p.screenshot({ path: '/tmp/tt_after_file_upload.png' });

    // Inspect description editor
    console.log('[TIKTOK] Looking for caption editor...');
    const editor = await p.$(
      'div[contenteditable="true"], div.public-DraftEditor-content, div[role="textbox"]'
    );
    if (editor) {
      console.log('[TIKTOK] Caption editor found! Typing caption...');
      await editor.click();
      await p.keyboard.down('Control');
      await p.keyboard.press('KeyA');
      await p.keyboard.up('Control');
      await p.keyboard.press('Backspace');
      await p.keyboard.type(caption, { delay: 10 });
    } else {
      console.warn('[TIKTOK] Caption editor not found directly, checking textareas...');
      const ta = await p.$('textarea');
      if (ta) {
        await ta.click();
        await p.keyboard.type(caption, { delay: 10 });
      }
    }
    await new Promise((r) => setTimeout(r, 2000));

    // Look for Post button
    console.log('[TIKTOK] Looking for Post button...');
    await p.screenshot({ path: '/tmp/tt_before_post.png' });
    const postClicked = await p.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
      const b = btns.find(
        (x) =>
          x.innerText?.trim() === 'Post' ||
          x.innerText?.trim() === 'Yayınla' ||
          x.innerText?.trim() === 'Paylaş'
      );
      if (b) {
        b.click();
        return true;
      }
      return false;
    });
    console.log('[TIKTOK] Post button clicked:', postClicked);

    await new Promise((r) => setTimeout(r, 8000));
    await p.screenshot({ path: '/tmp/tt_after_post.png' });
    console.log('[TIKTOK] Upload process completed!');
    return { success: true };
  } finally {
    await p.close();
    browser.disconnect();
  }
}

uploadToTikTok({
  videoPath: '/tmp/test_full_branded.mp4',
  caption: 'İki Kalbin Sessiz Anlaşması... Nasibin olan insan, kalbini asla yormaz.',
}).catch(console.error);
