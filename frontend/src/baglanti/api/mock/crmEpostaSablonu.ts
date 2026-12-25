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
  LOGO_ADRESI,
  OLCEK_KAYNAGI,
  SITE_ADRESI,
  SOSYAL,
  TALEP_TESEKKURU,
  URUN_TANITIMLARI,
} from './crmEpostaVeri';

export interface EpostaGirdisi {
  alici: { ad: string; unvan: string; firma: string };
  konu: string;
  talep: boolean;
  giris: string;
  kapanis: string;
  kartlar: readonly string[];
  urunler: readonly string[];
  /** Fiyatlı teklifin özeti. Tanıtım e-postasında yoktur. */
  teklif?: {
    satirlar: readonly string[];
    toplam: string;
    gecerlilik: string | null;
    /** Teklifin web bağlantısı. Bağlantı yoksa satır yazılmaz. */
    baglanti?: string | null;
  };
  gonderen: { ad: string; unvan: string; telefon: string };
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

const t = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const paragraflar = (s: string) => s.split(/\n+/).map(t).filter(Boolean);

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
const imza = (g: EpostaGirdisi['gonderen']) =>
  [...(t(g.ad) ? [t(g.ad), t(g.unvan)] : []), t(g.telefon), 'Segika'].filter(Boolean);
const secilenKartlar = (g: EpostaGirdisi) =>
  g.kartlar.flatMap((kod) => KARTLAR.filter((k) => k.kod === kod)).slice(0, EN_COK_KART);
const secilenUrunler = (g: EpostaGirdisi) =>
  g.urunler.flatMap((kod) => URUN_TANITIMLARI.filter((u) => u.kod === kod));
const adres = ILETISIM.adres.join(', ');
const siteYazi = SITE_ADRESI.replace('https://', '');

const satir = (ic: string, stil: string, ek = '') =>
  `<tr><td${ek} style="${YAZI};${stil}">${ic}</td></tr>`;
const govde = `font-size:16px;line-height:26px;color:${RENK.murekkep}`;
const bag = (href: string, yazi: string) =>
  `<a href="${kacis(href)}" style="color:${RENK.bag};text-decoration:underline">${yazi}</a>`;
const yanBosluk = `border-left:24px solid ${RENK.yuzey};border-right:24px solid ${RENK.yuzey}`;
/** Renkli kutu: art arda gelen satırlar. Son satır alttaki beyaz boşluğu taşır. */
const kutu = (satirlar: [ic: string, stil: string][], renk: string, bolum: string, alt: number) =>
  satirlar
    .map(([ic, stil], i) =>
      satir(
        ic,
        `${stil};background-color:${renk};${yanBosluk}${i === satirlar.length - 1 ? `;border-bottom:${alt}px solid ${RENK.yuzey}` : ''}`,
        ` bgcolor="${renk}"${i === 0 ? ` data-bolum="${bolum}"` : ''}`,
      ),
    )
    .join('');

const teklifHtml = (g: EpostaGirdisi) => {
  if (!g.teklif) return '';
  const satirlar: [string, string][] = [
    [
      'Teklifin özeti',
      `font-size:16px;line-height:24px;font-weight:bold;color:${RENK.yesil};padding:16px 20px 4px`,
    ],
    ...g.teklif.satirlar.map((s): [string, string] => [kacis(s), `${govde};padding:0 20px 4px`]),
    [
      kacis(g.teklif.toplam),
      `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep};padding:4px 20px ${g.teklif.gecerlilik ? '4px' : '16px'}`,
    ],
  ];
  if (g.teklif.gecerlilik)
    satirlar.push([
      kacis(g.teklif.gecerlilik),
      `${govde};padding:0 20px ${g.teklif.baglanti ? '4px' : '16px'}`,
    ]);
  if (g.teklif.baglanti)
    satirlar.push([
      bag(g.teklif.baglanti, 'Teklifi tarayıcınızda açın'),
      `${govde};padding:4px 20px 16px`,
    ]);
  return kutu(satirlar, RENK.nane, 'teklif', 16);
};

const kartHtml = (g: EpostaGirdisi) =>
  secilenKartlar(g)
    .map((k) => {
      const satirlar: [string, string][] = [
        [
          kacis(k.baslik),
          `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep};padding:16px 20px 4px`,
        ],
        [
          kacis(k.metin),
          `font-size:16px;line-height:25px;color:${RENK.murekkep};padding:0 20px ${k.sayiCumlesi ? '8px' : '16px'}`,
        ],
      ];
      if (k.sayiCumlesi)
        satirlar.push([
          kacis(k.sayiCumlesi),
          `font-size:16px;line-height:25px;font-weight:bold;color:${RENK.yesil};padding:0 20px 16px`,
        ]);
      return kutu(satirlar, RENK.kart, 'kart', 12);
    })
    .join('');

const urunHtml = (g: EpostaGirdisi) => {
  const secilen = secilenUrunler(g);
  if (!secilen.length) return '';
  return (
    satir(
      'Segika ile yapabilecekleriniz',
      `font-size:18px;line-height:26px;font-weight:bold;color:${RENK.murekkep};padding:16px 24px 8px`,
    ) +
    secilen
      .map((u) =>
        satir(
          `${bag(u.href, `<strong>${kacis(u.ad)}</strong>`)}<br>${kacis(u.ozet)}`,
          `${govde};padding:0 24px 12px`,
          ' data-bolum="urun"',
        ),
      )
      .join('')
  );
};

const dugmeHtml = () =>
  satir(
    `<a href="${KAYIT_ADRESI}" style="display:inline-block;${YAZI};background-color:${RENK.yesil};color:#ffffff;border-radius:5px;padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;text-decoration:none">${ANA_DUGME}</a>`,
    'font-size:16px;line-height:22px;padding:12px 24px 20px',
  );

const altHtml = (g: EpostaGirdisi) => {
  const kucuk = `font-size:16px;line-height:25px;color:${RENK.soluk}`;
  const sayiVar = secilenKartlar(g).some((k) => k.sayiCumlesi);
  return (
    satir(
      bag(`${SITE_ADRESI}/`, siteYazi) + SOSYAL.map((s) => ` &nbsp; ${bag(s.href, s.ad)}`).join(''),
      `${kucuk};padding:20px 24px 8px;border-top:1px solid ${RENK.cizgi}`,
    ) +
    satir(
      `Segika, ${kacis(adres)}<br>${bag(ILETISIM.telefonHref, ILETISIM.telefon)} &nbsp; ${bag(`mailto:${ILETISIM.eposta}`, ILETISIM.eposta)}`,
      `${kucuk};padding:0 24px 8px`,
    ) +
    (sayiVar ? satir(kacis(OLCEK_KAYNAGI), `${kucuk};padding:0 24px 8px`) : '') +
    satir(
      `Bu e-postaları almak istemiyorsanız ${bag(`mailto:${ILETISIM.eposta}`, 'bize yazın')}.`,
      `${kucuk};padding:0 24px 24px`,
    )
  );
};

/** E-postanın tam HTML belgesi. */
export function epostaHtml(g: EpostaGirdisi): string {
  const ust = aliciSatirlari(g.alici);
  const girisler = [
    ...(g.talep ? [TALEP_TESEKKURU] : []),
    ...paragraflar(g.giris),
    ...(g.teklif ? [] : [firmaCumlesi(g.alici.firma)]),
  ];
  const ic =
    satir(
      `<a href="${SITE_ADRESI}/" style="text-decoration:none"><img src="${LOGO_ADRESI}" width="150" height="45" alt="Segika" style="display:block;border:0;width:150px;height:auto;${YAZI};font-size:22px;font-weight:bold;color:${RENK.murekkep}"></a>`,
      `padding:24px 24px 16px;border-bottom:1px solid ${RENK.cizgi}`,
    ) +
    (ust.length
      ? satir(
          ust.map(kacis).join('<br>'),
          `font-size:16px;line-height:25px;color:${RENK.soluk};padding:20px 24px 0`,
        )
      : '') +
    satir(kacis(selam(g.alici.ad)), `${govde};font-weight:bold;padding:20px 24px 8px`) +
    girisler.map((p) => satir(kacis(p), `${govde};padding:0 24px 12px`)).join('') +
    teklifHtml(g) +
    kartHtml(g) +
    urunHtml(g) +
    (g.teklif ? '' : dugmeHtml()) +
    paragraflar(g.kapanis)
      .map((p) => satir(kacis(p), `${govde};padding:0 24px 12px`))
      .join('') +
    satir(imza(g.gonderen).map(kacis).join('<br>'), `${govde};padding:4px 24px 24px`) +
    altHtml(g);
  const tablo = `<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" bgcolor="${RENK.yuzey}" style="width:100%;max-width:600px;margin:0 auto;border-collapse:separate;border-spacing:0;background-color:${RENK.yuzey}">${ic}</table>`;
  return `<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${kacis(t(g.konu))}</title></head><body style="margin:0;padding:0;background-color:${RENK.zemin}">${tablo}</body></html>`;
}

/** E-postanın düz metin sürümü. */
export function epostaMetni(g: EpostaGirdisi): string {
  const urunler = secilenUrunler(g).map((u) => `${u.ad}\n${u.ozet}\n${u.href}`);
  const bloklar = [
    aliciSatirlari(g.alici).join('\n'),
    selam(g.alici.ad),
    g.talep ? TALEP_TESEKKURU : '',
    ...paragraflar(g.giris),
    g.teklif
      ? [
          'Teklifin özeti',
          ...g.teklif.satirlar,
          g.teklif.toplam,
          g.teklif.gecerlilik ?? '',
          g.teklif.baglanti ? `Teklifi tarayıcınızda açın: ${g.teklif.baglanti}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : firmaCumlesi(g.alici.firma),
    ...secilenKartlar(g).map((k) => [k.baslik, k.metin, k.sayiCumlesi].filter(Boolean).join('\n')),
    ...(urunler.length ? ['Segika ile yapabilecekleriniz', ...urunler] : []),
    g.teklif ? '' : `${ANA_DUGME}\n${KAYIT_ADRESI}`,
    ...paragraflar(g.kapanis),
    imza(g.gonderen).join('\n'),
    ['--', `${SITE_ADRESI}/`, `Segika, ${adres}`, ILETISIM.telefon, ILETISIM.eposta].join('\n'),
    `Bu e-postaları almak istemiyorsanız bize yazın: ${ILETISIM.eposta}`,
  ];
  return `${bloklar.filter(Boolean).join('\n\n')}\n`;
}
