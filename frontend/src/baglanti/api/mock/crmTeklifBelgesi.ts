/**
 * Teklif belgesi. Dikey A4 sayfalardan oluşur ve PDF olarak basılır.
 *
 * Tasarım kuralları:
 * - Her yazı en az 16 pikseldir.
 * - Yerleşim tabloyla ve mutlak konumla kurulur. Sunucunun PDF motoru eskidir: flex ve grid tanımaz.
 * - Renkler ve yazı tipi burada sabittir. PDF motoru CSS değişkeni tanımaz.
 * - Belgenin metinleri `TEKLIF_SABLONU` verisidir. Başka kurulum bu veriyi değiştirir, kodu değiştirmez.
 * - Sayılar kaynağıyla yazılır. Kaynağı olmayan iddia yazılmaz.
 *
 * Saf fonksiyondur: aynı girdi aynı çıktıyı verir. Gerçek sunucuda aynı belgeyi Frappe hazırlar.
 */
import { kacis, selam, type TeklifPaketi } from './crmEpostaSablonu';
import { TEKLIF_LOGO_VERISI, TEKLIF_YAZI_TIPI_CSS } from './crmTeklifVarliklari';

export interface TeklifSablonu {
  /** Kapaktaki başlık satırları. */
  baslik: readonly string[];
  /** Başlığın renkli kutuda yazan son satırı. */
  vurgu: string;
  slogan: string;
  giris: readonly string[];
  istatistikler: readonly { deger: string; aciklama: string }[];
  istatistikKaynagi: string;
  ozellikBasligi: string;
  ozellikler: readonly { baslik: string; metin: string }[];
  adimlar: readonly { baslik: string; metin: string }[];
  kapanis: string;
}

/** Segika için hazır metinler. Kaynak: segika.com ürün sayfaları ve Segika'nın teklif belgesi. */
export const TEKLIF_SABLONU: TeklifSablonu = {
  baslik: ['SGK Teşvik ve', 'Otomasyon Yazılımı'],
  vurgu: 'Fiyat Teklifi',
  slogan: 'Hiçbir çalışanın teşviki kaçmasın.',
  giris: [
    'Segika, insan kaynakları ekibinin SGK işlerini kolaylaştıran bir otomasyon yazılımıdır.',
    'Yazılım SGK teşviklerini hesaplar, sağlık raporlarını onaylar ve kimlik bildirimini gönderir.',
    'Size özel fiyat teklifimizi bu belgede bulacaksınız.',
  ],
  istatistikler: [
    { deger: '650 milyon TL+', aciklama: 'teşviki Segika her ay hesaplar' },
    { deger: '2,4 milyon+', aciklama: 'çalışanın SGK işini Segika her ay yürütür' },
    { deger: '100 bin+', aciklama: 'sicilde Segika her ay çalışır' },
    { deger: '34 bin+', aciklama: 'firma her ay Segika kullanır' },
  ],
  istatistikKaynagi:
    'Segika’nın kendi aylık işlem kayıtları, Aralık 2026. Bu sayılar SGK’nın Türkiye geneli verisi değildir.',
  ozellikBasligi: 'Segika ile neler yaparsınız?',
  ozellikler: [
    {
      baslik: 'SGK teşvik hesaplama',
      metin: 'Segika yürürlükteki teşvikleri çalışan bazında hesaplar. Raporları da hazırlar.',
    },
    {
      baslik: 'SGK araçları ve raporlar',
      metin: 'Borç, emanet, tahakkuk ve hizmet listesi tek yerden alınır.',
    },
    {
      baslik: 'Sağlık raporu otomatik onaylama',
      metin: 'Segika sağlık raporlarını otomatik onaylar. SMS onayı beklemezsiniz.',
    },
    {
      baslik: 'İş kazası takibi',
      metin: 'Segika iş kazası kayıtlarını takip eder ve yetkiliyi uyarır.',
    },
    {
      baslik: 'İŞKUR işgücü çizelgesi',
      metin: 'Segika aylık çizelgeyi SGK verisinden hazırlar. Siz onay verirsiniz.',
    },
    {
      baslik: 'MYK takip ve analizi',
      metin: 'Segika çalışanların MYK belgesini sorgular. Süresi dolan belgeyi önceden görürsünüz.',
    },
    {
      baslik: 'Otomatik kimlik bildirimi',
      metin: 'Segika işe giriş ve çıkışları Emniyete veya Jandarmaya bildirir.',
    },
    {
      baslik: 'İnsan kaynakları araçları',
      metin: 'Segika deneme süresi, tazminat ve maaş hesaplarını hazırlar.',
    },
    {
      baslik: 'Bordro entegrasyonu',
      metin: 'Segika bordro programınızdan veri alır. Veriyi iki kez girmezsiniz.',
    },
    {
      baslik: 'Toplu işlem',
      metin: 'Aynı işi bütün sicilleriniz için tek seferde yaparsınız.',
    },
  ],
  adimlar: [
    { baslik: 'Onay', metin: 'Teklifi onaylarsınız.' },
    { baslik: 'Kurulum', metin: 'Hesabınızı açarız ve sicillerinizi tanımlarız.' },
    { baslik: 'Eğitim', metin: 'Ekibinize çevrim içi eğitim veririz.' },
    { baslik: 'Destek', metin: 'Teknik desteği ücretsiz veririz.' },
  ],
  kapanis: 'Sorularınız için bize her zaman yazabilirsiniz.',
};

