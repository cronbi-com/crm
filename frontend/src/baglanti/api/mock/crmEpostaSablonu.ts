/**
 * E-posta şablonu. Teklif belgesi `crmTeklifBelgesi.ts` dosyasındadır. Saf fonksiyonlar: aynı girdi aynı çıktıyı verir.
 *
 * E-posta gövdesi `cronbi-com/segika-web` deposundaki `src/lib/eposta-sablonu.ts` dosyasından uyarlandı
 * (MIT lisansı). Kurallar aynıdır: tek tablo, satır içi stil, en az 16 piksel yazı. `<style>`, `<script>`
 * ve `class` yoktur. Gerçek sunucuda aynı gövdeyi Frappe hazırlar.
 */
import {
  EN_COK_KART,
  ILETISIM,
  KARTLAR,
  KAYIT_ADRESI,
  LOGO,
  OLCEK_KAYNAGI,
  SITE_ADRESI,
  SOSYAL,
  TALEP_TESEKKURU,
  URUN_TANITIMLARI,
} from './crmEpostaVeri';

/** Seçenekli teklifin bir paketi. Metinleri sunucu yazar. */
export interface TeklifPaketi {
  ad: string;
  fiyat: string;
  notlar: readonly string[];
  ozellikler: readonly string[];
}

export interface EpostaGirdisi {
  alici: { ad: string; unvan: string; firma: string };
  konu: string;
  /** Alıcı kitlesinin kodu. Teklif e-postasında yoktur. */
  kitle?: string;
  /** Doğruysa e-posta şablonsuzdur: kullanıcının metni, imza ve abonelik satırı. */
  kisa?: boolean;
  talep: boolean;
  giris: string;
  kapanis: string;
  kartlar: readonly string[];
  urunler: readonly string[];
  /** Fiyatlı teklifin özeti. Tanıtım e-postasında yoktur. */
  teklif?: {
    satirlar: readonly string[];
    /** Seçenekli teklifin paketleri. Doluysa `toplam` boştur. */
    paketler?: readonly TeklifPaketi[];
    toplam: string;
    gecerlilik: string | null;
    /** Teklifin web bağlantısı. Bağlantı yoksa satır yazılmaz. */
    baglanti?: string | null;
    /** Önizlemede doğrudur: bağlantı e-posta giderken oluşur. Yalnız yazısı çizilir. */
    baglanti_olusacak?: boolean;
    /** Bağlantının yazısı. Paketli teklifte müşteriye yapacağı işi söyler. */
    baglanti_yazisi?: string | null;
  };
  /** Müşterinin saat seçtiği sayfanın adresi. Boşsa satır yazılmaz. */
  randevu_secimi?: string | null;
  gonderen: { ad: string; unvan: string; telefon: string; eposta?: string };
  /** Kullanıcının şablonun üstünde değiştirdiği metinler. Anahtar metnin yerini söyler. */
  metinler?: Readonly<Record<string, string>>;
  /** Doğruysa imzanın boş satırları da çizilir. Böylece kullanıcı eksik bilgiyi yazabilir. */
  duzenleme?: boolean;
}

const RENK = {
  zemin: '#f5f7f5',
  yuzey: '#ffffff',
  kart: '#eef3f1',
  nane: '#d7f2e1',
  murekkep: '#0f2326',
  soluk: '#4a5a5c',
  yesil: '#126a36',
  bag: '#0b6f6c',
  cizgi: '#d9e2df',
};
const YAZI = 'font-family:Roboto,Arial,Helvetica,sans-serif';
export const ANA_DUGME = 'Ücretsiz deneyin';
const URUN_BASLIGI = 'Segika ile yapabilecekleriniz';
/** İmzanın boş satırında düzenleme sırasında görünen ipucu. */
const IMZA_IPUCLARI = {
  ad: 'Adınızı yazın',
  unvan: 'Unvanınızı yazın',
  telefon: 'Telefonunuzu yazın',
  eposta: 'E-posta adresinizi yazın',
};
const METIN_SINIRLARI: Readonly<Record<string, number>> = {
  konu: 120,
  giris: 1200,
  kapanis: 1200,
  govde: 4000,
};
const PARAGRAFLI_METINLER = ['giris', 'kapanis'];

