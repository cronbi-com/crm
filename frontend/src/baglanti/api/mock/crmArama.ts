/**
 * CRM arama ucu ve son bakılan kayıtlar.
 * Aranan alanlar ve eşleme kuralı listelerin arama kutusuyla aynıdır: `satirUyar`.
 * Sonuçlarda yalnız kullanıcının görebildiği kayıtlar olur. Eşleşmeyi burası yapar, ön yüz süzmez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { adayGruplari, crmDeposu, kurumBul, listeSatirlari, ortakAdi } from './crm';
import { kodUyar, telefonRakamlari, telefonUyar } from './crmSayfalama';
import { durumEtiketi } from './durumGruplari';
import { ASAMALAR } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam } from './yardimci';

type Sonuc = Sema<'CrmAramaSonucu'>;
type Tur = Sema<'CrmAramaTuru'>;
/** Sonuç ve tam eşleşmenin bakıldığı iletişim alanları. */
interface Bulunan extends Sonuc {
  eposta?: string | null;
  telefon?: string | null;
  sahip?: string;
}

const SAYFA_BOYUTU = 30;
const SON_BAKILAN_SAYISI = 10;
const SAKLANAN_SAYISI = 30;
/** Tam eşleşen telefon en az bu kadar rakam taşır. */
const TAM_TELEFON = 7;
const TURLER: readonly Tur[] = ['aday', 'firsat', 'kisi', 'kurum', 'teklif'];
const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');
const asamaAdi = new Map(ASAMALAR.map((a) => [a.kod, a.ad]));
const aciklama = (...parcalar: (string | null | undefined)[]) =>
  parcalar.filter(Boolean).join(', ');

/** Kullanıcının görebildiği kayıtlar. Arama metni verilirse yalnız uyanlar gelir. */
function kayitlar(b: Baglam, aranan = ''): Bulunan[] {
  const depo = crmDeposu();
  const uyanlar = (tur: Exclude<Tur, 'teklif'>) =>
    new Set(listeSatirlari(b, tur, aranan).map((satir) => satir.kod));
  const [aday, firsat, kisi, kurum] = [
    uyanlar('aday'),
    uyanlar('firsat'),
    uyanlar('kisi'),
    uyanlar('kurum'),
  ];
  const iletisim = (k: { eposta: string | null; telefon: string | null }) => ({
    eposta: k.eposta,
    telefon: k.telefon,
  });
  return [
    ...depo.adaylar
      .filter((a) => aday.has(a.kod))
      .map((a): Bulunan => ({
        tur: 'aday',
        kod: a.kod,
        ad: a.ad,
        sahip: a.sahip_kodu,
        aciklama: aciklama(a.kurum_adi, durumEtiketi(adayGruplari(a))),
        ...iletisim(a),
      })),
    ...depo.firsatlar
      .filter((f) => firsat.has(f.kod))
      .map((f): Bulunan => ({
        tur: 'firsat',
        kod: f.kod,
        ad: f.ad,
        sahip: f.sahip_kodu,
        aciklama: aciklama(kurumBul(f.kurum_kodu)?.ad, asamaAdi.get(f.asama)),
      })),
    ...depo.kisiler
      .filter((k) => kisi.has(k.kod))
      .map((k): Bulunan => ({
        tur: 'kisi',
        kod: k.kod,
        ad: k.ad,
        sahip: k.sahip_kodu,
        aciklama: aciklama(k.unvan, kurumBul(k.kurum_kodu)?.ad),
        ...iletisim(k),
      })),
    ...depo.kurumlar
      .filter((k) => kurum.has(k.kod))
      .map((k): Bulunan => ({
        tur: 'kurum',
        kod: k.kod,
        ad: k.ad,
        sahip: k.sahip_kodu,
        aciklama: aciklama(k.sektor, k.sehir),
      })),
    ...depo.teklifler.flatMap((t): Bulunan[] => {
      const bagli = depo.firsatlar.find((f) => f.kod === t.firsat_kodu);
      return bagli && gorebilir(b, bagli.sahip_kodu) && (aranan === '' || kodUyar(aranan, t.kod))
        ? [{ tur: 'teklif', kod: t.kod, ad: `${t.kod} numaralı teklif`, aciklama: bagli.ad }]
        : [];
    }),
  ];
}

/** Yazılan metin kaydın adı, kodu, e-postası ya da telefonu mu? Bu kayıtlar listenin başına gelir. */
function tamMi(aranan: string, k: Bulunan): boolean {
  const rakamlar = telefonRakamlari(aranan);
  return (
    kucuk(k.ad) === aranan ||
    kucuk(k.eposta ?? '') === aranan ||
    k.kod.toLowerCase() === aranan.replaceAll('ı', 'i') ||
    (rakamlar.length >= TAM_TELEFON &&
      telefonUyar(aranan, k.telefon) &&
      telefonRakamlari(k.telefon) === rakamlar)
  );
}

function sirala(aranan: string, bulunan: readonly Bulunan[]): Bulunan[] {
  const oncelik = (kosul: boolean) => (kosul ? 0 : 1);
  return [...bulunan].sort(
    (x, y) =>
      oncelik(tamMi(aranan, x)) - oncelik(tamMi(aranan, y)) ||
      TURLER.indexOf(x.tur) - TURLER.indexOf(y.tur) ||
      oncelik(kucuk(x.ad).startsWith(aranan)) - oncelik(kucuk(y.ad).startsWith(aranan)) ||
      x.ad.localeCompare(y.ad, 'tr') ||
      x.kod.localeCompare(y.kod),
  );
}