export interface BelgeGirdisi {
  kod: string;
  tarih: string;
  alici: { ad: string; firma: string };
  kalemler: readonly {
    ad: string;
    miktar: number;
    birim: string;
    iskonto: string;
    kdv: string;
    toplam: string;
    /** Ürünün özellikleri. Kalemin altında madde olarak yazılır. */
    ozellikler?: readonly string[];
    /** Fiyatın neyi kapsadığı. Ürün adının altına yazılır. */
    kapsam?: string;
  }[];
  /** Seçenekli teklifin paketleri. Doluysa `kalemler` ve `toplamlar` boştur. */
  paketler?: readonly TeklifPaketi[];
  /** Teklife özel giriş paragrafları. Yoksa ortak giriş yazılır. */
  giris?: readonly string[] | null;
  /** Son satır genel toplamdır. */
  toplamlar: readonly [ad: string, deger: string][];
  /**
   * Teklifte iskonto var mı? Sunucu toplam iskonto tutarına bakar.
   * İskonto yoksa belgede iskonto sütunu çizilmez. Çağıran toplamlara da iskonto satırı koymaz.
   */
  iskontoVar?: boolean;
  gecerlilik: string | null;
  /** Teklifin kaç gün geçerli olduğu. Örnek: "20 gün". Sunucu hesaplar. Gün belirtilmediyse `null`. */
  gecerlilikSuresi?: string | null;
  /** Teklifin geçerli olduğu son gün. Örnek: "30 Kasım 2026 Pazartesi günü". */
  gecerlilikGunu?: string | null;
  kosullar: readonly string[];
  gonderen: { ad: string; unvan: string; telefon: string; eposta: string };
  firma: { ad: string; adres: readonly string[]; telefon: string; site: string };
  sablon?: TeklifSablonu;
}

const R = {
  gece: '#10272a',
  gece2: '#183538',
  murekkep: '#0f2326',
  soluk: '#4a5a5c',
  geceYazi: '#e9f4f0',
  geceSoluk: '#a9c2bd',
  yesil: '#126a36',
  canli: '#2cbc63',
  nane: '#d7f2e1',
  zemin: '#f5f7f5',
  yuzey: '#ffffff',
  cizgi: '#d9e2df',
};

const INCE = 'font-family:"RobotoA","RobotoB","DejaVu Sans",Arial,sans-serif;font-weight:400';
const KALIN = 'font-family:"RobotoA","RobotoB","DejaVu Sans",Arial,sans-serif;font-weight:700';