const t = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const paragraflar = (s: string) => s.split(/\n+/).map(t).filter(Boolean);

/** Kısa e-postanın metni. Kullanıcının satırları korunur. Art arda gelen boş satırlar teke iner. */
const satirli = (s: string | undefined) =>
  (s ?? '')
    .split(/\r\n|\r|\n/)
    .map(t)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');

export const kacis = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const selam = (ad: string) => (t(ad) ? `Sayın ${t(ad)},` : 'Sayın Yetkili,');

const aliciSatirlari = (a: EpostaGirdisi['alici']) => {
  const ek = [t(a.unvan), t(a.firma)].filter(Boolean).join(', ');
  return ek ? [t(a.ad), ek].filter(Boolean) : [];
};
const firmaCumlesi = (firma: string) =>
  t(firma) ? `Bu notu ${t(firma)} için hazırladık.` : 'Bu notu sizin için hazırladık.';
const secilenKartlar = (g: EpostaGirdisi) =>
  g.kartlar.flatMap((kod) => KARTLAR.filter((k) => k.kod === kod)).slice(0, EN_COK_KART);
const secilenUrunler = (g: EpostaGirdisi) =>
  g.urunler.flatMap((kod) => URUN_TANITIMLARI.filter((u) => u.kod === kod));
const adres = ILETISIM.adres.join(', ');
const siteYazi = SITE_ADRESI.replace('https://', '');

const metinAdi = (anahtar: string) => anahtar.slice(anahtar.lastIndexOf(':') + 1);
export const metinSiniri = (anahtar: string) => METIN_SINIRLARI[metinAdi(anahtar)] ?? 400;

/** Bu e-postada değiştirilebilen metinlerin hazır hâli. */
export function hazirMetinler(g: EpostaGirdisi): Record<string, string> {
  if (g.kisa) return { 'kisa:konu': '', 'kisa:govde': '' };
  const onEk = g.teklif ? 'teklif:' : g.kitle ? `kitle:${g.kitle}:` : '';
  const urunler = secilenUrunler(g);
  return {
    [`${onEk}konu`]: g.konu,
    selam: selam(g.alici.ad),
    ...(g.talep ? { 'talep-tesekkuru': TALEP_TESEKKURU } : {}),
    [`${onEk}giris`]: paragraflar(g.giris).join('\n'),
    ...(g.teklif ? {} : { 'firma-cumlesi': firmaCumlesi(g.alici.firma) }),
    ...Object.fromEntries(
      secilenKartlar(g).flatMap((k) => [
        [`kart:${k.kod}:baslik`, k.baslik],
        [`kart:${k.kod}:metin`, k.metin],
        ...(k.sayiCumlesi ? [[`kart:${k.kod}:sayi`, k.sayiCumlesi]] : []),
      ]),
    ),
    ...(urunler.length ? { 'urun-basligi': URUN_BASLIGI } : {}),
    ...Object.fromEntries(
      urunler.flatMap((u) => [
        [`urun:${u.kod}:ad`, u.ad],
        [`urun:${u.kod}:ozet`, u.ozet],
      ]),
    ),
    ...(g.teklif ? {} : { [`${onEk}dugme`]: ANA_DUGME }),
    [`${onEk}kapanis`]: paragraflar(g.kapanis).join('\n'),
  };
}

