#!/usr/bin/env node
// Yayın sonrası denetim. Yalnız okur: siteye kayıt yazmaz.
//
// Kullanım:
//   node deploy/yayin-dogrula.mjs https://site-adresi
//   node deploy/yayin-dogrula.mjs https://site-adresi --kullanici kisi@ornek.com
//
// Betik Node 24 ile çalışır ve ek paket istemez. Yalnız verilen siteye istek atar.
// `--kullanici` verilirse parola terminalden sorulur. Parola komut satırından, dosyadan ya da ortamdan okunmaz.
// Girişli denetim beş ürün ucunu okur ve sonunda oturumu kapatır.
//
// Her satır bir denetimdir:
//   GEÇTİ   beklenen yanıt geldi.
//   KALDI   beklenen yanıt gelmedi. Betik 1 koduyla biter.
//   BİLGİ   kurulum biçimine göre değişen bir durum. Karar sizindir.
//   ATLANDI denetim bu adreste yapılamadı.

import readline from "node:readline";

const YONLENDIRICI = "/api/method/sales_partner_core.rest.yonlendir";
const SURE_MS = 20000;
const URUN_UCLARI = ["oturum", "crm/izinler", "crm/adaylar", "crm/firsatlar", "crm/gorevler"];

const girdiler = process.argv.slice(2);
const adres = girdiler.find((g) => !g.startsWith("--") && girdiler[girdiler.indexOf(g) - 1] !== "--kullanici");
const kullaniciSirasi = girdiler.indexOf("--kullanici");
const kullanici = kullaniciSirasi >= 0 ? girdiler[kullaniciSirasi + 1] : null;
const taninmayan = girdiler.filter((g) => g.startsWith("--") && g !== "--kullanici");

if (!adres || taninmayan.length > 0 || (kullaniciSirasi >= 0 && !kullanici)) {
  console.error("Kullanım: node deploy/yayin-dogrula.mjs <site adresi> [--kullanici <e-posta>]");
  console.error("Örnek: node deploy/yayin-dogrula.mjs https://crm.ornek.com");
  if (taninmayan.length > 0) console.error(`Tanınmayan seçenek: ${taninmayan.join(", ")}. Parola komut satırından verilmez.`);
  process.exit(2);
}

let kok;
try {
  kok = new URL(adres);
} catch {
  console.error("Site adresi okunamadı. Adresi https:// ile başlatın. Örnek: https://crm.ornek.com");
  process.exit(2);
}
if (!["http:", "https:"].includes(kok.protocol)) {
  console.error("Site adresi http:// ya da https:// ile başlamalı.");
  process.exit(2);
}
const taban = kok.origin;
const yerel = ["localhost", "127.0.0.1", "[::1]"].includes(kok.hostname) || kok.hostname.endsWith(".localhost");

let kalan = 0;
const cerezler = new Map();
// Oturumun CSRF belirteci. Çıkış isteği bu belirteci taşır.
let csrf = "";
// Uygulama kurulu değilse yönlendiriciye bağlı denetimler yapılmaz.
let kurulu = false;

function yaz(sonuc, ad, ayrinti) {
  if (sonuc === "KALDI") kalan += 1;
  console.log(`${sonuc.padEnd(8)}${ad}. ${ayrinti}`);
}

function cerezBasligi() {
  return [...cerezler].map(([ad, deger]) => `${ad}=${deger}`).join("; ");
}

async function iste(yol, secenekler = {}) {
  const basliklar = { Accept: "application/json", ...(secenekler.headers ?? {}) };
  if (cerezler.size > 0) basliklar.Cookie = cerezBasligi();
  const yanit = await fetch(new URL(yol, taban), {
    method: secenekler.method ?? "GET",
    headers: basliklar,
    body: secenekler.body,
    redirect: "manual",
    signal: AbortSignal.timeout(SURE_MS),
  });
  for (const satir of yanit.headers.getSetCookie()) {
    const [cift] = satir.split(";");
    const ayrac = cift.indexOf("=");
    if (ayrac > 0) cerezler.set(cift.slice(0, ayrac).trim(), cift.slice(ayrac + 1).trim());
  }
  const metin = await yanit.text();
  let govde = null;
  try {
    govde = JSON.parse(metin);
  } catch {
    govde = null;
  }
  return { durum: yanit.status, basliklar: yanit.headers, metin, govde };
}

function uc(yol) {
  return `${YONLENDIRICI}?yol=${encodeURIComponent(yol)}`;
}

async function kuruluysa(ad, is) {
  if (!kurulu) {
    yaz("ATLANDI", ad, "Uygulama kurulu değil. Bu denetim yapılmadı.");
    return;
  }
  await dene(ad, is);
}

async function dene(ad, is) {
  try {
    await is();
  } catch (hata) {
    const neden = hata?.name === "TimeoutError" ? `Site ${SURE_MS / 1000} saniyede yanıt vermedi.` : `İstek gönderilemedi: ${hata?.cause?.code ?? hata?.message ?? hata}.`;
    yaz("KALDI", ad, neden);
  }
}