/** Belgenin stilleri. Sınıf adları kısadır, çünkü belge her önizlemede sunucudan gelir. */
const STIL = `${TEKLIF_YAZI_TIPI_CSS}
html,body{margin:0;padding:0}
html{background:${R.zemin}}
body{${INCE};font-size:16px;line-height:26px;color:${R.murekkep};background:${R.zemin}}
.s{position:relative;width:210mm;height:297mm;overflow:hidden;page-break-after:always;background:${R.zemin}}
.a{position:relative;width:210mm;min-height:296mm;background:${R.zemin};page-break-after:always}
.son{page-break-after:auto}
.ic{padding:18mm 18mm 0 18mm}
.k{${KALIN}}
h1,h2,h3,p,ul,ol{margin:0;padding:0}
.logo{display:inline-block;background:${R.yuzey};padding:5mm 7mm;border-radius:3mm}
.logo img{display:block;width:42mm;height:auto;border:0}
.v{display:inline-block;background:${R.canli};color:${R.gece};padding:1mm 4mm 2mm 4mm;border-radius:2mm}
.d1{position:absolute;right:-38mm;top:-38mm;width:130mm;height:130mm;border-radius:65mm;background:${R.nane}}
.d2{position:absolute;right:24mm;top:74mm;width:22mm;height:22mm;border-radius:14mm;border:2.5mm solid ${R.canli}}
.d3{position:absolute;right:-22mm;bottom:-22mm;width:90mm;height:90mm;border-radius:45mm;background:${R.gece2}}
.bant{position:absolute;left:0;right:0;bottom:0;height:92mm;background:${R.gece};color:${R.geceYazi};overflow:hidden}
.yan{position:absolute;left:0;top:0;bottom:0;width:74mm;background:${R.gece};color:${R.geceYazi};overflow:hidden}
.sag{margin-left:74mm;padding:18mm 14mm 0 10mm}
.bar{background:${R.gece};color:${R.canli};padding:4mm 6mm;${KALIN};font-size:30px;line-height:38px}
table{border-collapse:collapse;border-spacing:0}
.bilgi{width:100%;margin-top:6mm}
.bilgi td{padding:0 0 2mm 0;vertical-align:middle;font-size:16px;line-height:24px}
.bilgi .e{width:39mm;color:${R.soluk}}
.bilgi .d{background:${R.yuzey};padding:2.2mm 4mm;${KALIN};font-size:16px}
.kart{background:${R.yuzey};border-radius:3mm;padding:5mm 6mm}
.koyu{background:${R.gece};color:${R.geceYazi}}
.ist{width:100%;margin-top:3mm}
.ist td{width:50%;vertical-align:top;padding:0 0 4mm 0}
.sayi{${KALIN};font-size:27px;line-height:34px;color:${R.yesil}}
.ist .kart{min-height:27mm;padding:4mm 6mm}
.oz{width:100%;margin-top:6mm}
.oz td{width:50%;vertical-align:top;padding:0 0 4mm 0}
.oz .kart{min-height:28mm;padding:4mm 6mm}
.no{${KALIN};font-size:26px;line-height:32px;color:${R.canli}}
.kalem{width:100%;margin-top:5mm;background:${R.yuzey}}
.kalem th,.kalem td{padding:3mm 2.5mm;white-space:nowrap;font-size:16px;line-height:24px;text-align:right;vertical-align:top;border-bottom:0.3mm solid ${R.cizgi}}
.kalem th{${KALIN};background:${R.gece};color:${R.geceYazi};border-bottom:0}
.kalem .u{text-align:left;white-space:normal}
.kalem tr.c td{background:${R.zemin}}
.top{width:100%;margin-top:5mm;page-break-inside:avoid}
.top td{vertical-align:top}
.tut td{padding:1.5mm 0;font-size:16px;line-height:24px}
.gt{background:${R.gece};color:${R.geceYazi};border-radius:3mm;padding:5mm 6mm;margin-top:3mm}
.gt .t{${KALIN};font-size:36px;line-height:44px;color:${R.canli}}
.m li{margin:0 0 2mm 6mm;font-size:16px;line-height:25px}
.ad{width:100%;margin-top:3mm;page-break-inside:avoid}
.ad td{width:25%;vertical-align:top;padding-right:4mm}
.alt{margin-top:8mm;padding-top:5mm;border-top:0.3mm solid ${R.cizgi};font-size:16px;line-height:24px;color:${R.soluk}}
.b2{${KALIN};font-size:30px;line-height:38px;color:${R.murekkep}}
.b3{${KALIN};font-size:19px;line-height:26px}
.kucuk{font-size:16px;line-height:24px;color:${R.soluk}}
.kaynak{font-size:16px;line-height:22px;color:${R.soluk};margin-top:2mm}
`;

const t = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const iki = (n: number) => String(n).padStart(2, '0');