/** E-postaya yazılan metinler. Kullanıcının boş bıraktığı metnin yerine hazır metin yazılır. */
function yazilar(g: EpostaGirdisi) {
  const metinler = Object.fromEntries(
    Object.entries(hazirMetinler(g)).map(([anahtar, hazir]) => {
      const degisen = g.metinler && Object.hasOwn(g.metinler, anahtar) ? g.metinler[anahtar] : '';
      if (metinAdi(anahtar) === 'govde') return [anahtar, satirli(degisen) || hazir];
      const sade = PARAGRAFLI_METINLER.includes(metinAdi(anahtar))
        ? paragraflar(degisen ?? '').join('\n')
        : t(degisen);
      return [anahtar, sade || hazir];
    }),
  );
  const oku = (anahtar: string) => metinler[anahtar] ?? '';
  /** Kitleye ya da teklife ait metnin tam anahtarı. */
  const bul = (ad: string) => Object.keys(metinler).find((a) => metinAdi(a) === ad) ?? ad;
  return { var: (anahtar: string) => Object.hasOwn(metinler, anahtar), oku, bul };
}
type Yazilar = ReturnType<typeof yazilar>;

export const epostaKonusu = (g: EpostaGirdisi) => {
  const y = yazilar(g);
  const anahtar = y.bul('konu');
  return { anahtar, yazi: t(y.oku(anahtar)) };
};

/** Metnin yerini gösteren öznitelik. Düzenleme ekranı metni bununla bulur. */
const isaret = (anahtar: string) => ` data-metin="${kacis(anahtar)}"`;

const satir = (ic: string, stil: string, ek = '') =>
  `<tr><td${ek} style="${YAZI};word-break:break-word;${stil}">${ic}</td></tr>`;
const govde = `font-size:16px;line-height:26px;color:${RENK.murekkep}`;
const bag = (href: string, yazi: string) =>
  `<a href="${kacis(href)}" style="color:${RENK.bag};text-decoration:underline">${yazi}</a>`;
/** Yan yana duran bağlantı. Dokunma alanı 44 pikseldir. Satır kırılınca alanlar üst üste binmez. */
const dokunmaBagi = (href: string, yazi: string) =>
  `<a href="${kacis(href)}" style="display:inline-block;margin-right:16px;line-height:44px;color:${RENK.bag};text-decoration:underline">${yazi}</a>`;
const yanBosluk = `border-left:24px solid ${RENK.yuzey};border-right:24px solid ${RENK.yuzey}`;
type Satir = [ic: string, stil: string, anahtar?: string];
/** Renkli kutu: art arda gelen satırlar. Son satır alttaki beyaz boşluğu taşır. */
const kutu = (satirlar: Satir[], renk: string, bolum: string, alt: number) =>
  satirlar
    .map(([ic, stil, anahtar], i) =>
      satir(
        ic,
        `${stil};background-color:${renk};${yanBosluk}${i === satirlar.length - 1 ? `;border-bottom:${alt}px solid ${RENK.yuzey}` : ''}`,
        ` bgcolor="${renk}"${i === 0 ? ` data-bolum="${bolum}"` : ''}${anahtar ? isaret(anahtar) : ''}`,
      ),
    )
    .join('');

const teklifBasligi = (teklif: NonNullable<EpostaGirdisi['teklif']>) =>
  teklif.paketler?.length ? 'Paket seçenekleri' : 'Teklifin özeti';

/** Bağlantı müşteriye yapacağı işi söyler. Paketli teklifte iş paket seçmektir. */
const teklifBaglantiYazisi = (teklif: NonNullable<EpostaGirdisi['teklif']>) =>
  teklif.baglanti_yazisi ?? 'Teklifi tarayıcınızda açın';

/** Düz metindeki bağlantı satırı. Bağlantı yoksa boştur. */
const baglantiSatiri = (teklif: NonNullable<EpostaGirdisi['teklif']>) =>
  teklif.baglanti ? `${teklifBaglantiYazisi(teklif)}: ${teklif.baglanti}` : '';

/** Paketin fiyatının altındaki satırlar: kapsamı ve özellikleri. */
const paketSatirlari = (p: TeklifPaketi) => [...p.notlar, ...p.ozellikler.map((o) => `✓ ${o}`)];