function parolaSor(soru) {
  // Parola yalnız terminalden okunur. Yazılan harfler ekranda görünmez.
  return new Promise((coz, reddet) => {
    if (!process.stdin.isTTY) {
      reddet(new Error("Parola yalnız terminalden okunur. Betiği bir terminalde çalıştırın."));
      return;
    }
    const arayuz = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let gizle = false;
    arayuz._writeToOutput = (metin) => {
      if (!gizle) arayuz.output.write(metin);
    };
    arayuz.question(soru, (cevap) => {
      arayuz.close();
      process.stdout.write("\n");
      coz(cevap);
    });
    gizle = true;
  });
}

// --- Girişsiz denetimler -------------------------------------------------------------

await dene("Uygulama kurulu", async () => {
  const y = await iste(uc("oturum"));
  if (y.durum === 401 && y.govde?.kod === "oturum-yok") {
    kurulu = true;
    yaz("GEÇTİ", "Uygulama kurulu", "Yönlendirici oturumsuz isteğe 401 `oturum-yok` yanıtını verdi.");
  } else if (y.metin.includes("is not installed")) {
    yaz("KALDI", "Uygulama kurulu", "Site “App sales_partner_core is not installed” dedi. Uygulamayı siteye kurun.");
  } else if (y.durum === 404 && y.metin.includes("does not exist")) {
    yaz("KALDI", "Uygulama kurulu", `Bu adreste böyle bir site yok. Yanıt ${y.durum}.`);
  } else {
    yaz("KALDI", "Uygulama kurulu", `Beklenen yanıt 401 \`oturum-yok\` idi. Gelen yanıt ${y.durum}.`);
  }
});

await kuruluysa("Kısa adres (/api/v1)", async () => {
  const y = await iste("/api/v1/oturum");
  if (y.durum === 401 && y.govde?.kod === "oturum-yok") {
    yaz("BİLGİ", "Kısa adres (/api/v1)", "Web sunucusu `/api/v1` adresini yönlendiriciye çeviriyor.");
  } else {
    yaz("BİLGİ", "Kısa adres (/api/v1)", `Web sunucusu \`/api/v1\` adresini çevirmiyor. Yanıt ${y.durum}. Ön yüz uzun adresi kullanmalı: ${YONLENDIRICI}?yol=...`);
  }
});

yaz("ATLANDI", "Sözleşme sürümü", "Sunucuda oturumsuz okunan bir sürüm ucu yok.");

await kuruluysa("Açık teklif bağlantısı", async () => {
  const y = await iste(uc("teklif-baglantisi/yayin-denetimi-olmayan-belirtec"));
  if (y.durum === 404 && y.govde?.kod === "baglanti-gecersiz") {
    yaz("GEÇTİ", "Açık teklif bağlantısı", "Tanınmayan bağlantı 404 `baglanti-gecersiz` yanıtını aldı.");
  } else {
    yaz("KALDI", "Açık teklif bağlantısı", `Beklenen yanıt 404 \`baglanti-gecersiz\` idi. Gelen yanıt ${y.durum}.`);
  }
});

await kuruluysa("Olmayan uç", async () => {
  const y = await iste(uc("yayin-denetimi/olmayan-uc"));
  if (y.durum === 404 && y.govde?.kod === "uc-yok") {
    yaz("GEÇTİ", "Olmayan uç", "Yol tablosunda olmayan adres 404 `uc-yok` yanıtını aldı.");
  } else {
    yaz("KALDI", "Olmayan uç", `Beklenen yanıt 404 \`uc-yok\` idi. Gelen yanıt ${y.durum}.`);
  }
});

await kuruluysa("Oturumsuz CRM ucu", async () => {
  const y = await iste(uc("crm/adaylar"));
  if (y.durum === 401) {
    yaz("GEÇTİ", "Oturumsuz CRM ucu", "Aday listesi oturumsuz isteğe 401 yanıtını verdi.");
  } else {
    yaz("KALDI", "Oturumsuz CRM ucu", `Aday listesi oturumsuz isteğe ${y.durum} yanıtını verdi. Beklenen yanıt 401 idi.`);
  }
});

await dene("Panel adresi (/panel)", async () => {
  const y = await iste("/panel", { headers: { Accept: "text/html" } });
  yaz("BİLGİ", "Panel adresi (/panel)", `Yanıt ${y.durum}.${y.durum >= 300 && y.durum < 400 ? ` Yönlendirme: ${y.basliklar.get("location") ?? "adres yok"}.` : ""}`);
});

if (kok.protocol === "https:") {
  yaz("GEÇTİ", "HTTPS", "Adres https:// ile başlıyor.");
  await dene("HTTP isteği HTTPS'e yönleniyor", async () => {
    const duz = new URL(taban);
    duz.protocol = "http:";
    duz.port = "";
    const y = await fetch(duz, { redirect: "manual", signal: AbortSignal.timeout(SURE_MS) });
    const hedef = y.headers.get("location") ?? "";
    if (y.status >= 300 && y.status < 400 && hedef.startsWith("https://")) {
      yaz("GEÇTİ", "HTTP isteği HTTPS'e yönleniyor", `Yanıt ${y.status}.`);
    } else {
      yaz("KALDI", "HTTP isteği HTTPS'e yönleniyor", `http:// adresi ${y.status} yanıtını verdi. Beklenen yanıt https:// adresine yönlendirmeydi.`);
    }
  });
} else if (yerel) {
  yaz("ATLANDI", "HTTPS", "Adres yerel bir adres. Yerel adreste HTTPS aranmaz.");
} else {
  yaz("KALDI", "HTTPS", "Adres http:// ile başlıyor. Canlı site https:// ile açılmalı.");
}