/** İki sütunlu tablo satırları kurar. Tek kalan hücrenin yanı boş kalır. */
function ikili(hucreler: readonly string[]): string {
  const satirlar: string[] = [];
  for (let i = 0; i < hucreler.length; i += 2) {
    const sol = hucreler[i] ?? '';
    const sag = hucreler[i + 1] ?? '';
    satirlar.push(
      `<tr><td style="padding-right:3mm">${sol}</td><td style="padding-left:3mm">${sag}</td></tr>`,
    );
  }
  return satirlar.join('');
}

function kapak(b: BelgeGirdisi, s: TeklifSablonu): string {
  const firma = t(b.alici.firma);
  return `<div class="s" data-sayfa="kapak">
<div class="d1"></div><div class="d2"></div>
<div class="ic">
<div class="logo"><img src="${TEKLIF_LOGO_VERISI}" alt="Segika"></div>
<p class="kucuk" style="margin-top:8mm">Teklif numarası: ${kacis(b.kod)}</p>
<h1 class="k" style="margin-top:34mm;font-size:58px;line-height:70px;color:${R.murekkep}">${s.baslik.map(kacis).join('<br>')}<br><span class="v">${kacis(s.vurgu)}</span></h1>
<p style="margin-top:12mm;font-size:24px;line-height:34px">${kacis(firma ? `${firma} için hazırlandı.` : 'Sizin için hazırlandı.')}</p>
</div>
<div class="bant"><div class="d3"></div>
<div style="position:relative;padding:14mm 18mm 0 18mm">
<p class="k" style="font-size:30px;line-height:40px;color:${R.geceYazi}">“${kacis(s.slogan)}”</p>
<p style="margin-top:10mm;font-size:18px;line-height:28px;color:${R.geceSoluk}">${kacis(b.tarih)}<br>${kacis(b.gecerlilik ?? 'Geçerlilik günü belirtilmedi.')}<br>Hazırlayan: ${kacis(b.gonderen.ad)}</p>
</div></div>
</div>`;
}

const HITAP = '(?:[Ss]ay[ıi]n|SAYIN)[ ]+';
/** "Sayın Yetkili" ve benzeri genel hitap. Aynı paragrafta yazı sürebilir. */
const GENEL_HITAP = new RegExp(
  `^${HITAP}(?:(?:[Yy]etkili|[İi]lgili)(?:ler)?|YETKİLİ(?:LER)?|İLGİLİ(?:LER)?)(?:[ ]*[,:.!][ ]*|$)`,
);
/** Tek başına duran hitap satırı: "Sayın Ayşe Korkmaz,". */
const OZEL_HITAP = new RegExp(`^${HITAP}[^,.:!?]{1,80},$`);

/**
 * Kapak yazısını ve sayfanın tek hitabını döner. Kişi biliniyorsa hitap onun adıdır.
 * Kişi bilinmiyorsa satışçının yazdığı özel hitap kalır. O da yoksa "Sayın Yetkili," yazılır.
 */
export function tekHitap(
  giris: readonly string[] | null | undefined,
  ad: string,
): { giris: readonly string[]; hitap: string } {
  if (!giris?.length) return { giris: [], hitap: selam(ad) };
  const [bas = '', ...kalan] = giris;
  const ilk = bas.trim();
  const genel = GENEL_HITAP.exec(ilk)?.[0];
  if (genel === undefined && OZEL_HITAP.test(ilk)) {
    return t(ad) ? { giris: kalan, hitap: selam(ad) } : { giris, hitap: '' };
  }
  if (genel === undefined) return { giris, hitap: selam(ad) };
  const yazi = ilk.slice(genel.length);
  const yeni = yazi.charAt(0).toLocaleUpperCase('tr') + yazi.slice(1);
  return { giris: [yeni, ...kalan].filter(Boolean), hitap: selam(ad) };
}