const DUGME_STILI = `display:inline-block;${YAZI};background-color:${RENK.yesil};color:#ffffff;border-radius:5px;padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;text-decoration:none`;

/** Paket seçme sayfasını açan düğme. Önizlemede bağlantı henüz yoktur, düğme yalnız yerini gösterir. */
const secimDugmesi = (teklif: NonNullable<EpostaGirdisi['teklif']>) => {
  if (!teklif.baglanti_yazisi) return '';
  const yazi = kacis(teklif.baglanti_yazisi);
  if (teklif.baglanti)
    return `<a href="${kacis(teklif.baglanti)}" style="${DUGME_STILI}">${yazi}</a>`;
  return teklif.baglanti_olusacak ? `<span style="${DUGME_STILI}">${yazi}</span>` : '';
};

const teklifHtml = (g: EpostaGirdisi) => {
  if (!g.teklif) return '';
  // Paketli teklifte müşterinin işi paket seçmektir. Düğme paketlerin hem üstünde hem altında durur.
  const secim = secimDugmesi(g.teklif);
  const satirlar: Satir[] = [
    [
      teklifBasligi(g.teklif),
      `font-size:16px;line-height:24px;font-weight:bold;color:${RENK.yesil};padding:16px 20px 4px`,
    ],
    ...(secim ? [[secim, `${govde};padding:8px 20px 8px`] as Satir] : []),
    ...g.teklif.satirlar.map((s): Satir => [kacis(s), `${govde};padding:0 20px 4px`]),
  ];
  const kalin = `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep}`;
  for (const p of g.teklif.paketler ?? []) {
    satirlar.push([kacis(p.ad), `${kalin};padding:12px 20px 0`]);
    satirlar.push([kacis(p.fiyat), `${kalin};padding:0 20px 4px`]);
    for (const s of paketSatirlari(p)) satirlar.push([kacis(s), `${govde};padding:0 20px 4px`]);
  }
  if (g.teklif.toplam)
    satirlar.push([
      kacis(g.teklif.toplam),
      `${kalin};padding:4px 20px ${g.teklif.gecerlilik ? '4px' : '16px'}`,
    ]);
  if (g.teklif.gecerlilik)
    satirlar.push([
      kacis(g.teklif.gecerlilik),
      `${govde};padding:0 20px ${g.teklif.baglanti || g.teklif.baglanti_olusacak ? '4px' : '16px'}`,
    ]);
  if (secim) satirlar.push([secim, `${govde};padding:12px 20px 16px`]);
  else if (g.teklif.baglanti)
    satirlar.push([
      bag(g.teklif.baglanti, teklifBaglantiYazisi(g.teklif)),
      `${govde};padding:4px 20px 16px`,
    ]);
  else if (g.teklif.baglanti_olusacak)
    satirlar.push([
      `<span style="color:${RENK.bag};text-decoration:underline">${kacis(teklifBaglantiYazisi(g.teklif))}</span>`,
      `${govde};padding:4px 20px 16px`,
    ]);
  return kutu(satirlar, RENK.nane, 'teklif', 16);
};

/** Müşterinin kendi saatini seçtiği sayfanın bağlantısı. */
const RANDEVU_SECIMI = 'Görüşme için size uygun saati seçin';
const randevuSecimiHtml = (g: EpostaGirdisi) =>
  g.randevu_secimi
    ? satir(bag(g.randevu_secimi, RANDEVU_SECIMI), `${govde};padding:0 24px 12px`)
    : '';

const kartHtml = (g: EpostaGirdisi, y: Yazilar) =>
  secilenKartlar(g)
    .map((k) => {
      const baslik = `kart:${k.kod}:baslik`;
      const metin = `kart:${k.kod}:metin`;
      const sayi = `kart:${k.kod}:sayi`;
      const satirlar: Satir[] = [
        [
          kacis(y.oku(baslik)),
          `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep};padding:16px 20px 4px`,
          baslik,
        ],
        [
          kacis(y.oku(metin)),
          `font-size:16px;line-height:25px;color:${RENK.murekkep};padding:0 20px ${y.var(sayi) ? '8px' : '16px'}`,
          metin,
        ],
      ];
      if (y.var(sayi))
        satirlar.push([
          kacis(y.oku(sayi)),
          `font-size:16px;line-height:25px;font-weight:bold;color:${RENK.yesil};padding:0 20px 16px`,
          sayi,
        ]);
      return kutu(satirlar, RENK.kart, 'kart', 12);
    })
    .join('');

