const puppeteer = require('puppeteer-core');

async function testFbPublish() {
  const browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222' });
  const p = await browser.newPage();
  await p.setViewport({ width: 1366, height: 900 });

  try {
    console.log('[FB_REELS] Navigating to https://www.facebook.com/reels/create ...');
    await p.goto('https://www.facebook.com/reels/create', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await new Promise(r => setTimeout(r, 4000));

    console.log('[FB_REELS] Uploading video: /tmp/test_full_branded.mp4');
    const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
    await fileInput.uploadFile('/tmp/test_full_branded.mp4');

    // Wait until upload finishes
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 1500));
      const uploading = await p.evaluate(() => document.body.innerText.includes('Uploading Video'));
      if (!uploading) {
        console.log('[FB_REELS] Video uploaded!');
        break;
      }
    }
    await new Promise(r => setTimeout(r, 1000));

    // Step 1: Click Next
    console.log('[FB_REELS] Step 1 -> Next');
    await p.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
      const nextBtn = btns.find(b => b.innerText?.trim() === 'Next' || b.getAttribute('aria-label') === 'Next');
      if (nextBtn) nextBtn.click();
    });
    await new Promise(r => setTimeout(r, 2500));

    // Step 2: Click Next (skip audio/trim)
    console.log('[FB_REELS] Step 2 -> Next');
    await p.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
      const nextBtn = btns.find(b => b.innerText?.trim() === 'Next' || b.getAttribute('aria-label') === 'Next');
      if (nextBtn) nextBtn.click();
    });
    await new Promise(r => setTimeout(r, 2500));

    // Step 3: Type caption
    console.log('[FB_REELS] Step 3 -> Caption');
    const descBox = await p.$('div[role="textbox"], div[contenteditable="true"], textarea');
    if (descBox) {
      await descBox.click();
      await p.keyboard.type('İki Kalbin Sessiz Anlaşması... Nasibin olan insan, kalbini asla yormaz.', { delay: 10 });
    }

    // Wait until Copyright check is finished and Post is enabled
    console.log('[FB_REELS] Waiting for copyright check to complete...');
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 1500));
      const postState = await p.evaluate(() => {
        const text = document.body.innerText;
        const checking = text.includes('Checking for copyrighted content');
        const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
        const pub = btns.find(b => ['Post', 'Publish', 'Paylaş'].includes(b.innerText?.trim()));
        const disabled = pub?.getAttribute('aria-disabled') === 'true';
        return { checking, postFound: Boolean(pub), disabled };
      });
      console.log(`[FB_REELS] Post readiness check ${i}:`, postState);
      if (!postState.checking && postState.postFound && !postState.disabled) {
        console.log('[FB_REELS] Copyright check complete and Post button is active!');
        break;
      }
    }

    await p.screenshot({ path: '/tmp/fb_reel_ready_to_post.png' });

    // Click Post!
    console.log('[FB_REELS] Clicking Post...');
    const postClicked = await p.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
      const pub = btns.find(b => ['Post', 'Publish', 'Paylaş'].includes(b.innerText?.trim()));
      if (pub) {
        pub.click();
        return true;
      }
      return false;
    });
    console.log('[FB_REELS] Post clicked:', postClicked);

    // Wait for publication completion (modal closes / redirect to reels)
    await new Promise(r => setTimeout(r, 10000));
    await p.screenshot({ path: '/tmp/fb_reel_published_success.png' });
    console.log('[FB_REELS] Completed! Success screenshot saved.');
  } finally {
    await p.close();
    browser.disconnect();
  }
}

testFbPublish().catch(console.error);