/** Sonuç satırları. Aynı adı taşıyan kayıtların açıklamasında sorumlusu da yazar. */
function sonuclar(secilen: readonly Bulunan[], hepsi: readonly Bulunan[] = secilen): Sonuc[] {
  const sayilar = new Map<string, number>();
  for (const { ad } of hepsi) sayilar.set(kucuk(ad), (sayilar.get(kucuk(ad)) ?? 0) + 1);
  return secilen.map(({ tur, kod, ad, aciklama: metin, sahip }) => ({
    tur,
    kod,
    ad,
    aciklama:
      sahip && (sayilar.get(kucuk(ad)) ?? 0) > 1
        ? aciklama(metin, `sorumlusu ${ortakAdi(sahip)}`)
        : metin,
  }));
}

/** Son bakılan kaydın saklanan hâli. Ad ve açıklama saklanmaz, her okumada kayıttan gelir. */
export interface Bakilan {
  tur: Tur;
  kod: string;
}
export interface BakilanDeposu {
  oku: (anahtar: string) => readonly Bakilan[];
  yaz: (anahtar: string, liste: readonly Bakilan[]) => void;
}

/** Örnek API listeyi örnek kayıtlarla birlikte saklar. Kayıtlar sıfırlanınca liste de boşalır. */
const bellek = new WeakMap<object, Map<string, readonly Bakilan[]>>();
let bakilanDeposu: BakilanDeposu = {
  oku: (anahtar) => bellek.get(crmDeposu())?.get(anahtar) ?? [],
  yaz: (anahtar, liste) => {
    const harita = bellek.get(crmDeposu()) ?? new Map<string, readonly Bakilan[]>();
    bellek.set(crmDeposu(), harita.set(anahtar, liste));
  },
};
/** Frappe CRM kipi listeyi tarayıcıda saklar. O kurulumda bu projenin tabloları yoktur. */
export function bakilanDeposuKur(yeni: BakilanDeposu): void {
  bakilanDeposu = yeni;
}

const bakilanAnahtari = (b: Baglam) => `${b.oturum.kullanici.eposta}|${b.proje}`;
const turMu = (deger: unknown): deger is Tur => TURLER.some((tur) => tur === deger);

function sonBakilanlar(b: Baglam): Sema<'CrmSonBakilanlar'> {
  const gorunen = new Map(kayitlar(b).map((k) => [`${k.tur}|${k.kod}`, k]));
  return {
    kayitlar: sonuclar(
      bakilanDeposu
        .oku(bakilanAnahtari(b))
        .flatMap((k) => gorunen.get(`${k.tur}|${k.kod}`) ?? [])
        .slice(0, SON_BAKILAN_SAYISI),
    ),
  };
}

export const crmAramaIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/ara`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const q = kucuk((sorgu.get('q') ?? '').trim().slice(0, 80));
    if (q.length < 2) return hata(400, 'arama-kisa', 'En az 2 harf yazın.');
    const tur = sorgu.get('tur');
    if (tur !== null && !turMu(tur)) {
      return hata(400, 'tur-gecersiz', 'Kayıt türü bulunamadı.');
    }
    const sayfa = Number(sorgu.get('sayfa') ?? '1');
    if (!Number.isInteger(sayfa) || sayfa < 1) {
      return hata(400, 'sayfa-gecersiz', 'Sayfa 1 ya da daha büyük bir tam sayı olmalı.');
    }
    const bulunan = kayitlar(b, q);
    const secilen = sirala(
      q,
      bulunan.filter((k) => tur === null || k.tur === tur),
    );
    return yanit({
      sonuclar: sonuclar(secilen.slice((sayfa - 1) * SAYFA_BOYUTU, sayfa * SAYFA_BOYUTU), bulunan),
      toplam: secilen.length,
      turler: TURLER.map((t) => ({ tur: t, sayi: bulunan.filter((k) => k.tur === t).length })),
    } satisfies Sema<'CrmAramaSonuclari'>);
  }),

  http.get(`${API}/crm/son-bakilanlar`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(sonBakilanlar(b));
  }),

  http.post(`${API}/crm/son-bakilanlar`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const [tur, kod] = [govde?.kayit_turu, govde?.kayit_kodu];
    if (!turMu(tur) || typeof kod !== 'string' || kod === '') {
      return hata(400, 'alan-gecersiz', 'Kaydın türünü ve kodunu gönderin.');
    }
    if (!kayitlar(b).some((k) => k.tur === tur && k.kod === kod)) {
      return hata(404, 'kayit-yok', 'Aradığınız kayıt bulunamadı.');
    }
    const anahtar = bakilanAnahtari(b);
    const eskiler = bakilanDeposu.oku(anahtar).filter((k) => k.tur !== tur || k.kod !== kod);
    bakilanDeposu.yaz(anahtar, [{ tur, kod }, ...eskiler].slice(0, SAKLANAN_SAYISI));
    return yanit(sonBakilanlar(b));
  }),
];