const urunHtml = (g: EpostaGirdisi, y: Yazilar) => {
  const secilen = secilenUrunler(g);
  if (!secilen.length) return '';
  const yazi = (etiket: string, anahtar: string) =>
    `<${etiket}${isaret(anahtar)}>${kacis(y.oku(anahtar))}</${etiket}>`;
  return (
    satir(
      kacis(y.oku('urun-basligi')),
      `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep};padding:16px 24px 8px`,
      isaret('urun-basligi'),
    ) +
    secilen
      .map((u) =>
        satir(
          `${bag(u.href, yazi('strong', `urun:${u.kod}:ad`))}<br>${yazi('span', `urun:${u.kod}:ozet`)}`,
          `${govde};padding:0 24px 12px`,
          ' data-bolum="urun"',
        ),
      )
      .join('')
  );
};

const dugmeHtml = (y: Yazilar) =>
  satir(
    `<a href="${KAYIT_ADRESI}"${isaret(y.bul('dugme'))} style="${DUGME_STILI}">${kacis(y.oku(y.bul('dugme')))}</a>`,
    'font-size:16px;line-height:22px;padding:12px 24px 20px',
  );

/**
 * Logo. PNG resmi e-postanın içindedir, dışarıdan resim istenmez.
 * SOGo, Gmail, Outlook ve Yahoo gömülü SVG'yi siler. Bu yüzden e-postaya SVG konmaz.
 * Gmail ve eski Outlook gömülü PNG'yi de göstermez. O zaman altındaki yazı logonun yerine geçer.
 * Resme `width` ve `height` yazılmaz. Yazılırsa resim görünmeyince yerinde boş çerçeve kalır.
 */
const logoHtml = () =>
  `<div data-bolum="logo" style="height:${LOGO.boy}px;overflow:hidden">` +
  `<a href="${SITE_ADRESI}/" style="display:block;text-decoration:none">` +
  `<!--[if !mso]><!--><img src="data:image/png;base64,${LOGO.resim}" alt="" style="display:block;max-width:${LOGO.en}px;max-height:${LOGO.boy}px;border:0"><!--<![endif]-->` +
  `<span style="display:block;${YAZI};font-size:28px;line-height:${LOGO.boy}px;font-weight:bold;white-space:nowrap">${LOGO.yazi.map((p) => `<span style="color:${p.renk}">${kacis(p.metin)}</span>`).join('')}</span></a></div>`;

type ImzaAlani = keyof typeof IMZA_IPUCLARI;

/** İmzanın satırları. Kurum adının alanı yoktur, çünkü kullanıcı onu değiştiremez. */
function imzaSatirlari(g: EpostaGirdisi): { alan?: ImzaAlani; yazi: string }[] {
  const ad = t(g.gonderen.ad);
  const satirlar: { alan?: ImzaAlani; yazi: string }[] = [
    { alan: 'ad', yazi: ad },
    { alan: 'unvan', yazi: ad ? t(g.gonderen.unvan) : '' },
    { alan: 'telefon', yazi: t(g.gonderen.telefon) },
    { alan: 'eposta', yazi: t(g.gonderen.eposta) },
    { yazi: 'Segika' },
  ];
  return satirlar.filter((s) => s.yazi !== '');
}