function ozet(b: BelgeGirdisi, s: TeklifSablonu): string {
  const { giris, hitap } = tekHitap(b.giris, b.alici.ad);
  const firma = t(b.alici.firma);
  const satirlar: [string, string][] = [
    ['Firma', firma || 'Belirtilmedi'],
    ['Yetkili', t(b.alici.ad) || (hitap ? 'Sayın Yetkili' : 'Belirtilmedi')],
    ['Teklif günü', b.tarih],
    ['Geçerlilik süresi', b.gecerlilikSuresi ?? 'Belirtilmedi'],
    ['Son geçerlilik günü', b.gecerlilikGunu ?? 'Belirtilmedi'],
    ['Teklif numarası', b.kod],
    b.paketler?.length
      ? ['Paket seçeneği', `${b.paketler.length} paket`]
      : ['Genel toplam', b.toplamlar.at(-1)?.[1] ?? ''],
    ['Hazırlayan', b.gonderen.ad],
  ];
  // Teklife özel kapak yazısı ortak yazıdan uzun olabilir. En uzun yazı da yan panele sığar.
  const girisBicimi = giris.length
    ? 'margin-top:3mm;font-size:16px;line-height:21px'
    : 'margin-top:14mm;font-size:17px;line-height:27px';
  return `<div class="s" data-sayfa="ozet">
<div class="yan"><div class="d3"></div>
<div style="position:relative;padding:18mm 9mm 0 12mm">
<div class="logo" style="padding:4mm 5mm"><img src="${TEKLIF_LOGO_VERISI}" alt="Segika" style="width:34mm"></div>
<p class="k" style="margin-top:22mm;font-size:24px;line-height:32px;color:${R.canli}">FİYAT TEKLİFİ</p>
<p class="k" style="margin-top:4mm;font-size:20px;line-height:28px">${kacis(firma || 'Size özel')}</p>
<p style="${girisBicimi};color:${R.geceYazi}">${(giris.length ? giris : s.giris).map(kacis).join('<br><br>')}</p>
</div></div>
<div class="sag">
<p class="b2">Size özel</p>
<div class="bar" style="margin-top:2mm">Fiyat teklifimiz</div>
${hitap ? `<p class="k" style="margin-top:8mm;font-size:19px;line-height:28px">${kacis(hitap)}</p>\n` : ''}<table class="bilgi" style="margin-top:4mm">${satirlar.map(([e, d]) => `<tr><td class="e">${kacis(e)}</td><td><div class="d">${kacis(d)}</div></td></tr>`).join('')}</table>
<p class="b3" style="margin-top:5mm">Neden Segika?</p>
<table class="ist">${ikili(s.istatistikler.map((i) => `<div class="kart"><p class="sayi">${kacis(i.deger)}</p><p style="font-size:16px;line-height:24px">${kacis(i.aciklama)}</p></div>`))}</table>
<p class="kaynak">${kacis(s.istatistikKaynagi)}</p>
</div>
</div>`;
}

function ozellikler(s: TeklifSablonu): string {
  const kartlar = s.ozellikler.map(
    (o, i) =>
      `<div class="kart${i === 0 ? ' koyu' : ''}"><p class="no">${iki(i + 1)}</p><p class="b3"${i === 0 ? ` style="color:${R.canli}"` : ''}>${kacis(o.baslik)}</p><p style="font-size:16px;line-height:24px${i === 0 ? `;color:${R.geceYazi}` : ''}">${kacis(o.metin)}</p></div>`,
  );
  const [ilk, ...kalan] = s.ozellikBasligi.split(' ');
  return `<div class="s" data-sayfa="ozellikler">
<div class="ic" style="padding-top:14mm">
<div class="logo" style="padding:4mm 5mm"><img src="${TEKLIF_LOGO_VERISI}" alt="Segika" style="width:34mm"></div>
<h2 class="k" style="margin-top:7mm;font-size:36px;line-height:46px"><span class="v">${kacis(ilk ?? '')}</span> ${kacis(kalan.join(' '))}</h2>
<table class="oz">${ikili(kartlar)}</table>
</div>
</div>`;
}

/** Bir paket: adı, kapsamı, KDV hariç fiyatı ve iki sütunda özellikleri. Kart iki sayfaya bölünmez. */
// Paketli teklifin sayfaları. PDF motoru taşan sayfaya logo ve zemin koymaz, bu yüzden belgeyi biz böleriz.
// Hesap `teklif_belgesi.py` içindeki hesapla aynıdır.
const SAYFA_PAYI = 960;
const PAKET_BASLIGI_BOYU = 120;
/** Zemin kâğıdın alt kenarına kadar iner. */
const TAM_BOY = ' style="min-height:297mm"';

