const puppeteer = require('puppeteer-core');

async function uploadToYouTubeShorts({ videoPath, title, description }) {
  console.log('[YOUTUBE] Connecting to browser...');
  const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222' });
  const p = await browser.newPage();
  await p.setViewport({ width: 1366, height: 900 });

  try {
    console.log('[YOUTUBE] Navigating to YouTube Studio...');
    await p.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await new Promise((r) => setTimeout(r, 4000));

    // Click "Create" button
    console.log('[YOUTUBE] Clicking Create button...');
    const createBtn = await p.$(
      '#create-icon, ytcp-button#create-icon, button[aria-label="Create"], ytcp-button#create-button'
    );
    if (createBtn) {
      await createBtn.click();
    } else {
      await p.evaluate(() => {
        const b = Array.from(document.querySelectorAll('ytcp-button, button')).find(
          (x) => x.innerText?.includes('Create') || x.innerText?.includes('Oluştur')
        );
        if (b) b.click();
      });
    }
    await new Promise((r) => setTimeout(r, 2000));

    // Click "Upload videos"
    console.log('[YOUTUBE] Clicking Upload videos...');
    const uploadItem = await p.$('tp-yt-paper-item#text-item-0, ytcp-text-menu tp-yt-paper-item');
    if (uploadItem) {
      await uploadItem.click();
    } else {
      await p.evaluate(() => {
        const item = Array.from(document.querySelectorAll('tp-yt-paper-item, ytcp-menu-service-item')).find(
          (x) => x.innerText?.includes('Upload') || x.innerText?.includes('Video yükle')
        );
        if (item) item.click();
      });
    }

    // Wait for file input
    console.log('[YOUTUBE] Waiting for file input...');
    const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
    if (!fileInput) throw new Error('YouTube file input not found');

    console.log('[YOUTUBE] Uploading file:', videoPath);
    await fileInput.uploadFile(videoPath);
    await new Promise((r) => setTimeout(r, 8000));

    // Fill Title
    console.log('[YOUTUBE] Setting title...');
    try {
      const titleBox = await p.waitForSelector(
        '#title-textarea #textbox, [aria-label*="Add a title" i], #textbox[contenteditable="true"]',
        { timeout: 10000 }
      );
      if (titleBox) {
        await titleBox.click();
        await p.keyboard.down('Control');
        await p.keyboard.press('KeyA');
        await p.keyboard.up('Control');
        await p.keyboard.press('Backspace');
        await p.keyboard.type(title, { delay: 10 });
      }
    } catch (e) {
      console.warn('[YOUTUBE] Title box warning:', e.message);
    }
    await new Promise((r) => setTimeout(r, 1500));

    // Fill Description
    console.log('[YOUTUBE] Setting description...');
    try {
      const descBox = await p.$(
        '#description-textarea #textbox, [aria-label*="Tell viewers about your video" i]'
      );
      if (descBox) {
        await descBox.click();
        await p.keyboard.type(description, { delay: 10 });
      }
    } catch (e) {
      console.warn('[YOUTUBE] Description box warning:', e.message);
    }
    await new Promise((r) => setTimeout(r, 1500));

    // Select "Not made for kids"
    console.log('[YOUTUBE] Selecting Not Made for Kids...');
    await p.evaluate(() => {
      const notForKids = document.querySelector(
        'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"], [name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]'
      );
      if (notForKids) notForKids.click();
    });
    await new Promise((r) => setTimeout(r, 2000));

    // Click Next (Video elements)
    console.log('[YOUTUBE] Next 1...');
    await p.evaluate(() => {
      const nextBtn = document.querySelector('#next-button');
      if (nextBtn) nextBtn.click();
    });
    await new Promise((r) => setTimeout(r, 2500));

    // Click Next (Checks)
    console.log('[YOUTUBE] Next 2...');
    await p.evaluate(() => {
      const nextBtn = document.querySelector('#next-button');
      if (nextBtn) nextBtn.click();
    });
    await new Promise((r) => setTimeout(r, 2500));

    // Click Next (Visibility)
    console.log('[YOUTUBE] Next 3...');
    await p.evaluate(() => {
      const nextBtn = document.querySelector('#next-button');
      if (nextBtn) nextBtn.click();
    });
    await new Promise((r) => setTimeout(r, 3000));

    // Select "Public" visibility
    console.log('[YOUTUBE] Selecting Public visibility...');
    await p.evaluate(() => {
      const publicRadio = document.querySelector(
        'tp-yt-paper-radio-button[name="PUBLIC"], [name="PUBLIC"]'
      );
      if (publicRadio) publicRadio.click();
    });
    await new Promise((r) => setTimeout(r, 2000));

    // Save/Publish button
    console.log('[YOUTUBE] Clicking Publish/Done...');
    await p.screenshot({ path: '/tmp/yt_before_publish.png' });
    const published = await p.evaluate(() => {
      const doneBtn = document.querySelector('#done-button');
      if (doneBtn) {
        doneBtn.click();
        return true;
      }
      return false;
    });
    console.log('[YOUTUBE] Publish button clicked:', published);
    await new Promise((r) => setTimeout(r, 6000));
    await p.screenshot({ path: '/tmp/yt_published.png' });
    console.log('[YOUTUBE] Upload process completed successfully!');
    return { success: true };
  } finally {
    await p.close();
    browser.disconnect();
  }
}

uploadToYouTubeShorts({
  videoPath: '/tmp/test_full_branded.mp4',
  title: 'İki Kalbin Sessiz Anlaşması #Shorts',
  description: 'Gözlerinin içine baktığında huzur bulduğun biri... İşte gerçek evlilik böyle bir güvende başlar.',
}).catch(console.error);