const imzaHtml = (g: EpostaGirdisi) => {
  const yaz = (alan: ImzaAlani, yazi: string) => {
    const ipucu = g.duzenleme ? ` data-ipucu="${IMZA_IPUCLARI[alan]}"` : '';
    const ic = `<span${isaret(`imza:${alan}`)}${ipucu}>${kacis(yazi)}</span>`;
    return alan === 'eposta' && yazi ? bag(`mailto:${yazi}`, ic) : ic;
  };
  if (!g.duzenleme)
    return imzaSatirlari(g)
      .map((s) => (s.alan ? yaz(s.alan, s.yazi) : kacis(s.yazi)))
      .join('<br>');
  const alanlar: ImzaAlani[] = ['ad', 'unvan', 'telefon', 'eposta'];
  return [...alanlar.map((alan) => yaz(alan, t(g.gonderen[alan]))), 'Segika'].join('<br>');
};

const paragrafSatirlari = (y: Yazilar, anahtar: string) =>
  paragraflar(y.oku(anahtar))
    .map((p) => satir(kacis(p), `${govde};padding:0 24px 12px`, isaret(anahtar)))
    .join('');

const altHtml = (g: EpostaGirdisi) => {
  const kucuk = `font-size:16px;line-height:25px;color:${RENK.soluk}`;
  const sayiVar = secilenKartlar(g).some((k) => k.sayiCumlesi);
  return (
    satir(
      [
        dokunmaBagi(`${SITE_ADRESI}/`, siteYazi),
        ...SOSYAL.map((s) => dokunmaBagi(s.href, s.ad)),
      ].join(' '),
      `${kucuk};padding:12px 24px 0;border-top:1px solid ${RENK.cizgi}`,
    ) +
    satir(
      `Segika, ${kacis(adres)}<br>${dokunmaBagi(ILETISIM.telefonHref, ILETISIM.telefon)} ${dokunmaBagi(`mailto:${ILETISIM.eposta}`, ILETISIM.eposta)}`,
      `${kucuk};padding:4px 24px 0`,
    ) +
    (sayiVar ? satir(kacis(OLCEK_KAYNAGI), `${kucuk};padding:0 24px 8px`) : '') +
    satir(
      `Bu e-postaları almak istemiyorsanız ${bag(`mailto:${ILETISIM.eposta}`, 'bize yazın')}.`,
      `${kucuk};padding:0 24px 24px`,
    )
  );
};

/** Kısa e-postanın içi: kullanıcının metni, imza, künye ve abonelik satırı. */
const kisaIc = (g: EpostaGirdisi, y: Yazilar) => {
  const kucuk = `font-size:16px;line-height:25px;color:${RENK.soluk}`;
  return (
    satir('&nbsp;', 'font-size:16px;line-height:12px;padding:0') +
    y
      .oku('kisa:govde')
      .split('\n\n')
      .filter(Boolean)
      .map((b) => satir(b.split('\n').map(kacis).join('<br>'), `${govde};padding:0 24px 12px`))
      .join('') +
    randevuSecimiHtml(g) +
    satir(imzaHtml(g), `${govde};padding:4px 24px 24px`) +
    satir(
      `Segika, ${kacis(adres)}`,
      `${kucuk};padding:16px 24px 8px;border-top:1px solid ${RENK.cizgi}`,
    ) +
    satir(
      `Bu e-postaları almak istemiyorsanız ${bag(`mailto:${ILETISIM.eposta}`, 'bize yazın')}.`,
      `${kucuk};padding:0 24px 24px`,
    )
  );
};