const topla = (sayilar: readonly number[]): number => sayilar.reduce((a, b) => a + b, 0);

/** Metnin kaç satır tutacağı. Satır yalnız kelime arasından bölünür. */
function satirSayisi(metin: string, enCokHarf: number): number {
  let satir = 1;
  let dolu = 0;
  for (const kelime of metin.split(' ')) {
    const boy = [...kelime].length;
    if (dolu && dolu + 1 + boy > enCokHarf) {
      satir += 1;
      dolu = boy;
    } else dolu += boy + (dolu ? 1 : 0);
  }
  return satir;
}

function paketBasligiBoyu(p: TeklifPaketi): number {
  const notlar = topla(p.notlar.map((n) => 24 * satirSayisi(n, 34)));
  return 61 + Math.max(30, 26 * satirSayisi(p.ad, 26) + notlar);
}

function ozellikSatirlari(p: TeklifPaketi): string[][] {
  const satirlar: string[][] = [];
  for (let i = 0; i < p.ozellikler.length; i += 2) satirlar.push(p.ozellikler.slice(i, i + 2));
  return satirlar;
}

const ozellikBoyu = (satir: readonly string[]): number =>
  24 * Math.max(...satir.map((o) => satirSayisi(`✓ ${o}`, 30)));

function paketKarti(p: TeklifPaketi, ozellikler: readonly string[][], devam = false): string {
  const satirlar = ozellikler
    .map((satir) => {
      const [sol = '', sag = ''] = satir.map(
        (o) => `<p style="font-size:16px;line-height:24px">✓ ${kacis(o)}</p>`,
      );
      return `<tr><td style="width:50%;vertical-align:top;padding-right:4mm">${sol}</td><td style="width:50%;vertical-align:top">${sag}</td></tr>`;
    })
    .join('');
  const notlar = p.notlar.map((n) => `<p class="kucuk">${kacis(n)}</p>`).join('');
  return `<div class="kart" style="margin-top:4mm;page-break-inside:avoid"${devam ? '' : ' data-paket=""'}><table style="width:100%"><tr><td style="vertical-align:top;padding-right:6mm"><p class="b3">${kacis(p.ad)}${devam ? ' (devamı)' : ''}</p>${notlar}</td><td style="vertical-align:top;text-align:right;white-space:nowrap"><p class="k" style="font-size:24px;line-height:30px;color:${R.yesil}">${kacis(p.fiyat)}</p></td></tr></table>${satirlar ? `<table style="width:100%;margin-top:2mm">${satirlar}</table>` : ''}</div>`;
}

const kosulListesi = (maddeler: readonly string[], ilk: boolean): string => `
<div style="margin-top:5mm;page-break-inside:avoid">${ilk ? '<p class="b3">Koşullar</p>\n' : ''}<ul class="m" style="margin-top:2mm">${maddeler.join('')}</ul></div>
`;