await dene("Dosya klasörü listelenmiyor (/files)", async () => {
  const sonuclar = [];
  for (const yol of ["/files/", "/files", "/private/files/"]) {
    const y = await iste(yol, { headers: { Accept: "text/html" } });
    const listeleniyor = y.durum === 200 && /Index of|Directory listing/i.test(y.metin);
    sonuclar.push({ yol, durum: y.durum, listeleniyor });
  }
  const acik = sonuclar.filter((s) => s.listeleniyor);
  const ozet = sonuclar.map((s) => `${s.yol} ${s.durum}`).join(", ");
  if (acik.length > 0) {
    yaz("KALDI", "Dosya klasörü listelenmiyor (/files)", `Klasör içeriği listeleniyor: ${acik.map((s) => s.yol).join(", ")}.`);
  } else {
    yaz("GEÇTİ", "Dosya klasörü listelenmiyor (/files)", `Yanıtlar: ${ozet}.`);
  }
});

await dene("Site ayar dosyası dışarı açık değil", async () => {
  const y = await iste("/site_config.json");
  if (y.durum === 200 && /db_password|encryption_key/.test(y.metin)) {
    yaz("KALDI", "Site ayar dosyası dışarı açık değil", "`/site_config.json` adresi ayar dosyasını veriyor.");
  } else {
    yaz("GEÇTİ", "Site ayar dosyası dışarı açık değil", `Yanıt ${y.durum}.`);
  }
});

await dene("Güvenlik başlıkları", async () => {
  const y = await iste("/api/method/ping");
  const beklenen = ["x-content-type-options", "x-frame-options"];
  if (kok.protocol === "https:") beklenen.push("strict-transport-security");
  const eksik = beklenen.filter((ad) => !y.basliklar.get(ad));
  if (eksik.length === 0) {
    yaz("GEÇTİ", "Güvenlik başlıkları", `Yanıtta şu başlıklar var: ${beklenen.join(", ")}.`);
  } else {
    yaz("BİLGİ", "Güvenlik başlıkları", `Yanıtta şu başlıklar yok: ${eksik.join(", ")}. Başlıkları web sunucusu ekler.`);
  }
});

// --- Girişli denetimler --------------------------------------------------------------

if (kullanici && !kurulu) {
  yaz("ATLANDI", "Giriş", "Uygulama kurulu değil. Girişli denetim yapılmadı.");
} else if (kullanici) {
  let parola = "";
  try {
    parola = await parolaSor(`${kullanici} hesabının parolası: `);
  } catch (hata) {
    yaz("KALDI", "Giriş", hata.message);
  }
  if (parola) {
    await dene("Giriş", async () => {
      const y = await iste("/api/method/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usr: kullanici, pwd: parola }),
      });
      parola = "";
      if (y.durum !== 200) {
        yaz("KALDI", "Giriş", `Site girişi kabul etmedi. Yanıt ${y.durum}.`);
        return;
      }
      yaz("GEÇTİ", "Giriş", "Site girişi kabul etti.");
      for (const yol of URUN_UCLARI) {
        await dene(`Ürün ucu ${yol}`, async () => {
          const u = await iste(uc(yol));
          if (yol === "oturum" && typeof u.govde?.csrf_belirteci === "string") csrf = u.govde.csrf_belirteci;
          if (u.durum === 200) {
            const liste = Object.values(u.govde ?? {}).find((deger) => Array.isArray(deger));
            const ek = yol === "oturum" ? ` Rol ${u.govde?.aktif_rol ?? "yok"}, proje ${u.govde?.proje ?? "yok"}.` : liste ? ` ${liste.length} kayıt geldi.` : "";
            yaz("GEÇTİ", `Ürün ucu ${yol}`, `Yanıt 200.${ek}`);
          } else {
            yaz("KALDI", `Ürün ucu ${yol}`, `Yanıt ${u.durum}. ${u.govde?.mesaj ?? ""}`.trim());
          }
        });
      }
      await dene("Çıkış", async () => {
        const c = await iste("/api/method/logout", { method: "POST", headers: { "X-Frappe-CSRF-Token": csrf } });
        yaz(c.durum === 200 ? "GEÇTİ" : "BİLGİ", "Çıkış", c.durum === 200 ? "Oturum kapandı." : `Oturum kapatma isteği ${c.durum} yanıtını aldı. Oturum kendi süresinde kapanır.`);
      });
    });
  }
}

console.log(kalan === 0 ? "\nSonuç: bütün denetimler geçti." : `\nSonuç: ${kalan} denetim kaldı.`);
process.exit(kalan === 0 ? 0 : 1);
