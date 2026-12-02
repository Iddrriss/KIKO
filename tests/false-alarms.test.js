// Real, everyday websites must never trigger a warning. One false alarm on a familiar site costs more trust than it earns.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/site-data.js';
import '../extension/site.js';
import '../extension/party.js';
import { assess } from '../extension/lib/assess.js';
import { lookup } from '../extension/lib/intel.js';

const SITES = `
https://www.google.com/ https://accounts.google.com/signin https://mail.google.com/mail/u/0/ https://docs.google.com/document/d/abc/edit
https://fonts.googleapis.com/css https://lh3.googleusercontent.com/a https://www.googletagmanager.com/gtm.js https://www.gstatic.com/x
https://login.microsoftonline.com/common/oauth2 https://outlook.live.com/mail/ https://www.microsoft.com/en-us/ https://account.microsoft.com/
https://www.apple.com/ https://appleid.apple.com/sign-in https://www.pineapple.com/ https://apply.com/
https://www.amazon.com/ https://www.amazon.co.uk/gp/css/account https://s3.amazonaws.com/bucket https://aws.amazon.com/console/
https://www.facebook.com/login https://www.instagram.com/accounts/login/ https://www.whatsapp.com/ https://web.whatsapp.com/
https://github.com/login https://raw.githubusercontent.com/a/b/main/x https://github.com/paypal/paypal-js/blob/main/src/login.ts
https://www.paypal.com/signin https://www.paypalobjects.com/x.js https://www.paypal-community.com/t5/Welcome/ct-p/en
https://secure.chase.com/web/auth/ https://www.purchase.com/account https://www.chase.com/personal https://www.wellsfargo.com/
https://www.netflix.com/login https://www.spotify.com/account/overview/ https://open.spotify.com/ https://discord.com/login https://cdn.discordapp.com/x
https://store.steampowered.com/login/ https://steamcommunity.com/id/me https://www.upstream.com/ https://stream.com/
https://www.linkedin.com/login https://www.dropbox.com/login https://www.binance.com/en/my/dashboard https://www.coinbase.com/signin
https://paystack.com/ https://dashboard.paystack.com/#/login https://flutterwave.com/ng https://dashboard.flutterwave.com/login
https://www.gtbank.com/ https://ibank.gtbank.com/ https://www.zenithbank.com/ https://www.accessbankplc.com/ https://www.firstbanknigeria.com/ https://www.opay.com/
https://www.copay.com/ https://www.reddit.com/r/apple/comments/abc/best_account_tips/ https://www.bbc.co.uk/news https://en.wikipedia.org/wiki/Google
https://www.nytimes.com/ https://stackoverflow.com/questions/1/login-page-not-working https://medium.com/@x/google-login-guide https://www.youtube.com/watch?v=x
https://www.jumia.com.ng/ https://www.konga.com/ https://www.nairaland.com/ https://punchng.com/ https://www.dstv.com/en-ng/ https://www.ncc.gov.ng/
https://www.adobe.com/ https://account.adobe.com/ https://www.docusign.com/ https://www.telegram.org/ https://web.telegram.org/k/ https://yahoo.com/ https://login.yahoo.com/
https://zoom.us/signin https://meet.google.com/abc-defg-hij https://www.canva.com/login https://www.notion.so/login https://app.slack.com/client/T0/C0
`.trim().split(/\s+/);

test(`no warning on ${SITES.length} everyday sites`, () => {
  const bad = [];
  for (const url of SITES) {
    const a = assess({ url, intel: lookup(url) });
    if (a.tier !== 'quiet') bad.push(`${url} -> ${a.level}/${a.tier}: ${a.findings.map(f => f.id).join(',')}`);
  }
  assert.deepEqual(bad, [], '\nFalse alarms:\n' + bad.join('\n'));
});

test('real lookalikes are still caught', () => {
  for (const url of ['https://paypa1.com/login', 'https://paypal-secure-login.com/', 'https://secure-paypal.com/signin', 'https://faceb00k-login.com/', 'https://rnicrosoft.com/', 'https://paypal.com.account-verify.net/', 'https://gooogle.com/signin', 'https://appleid-verify.com/', 'https://login.chase.secure-update.com/'])
    assert.ok(assess({ url, intel: lookup(url) }).findings.some(f => f.id === 'lookalike'), url);
});