/** Paketleri, koşulları ve belgenin son bölümünü sayfalara böler. Her öğe bir sayfanın içidir. */
function paketSayfalari(
  paketler: readonly TeklifPaketi[],
  maddeler: readonly string[],
  bitis: string,
  bitisBoyu: number,
): string[] {
  const bitenler: string[] = [];
  let sayfa = `<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Paket <span class="v">seçenekleri</span></h2>
<p style="margin-top:2mm">Paketler birbirinin seçeneğidir. Birini seçersiniz.</p>
`;
  let dolu = PAKET_BASLIGI_BOYU;
  const yeniSayfa = () => {
    bitenler.push(sayfa);
    sayfa = '';
    dolu = 0;
  };
  for (const p of paketler) {
    const satirlar = ozellikSatirlari(p);
    const baslik = paketBasligiBoyu(p);
    const boy = baslik + topla(satirlar.map(ozellikBoyu));
    if (dolu + boy > SAYFA_PAYI && boy <= SAYFA_PAYI && dolu > PAKET_BASLIGI_BOYU) yeniSayfa();
    if (dolu + boy <= SAYFA_PAYI) {
      sayfa += paketKarti(p, satirlar);
      dolu += boy;
      continue;
    }
    // Kart bir sayfaya sığmıyor. Özellikler sığdığı yerden bölünür.
    let sira = 0;
    let devam = false;
    const siradaki = () => {
      const satir = satirlar[sira];
      return satir ? ozellikBoyu(satir) : 0;
    };
    while (sira < satirlar.length || !devam) {
      if (dolu + baslik + siradaki() > SAYFA_PAYI && dolu) yeniSayfa();
      const ilk = sira;
      dolu += baslik;
      while (sira < satirlar.length && (sira === ilk || dolu + siradaki() <= SAYFA_PAYI)) {
        dolu += siradaki();
        sira += 1;
      }
      sayfa += paketKarti(p, satirlar.slice(ilk, sira), devam);
      devam = true;
    }
  }
  const maddeBoyu = (m: string) => 8 + 25 * satirSayisi(m, 68);
  if (dolu + 53 + topla(maddeler.map(maddeBoyu)) + bitisBoyu > SAYFA_PAYI) yeniSayfa();
  let parca: string[] = [];
  let ilk = true;
  for (const m of maddeler) {
    // Uzun koşul listesi de sığdığı yerden bölünür.
    if (parca.length > 0 && dolu + 53 + maddeBoyu(m) > SAYFA_PAYI) {
      sayfa += kosulListesi(parca, ilk);
      yeniSayfa();
      parca = [];
      ilk = false;
    }
    parca.push(`<li>${kacis(m)}</li>`);
    dolu += maddeBoyu(m);
  }
  sayfa += kosulListesi(parca, ilk);
  if (dolu + 53 + bitisBoyu > SAYFA_PAYI) yeniSayfa();
  return [...bitenler, sayfa + bitis];
}

/** Logosu, üst boşluğu ve zemini olan bir sayfa. */
const hesapSayfasi = (icerik: string, ad: string, son: boolean, ek = ''): string =>
  `<div class="a${son ? ' son' : ''}" data-sayfa="${ad}"${ek}>
<div class="ic" style="padding-top:11mm;padding-bottom:4mm">
<div class="logo" style="padding:4mm 5mm"><img src="${TEKLIF_LOGO_VERISI}" alt="Segika" style="width:34mm"></div>
${icerik}
</div>
</div>`;

