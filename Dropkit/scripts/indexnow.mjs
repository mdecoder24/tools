// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver) about the pages of the live site. Run it after a deploy that adds or changes pages.
const site = (process.env.VITE_SITE_URL?.trim() || 'https://dropkit.krudex.in').replace(/\/+$/, '');
const key = 'adfd5fc0f0de013f0ebd813cd474e845'; // public by design: public/<key>.txt proves that we own the site
const proof = await fetch(`${site}/${key}.txt`);
if ((await proof.text()).trim() !== key) throw new Error(`${site}/${key}.txt is not live yet. Deploy first.`);
const urlList = [...(await (await fetch(`${site}/sitemap.xml`)).text()).matchAll(/<loc>([^<]+)</g)].map((m) => m[1]);
if (!urlList.length) throw new Error('The live sitemap is empty.');
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(site).host, key, keyLocation: `${site}/${key}.txt`, urlList }) });
console.log(r.ok ? `Sent ${urlList.length} addresses.` : `IndexNow answered ${r.status}: ${await r.text()}`);
if (!r.ok) process.exitCode = 1;
