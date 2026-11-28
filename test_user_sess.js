const puppeteer = require('/var/www/instaotomasyon/node_modules/puppeteer-core');
const fs = require('fs');

const SESS = 'TWc9PSYxS29IWndJTzlRY0l0OEpURm01b3VXeURvR0NqUzE0aXRWZHcyZXI0d2UzaEJIV2ZFNmF4SXFubi85UDI2VGpOTkNSNytLYXFpWWxZam1YMjM0TzNuSVozdjdGQnoyVTR4QjQwSkduZ2RRbFlLaC91bVIra2RhNEFwZm5ML0VyRzA1QnhIcnowQ21zNHErUFNFeXRvOEdaQjNrZFd4cXl5UDdjZndZeVRtdEFSdUtEaEJiQVB4STBtUSs2cDRjR01yRFdWUmJhV2JldjJNc0NybmhmZ3FsblBjT0JGQnZjTURJcXkxclVMYWNWSVRwc05NOFEvT1F3RVpnSVBTSTA1MGZaakZMc2RjSnN6WkFhS2tFc2IzZFM2allpRVpOanFsYzVicDJpVVFCQ0htc1FxZ3FkYWxmcytXOTRJQ0FEbExtR0J5Yjk2QjcxQmtZWWZYNE1Ka3ZUWFlVMnQvWDk5OU9obEFTSjU3YUR1L3BHWEt6QVd5QVNZeXc4L3BzSlE1bGVlakM5ZExvalZqRXFMU1VIOWFDRTNJclFhb3FJZDZyakR2MFZ1WVpCbFF2RWRnUTV3L1g0eEswU1Y2SEJZdHMyQ0cxOTlsRlJVU2J5S0xhTzJ3Rm50Nng4ZVp5ZWNUMXRiUkQ4RGZIVEtlMWlnSjJVSU8vN2tEalhkNitBTzFhbkFvT0EzQXNqTy9PeEtwUytBMXQ5NE02QWZoZENYZ3FidnBXNWZiRVYyUHBQU0lsNDRWb3VIZ2haRlI1WDRVS0U1TksvdHVGTXI5Sm4yUlN3Q0JMQ21jL1BaaThQZWZNQ0NqOGc1YUd5MlZ2YXBGeGNtT2VITUlLeW8vY1pBOCtaU3hZVmc0V3BVZ3JXUkJIdm9tWERuVlBiWkxRMUZKMFMzYnhSYVdwZTFaa0RFcUtsYnBFOFlIT0o0WHJMaDJiZzE5djZNN3plQy9wTTgrejJxNElRSEJQdzNVaWxKdm1ENnZleXJnUXFJSVhBK3J0UjNsT25NNzJEYWQyWGw0QWJzaWNTUFB1YUVuOEdHY0JabURJVzRNK3JWY2V6dmpuRUNHaWxpeW5GRHdMRFBTdzhTRTA5ekdZMGlIYlljc3VVZDhpUkxERGZoWXhaeWoxYlBoQ04rbEpncjJnOWo3S0ZSQ2oyTU9oeXBkS0dXSFhTNnpySUovbFU0L3lrTy9NdktjWlc1ajNmMVY2T2dBUjQwYUNsbUJCYkJRRzF0d2FRUHdNWWhpNURsM2pGTXdXMTJyYzVuV3g0bVlLeTBaZWp4c2dlSzQyVW4rTHNobTdWUEJnY01LeWtSWHNCaFFKZEZEZGZ2WUN5WUZSYXpLRnRrRVd3VVF6REJ3bTVhNkNqT0VSckJ1cDFCTmx4cit0UFNmNlpJYUplcnVBekluTURncEFGVzhGcDBGb2hSZSs0ZnlHRXlFWVFRTThVWHM4TmhMc2VhczVLblc5dVNIUERIOWVwU05MOGNyQlVKSUUxOGlUWGkrdWUxdEFrYnpuZjRNN1JkVGNWbHdNYXFZYzNHR0s1UnI1ZDZ0c3RlOFJOczVXeUJRVThMK1FOUVlpRUtCUTQrMGVFK3RPa2dGZ2lKckdBcmtONjdtR1UyOEJjeWN1aWhMWHo1NGJ0SGcydEtScXFSNjZIYSt3azRKcGhVcXVSMFh5dDJNTXpRTjBFSUdxN2dEeGtvRkN3cjEzRStDLzNpM3ZyakJzOVVFMW94QmgreDJMQ0Y1Smp1alEzK3lPVWo0NHpobzMzR3p4L3lWNW13Vkp0encwVGImMEJQdGtxQzNHcytkdTN2Z0lERm82MnlBaEpRPQ==';

async function test() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1280,1024']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 1024 });
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36');

  await page.setCookie(
    { name: '_auth', value: '1', domain: '.pinterest.com', path: '/' },
    { name: '_pinterest_sess', value: SESS, domain: '.pinterest.com', path: '/', httpOnly: true, secure: true }
  );

  console.log('Navigating to pin 1083256516653451643 with user session...');
  await page.goto('https://tr.pinterest.com/pin/1083256516653451643/', { waitUntil: 'networkidle2' });
  await page.screenshot({ path: '/tmp/logged_in_pin.png' });

  // Test GraphQL call
  const res = await page.evaluate(async () => {
    const csrf = (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || '';
    const r = await fetch('/_/graphql/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRFToken': csrf,
        'X-Pinterest-AppState': 'active',
        'X-Pinterest-GraphQL-Name': 'GatedCloseupRelatedPinsFeedQuery',
        'X-Pinterest-Source-Url': '/pin/1083256516653451643/'
      },
      body: JSON.stringify({
        queryHash: '22d4b5f01f07c1be71875fc3555a98a630cb701ea7090b818d4dc456325515e6',
        variables: { pinId: '1083256516653451643', count: 60 }
      })
    });
    return await r.json();
  });

  const edges = res?.data?.v3RelatedPinsForPinSeoQuery?.data?.connection?.edges || [];
  console.log('EDGES RETURNED:', edges.length);
  if (edges.length > 0) {
    const videoPins = edges.filter(e => e?.node?.videos?.videoList);
    console.log('Total VIDEO pins found:', videoPins.length);
    console.log('Sample video title:', videoPins[0]?.node?.title || videoPins[0]?.node?.grid_title);
    console.log('Sample video URL:', Object.values(videoPins[0]?.node?.videos?.videoList || {})[0]?.url);
  }

  await browser.close();
}

test().catch(console.error);