function hesap(b: BelgeGirdisi, s: TeklifSablonu): string {
  const iskontoVar = b.iskontoVar !== false;
  const basliklar = [
    'Ürün',
    'Miktar',
    'Birim fiyat',
    ...(iskontoVar ? ['İskonto'] : []),
    'KDV',
    'Toplam',
  ];
  const araSatirlar = b.toplamlar.slice(0, -1);
  const genel = b.toplamlar.at(-1);
  const maddeler = [...(b.gecerlilik ? [b.gecerlilik] : []), ...b.kosullar];
  const maddeSatirlari = maddeler.map((m) => `<li>${kacis(m)}</li>`).join('');
  const imza = [b.gonderen.unvan, b.gonderen.eposta, b.gonderen.telefon].filter(Boolean);
  const firma = [...b.firma.adres, b.firma.telefon, b.firma.site].filter(Boolean);
  const bitis = `<p class="b3" style="margin-top:5mm">Nasıl başlarız?</p>
<table class="ad"><tr>${s.adimlar.map((a, i) => `<td><p class="no">${iki(i + 1)}</p><p class="b3">${kacis(a.baslik)}</p><p style="font-size:16px;line-height:24px">${kacis(a.metin)}</p></td>`).join('')}</tr></table>
<table class="top" style="margin-top:4mm"><tr>
<td style="width:52%;padding-right:8mm">
<p style="font-size:16px;line-height:25px">${kacis(s.kapanis)}</p>
<p style="margin-top:3mm;font-size:16px;line-height:25px">Saygılarımızla</p>
<p class="b3" style="margin-top:1mm">${kacis(b.gonderen.ad)}</p>
<p style="font-size:16px;line-height:25px">${imza.map(kacis).join('<br>')}</p>
</td>
<td style="width:48%"><div class="kart"><p class="b3">${kacis(b.firma.ad)}</p><p style="font-size:16px;line-height:25px">${firma.map(kacis).join('<br>')}</p></div></td>
</tr></table>`;
  if (b.paketler?.length) {
    const bitisBoyu =
      71 +
      Math.max(
        ...s.adimlar.map(
          (x) => 32 + 26 * satirSayisi(x.baslik, 14) + 24 * satirSayisi(x.metin, 17),
        ),
      ) +
      Math.max(
        66 + 25 * satirSayisi(s.kapanis, 34) + 25 * Math.max(1, imza.length),
        64 + 25 * Math.max(1, firma.length),
      );
    return paketSayfalari(b.paketler, maddeler, bitis, bitisBoyu)
      .map((icerik, i, hepsi) =>
        hesapSayfasi(icerik, i === 0 ? 'hesap' : 'hesap-devam', i === hepsi.length - 1, TAM_BOY),
      )
      .join('');
  }
  const tablo = `<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Teklifin <span class="v">hesabı</span></h2>
<table class="kalem">
<thead><tr>${basliklar.map((ad, i) => `<th scope="col"${i === 0 ? ' class="u"' : ''}>${ad}</th>`).join('')}</tr></thead>
<tbody>${b.kalemler
    .map(
      (k, i) =>
        `<tr${i % 2 === 1 ? ' class="c"' : ''}><td class="u"><span class="k">${kacis(k.ad)}</span>${k.kapsam ? `<br>${kacis(k.kapsam)}` : ''}${(k.ozellikler ?? []).map((o) => `<br>✓ ${kacis(o)}`).join('')}</td><td>${k.miktar}</td><td>${kacis(k.birim)}</td>${iskontoVar ? `<td>${kacis(k.iskonto)}</td>` : ''}<td>${kacis(k.kdv)}</td><td class="k">${kacis(k.toplam)}</td></tr>`,
    )
    .join('')}</tbody>
</table>
<table class="top"><tr>
<td style="width:52%;padding-right:8mm">
<p class="b3">Koşullar</p>
<ul class="m" style="margin-top:2mm">${maddeSatirlari}</ul>
</td>
<td style="width:48%">
<table class="tut" style="width:100%">${araSatirlar.map(([ad, deger]) => `<tr><td>${kacis(ad)}</td><td style="text-align:right">${kacis(deger)}</td></tr>`).join('')}</table>
<div class="gt"><p style="font-size:17px;line-height:26px">${kacis(genel?.[0] ?? 'Genel toplam')}</p><p class="t">${kacis(genel?.[1] ?? '')}</p></div>
</td>
</tr></table>`;
  return hesapSayfasi(`${tablo}\n${bitis}`, 'hesap', true);
}

/** Kabul edilen teklifin iki cümlesi: onayın günü ve seçilen paket. */
export interface OnayBilgisi {
  cumle: string;
  paket: string | null;
}

/** Kabul edilen teklifin çıktısı: saklanan belge ve sonuna eklenen onay sayfası. Saklanan belge değişmez. */
export function onayEkli(belgeHtml: string, onay: OnayBilgisi | null): string {
  if (!onay) return belgeHtml;
  const satirlar = [onay.paket, onay.cumle]
    .filter((c): c is string => Boolean(c))
    .map((c) => `<p class="b3" style="margin-top:3mm">${kacis(c)}</p>`)
    .join('');
  const icerik = `<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Onay <span class="v">bilgisi</span></h2>
<div class="kart" style="margin-top:6mm;padding-top:2mm">${satirlar}</div>
<p style="margin-top:4mm">Bu sayfa teklif kabul edildikten sonra eklendi. Önceki sayfalar kabul edilen belgedir.</p>`;
  const sayfa = hesapSayfasi(
    icerik,
    'onay',
    true,
    ' style="min-height:297mm;page-break-before:always"',
  );
  const yer = belgeHtml.lastIndexOf('</body>');
  return yer < 0 ? belgeHtml + sayfa : belgeHtml.slice(0, yer) + sayfa + belgeHtml.slice(yer);
}

/**
 * Teklif belgesinin tam HTML'i: kapak, özet, özellikler ve hesap sayfaları.
 * Tek toplamlı uzun teklifte hesap kendiliğinden ikinci sayfaya taşar. Paketli belgeyi `paketSayfalari` böler.
 */
export function teklifBelgesi(b: BelgeGirdisi): string {
  const s = b.sablon ?? TEKLIF_SABLONU;
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${kacis(b.kod)}</title><style>${STIL}</style></head>
<body>${kapak(b, s)}${ozet(b, s)}${ozellikler(s)}${hesap(b, s)}</body></html>`;
}