/** Tanıtım ve teklif e-postasının içi: logodan abonelik satırına kadar bütün bölümler. */
function sablonIci(g: EpostaGirdisi, y: Yazilar): string {
  const ust = aliciSatirlari(g.alici);
  const girisler = ['talep-tesekkuru', y.bul('giris'), 'firma-cumlesi'].filter(y.var);
  return (
    satir(logoHtml(), `padding:24px 24px 16px;border-bottom:1px solid ${RENK.cizgi}`) +
    (ust.length
      ? satir(
          ust.map(kacis).join('<br>'),
          `font-size:16px;line-height:25px;color:${RENK.soluk};padding:20px 24px 0`,
        )
      : '') +
    satir(
      kacis(y.oku('selam')),
      `${govde};font-weight:bold;padding:20px 24px 8px`,
      isaret('selam'),
    ) +
    girisler.map((anahtar) => paragrafSatirlari(y, anahtar)).join('') +
    teklifHtml(g) +
    kartHtml(g, y) +
    urunHtml(g, y) +
    (g.teklif ? '' : dugmeHtml(y)) +
    paragrafSatirlari(y, y.bul('kapanis')) +
    randevuSecimiHtml(g) +
    satir(imzaHtml(g), `${govde};padding:4px 24px 24px`) +
    altHtml(g)
  );
}

/** E-postanın tam HTML belgesi. */
export function epostaHtml(g: EpostaGirdisi): string {
  const y = yazilar(g);
  const isaretli = g.kisa ? kisaIc(g, y) : sablonIci(g, y);
  // İşaretleri yalnız düzenleme ekranı kullanır. Müşteriye giden e-postada kalmaz.
  const ic = g.duzenleme ? isaretli : isaretli.replace(/ data-metin="[^"]*"/g, '');
  const tablo = `<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" bgcolor="${RENK.yuzey}" style="width:100%;max-width:600px;margin:0 auto;border-collapse:separate;border-spacing:0;background-color:${RENK.yuzey}">${ic}</table>`;
  return `<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${kacis(epostaKonusu(g).yazi)}</title></head><body style="margin:0;padding:0;background-color:${RENK.zemin}">${tablo}</body></html>`;
}

/** E-postanın düz metin sürümü. */
export function epostaMetni(g: EpostaGirdisi): string {
  const y = yazilar(g);
  const son = [
    ...(g.randevu_secimi ? [`${RANDEVU_SECIMI}: ${g.randevu_secimi}`] : []),
    imzaSatirlari(g)
      .map((s) => s.yazi)
      .join('\n'),
    ['--', `${SITE_ADRESI}/`, `Segika, ${adres}`, ILETISIM.telefon, ILETISIM.eposta].join('\n'),
    `Bu e-postaları almak istemiyorsanız bize yazın: ${ILETISIM.eposta}`,
  ];
  if (g.kisa) return `${[y.oku('kisa:govde'), ...son].filter(Boolean).join('\n\n')}\n`;
  const urunler = secilenUrunler(g).map(
    (u) => `${y.oku(`urun:${u.kod}:ad`)}\n${y.oku(`urun:${u.kod}:ozet`)}\n${u.href}`,
  );
  const bloklar = [
    aliciSatirlari(g.alici).join('\n'),
    y.oku('selam'),
    y.oku('talep-tesekkuru'),
    ...paragraflar(y.oku(y.bul('giris'))),
    g.teklif
      ? [
          teklifBasligi(g.teklif),
          g.teklif.baglanti_yazisi ? baglantiSatiri(g.teklif) : '',
          ...g.teklif.satirlar,
          ...(g.teklif.paketler ?? []).flatMap((p) => [
            `${p.ad}: ${p.fiyat}`,
            ...paketSatirlari(p),
          ]),
          g.teklif.toplam,
          g.teklif.gecerlilik ?? '',
          baglantiSatiri(g.teklif),
        ]
          .filter(Boolean)
          .join('\n')
      : y.oku('firma-cumlesi'),
    ...secilenKartlar(g).map((k) =>
      ['baslik', 'metin', 'sayi']
        .map((ad) => y.oku(`kart:${k.kod}:${ad}`))
        .filter(Boolean)
        .join('\n'),
    ),
    ...(urunler.length ? [y.oku('urun-basligi'), ...urunler] : []),
    g.teklif ? '' : `${y.oku(y.bul('dugme'))}\n${KAYIT_ADRESI}`,
    ...paragraflar(y.oku(y.bul('kapanis'))),
    ...son,
  ];
  return `${bloklar.filter(Boolean).join('\n\n')}\n`;
}
