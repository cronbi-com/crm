/**
 * Toplu işlemin örnek API'si. Kurallar backend'deki `crm/toplu_islem.py` ile aynıdır.
 *
 * Her kayıt tekil ucun kendi işleyicisiyle değişir. Böylece yetki, sürüm ve durum kuralı tek yerde kalır.
 * Büyük iş her okumada bir öbek ilerler. Ekran ilerlemeyi gerçek sunucudaki gibi görür.
 */
import { getResponse, http, HttpResponse, type HttpHandler } from 'msw';
import {
  bildirimEkle,
  cevaplariOku,
  crmDeposu,
  crmIsleyicileri,
  denetimYaz,
  FIRSATI_OKUR,
  gorunenTalep,
  govdeOku,
  izinler,
  nesne,
  ortakAdi,
  yazanBaglami,
} from './crm';
import { crmDestekIsleyicileri } from './crmDestek';
import { haftaGunluTarih } from './bicim';
import { BELIRTME, temsilciHatasi } from './crmDevir';
import { gunOku } from './crmGorevDegisimi';
import { ASAMALAR, KAYIP_NEDENLERI } from './crmVeri';
import { durumBul, grupBul } from './durumGruplari';
import type { Sema } from './tipler';
import {
  API,
  baglamAl,
  gorebilir,
  hata,
  HATALAR,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

type Islem = Sema<'CrmTopluIslem'>;
type Tur = Islem['kayit_turu'];
type Alanlar = Record<string, unknown>;
interface Secilen {
  kod: string;
  surum?: string;
}
interface Is extends Omit<Islem, 'nedenler'> {
  sahip: string;
  degerler: Alanlar;
  secim: Secilen[];
  degisenler: string[];
  /** Görev devrinde yeni temsilciye geçen bağlı kayıtlar: `tür:kod`. */
  tasinan: { tur: Exclude<Tur, 'gorev'>; kod: string }[];
  butunDegismeyenler: Islem['degismeyenler'];
}

const ISTEK_SINIRI = 100;
/** Büyük işin bir okumada ilerlediği kayıt sayısı. */
const OBEK = 200;
const ISLEMLER: Record<Tur, readonly string[]> = {
  aday: ['devret', 'durum'],
  firsat: ['devret', 'asama'],
  kisi: ['devret'],
  kurum: ['devret'],
  gorev: ['devret', 'gun', 'tamamla'],
  talep: ['devret'],
};
const LISTELER = {
  aday: 'adaylar',
  firsat: 'firsatlar',
  kisi: 'kisiler',
  kurum: 'kurumlar',
  gorev: 'gorevler',
  talep: 'talepler',
} as const;
/** Ucun yolu. Destek talepleri kendi bölümündedir. */
const yolu = (tur: Tur) => (tur === 'talep' ? 'destek/talepler' : LISTELER[tur]);
const KAYIT_ADLARI = {
  aday: 'aday',
  firsat: 'fırsat',
  kisi: 'kişi',
  kurum: 'kurum',
  gorev: 'görev',
  talep: 'destek talebi',
};
const SUZGEC_ALANLARI = ['durum', 'adim', 'ara', 'kosul'];
const TALEP_SUZGECI = ['durum', 'kapsam', 'oncelik', 'ara', 'kosul'];

/** İşler örnek kayıtlarla birlikte durur. Kayıtlar sıfırlanınca işler de silinir. */
const bellek = new WeakMap<object, Is[]>();
const isler = () => {
  const depo = crmDeposu();
  if (!bellek.has(depo)) bellek.set(depo, []);
  return bellek.get(depo) ?? [];
};
const islerim = (b: Baglam) => isler().filter((i) => i.sahip === anahtar(b));
const anahtar = (b: Baglam) => `${b.oturum.kullanici.eposta}|${b.proje}`;
const suruyorMu = (i: Is) => i.durum === 'sirada' || i.durum === 'suruyor';
/** Talebin yeni sorumlusu. İzin ve kişiler tekil atamadakiyle aynıdır. Kişileri talep listesi verir. */
async function talepSorumlusu(
  d: Alanlar,
): Promise<{ degerler: Alanlar; hedef: string } | OrnekYanit> {
  const cevap = await yerel('GET', 'destek/talepler?sayfa=1&sayfa_boyutu=1');
  if (!cevap.ok) return cevap as OrnekYanit;
  const { sorumlular } = (await cevap.json()) as Sema<'CrmTalepListesi'>;
  if (sorumlular.length === 0) return HATALAR.yetkiYok();
  const kisi = sorumlular.find((s) => s.kod === d.sahip_kodu);
  return kisi
    ? { degerler: { sahip_kodu: kisi.kod }, hedef: kisi.ad }
    : hata(400, 'sorumlu-gecersiz', 'Sorumlu listedeki kişilerden biri olmalı.');
}

interface Satir {
  kod: string;
  ad: string;
  /** Sorumlusu olmayan talepte boştur. */
  sahip: string;
  surum: string;
}
/** Kaydın adı, temsilcisi ve sürümü. Görevin temsilcisi bağlı olduğu kayıttadır. */
function satirBul(tur: Tur, kod: string): Satir | undefined {
  const depo = crmDeposu();
  if (tur === 'gorev') {
    const g = depo.gorevler.find((x) => x.kod === kod);
    if (!g || g.kayit_turu === 'talep') return undefined;
    const bagli = satirBul(g.kayit_turu, g.kayit_kodu);
    return bagli ? { kod, ad: g.baslik, sahip: bagli.sahip, surum: g.surum } : undefined;
  }
  if (tur === 'talep') {
    const t = depo.talepler.find((x) => x.kod === kod);
    return t && { kod, ad: t.konu, sahip: t.sorumlu_kodu ?? '', surum: t.surum };
  }
  const kayit = depo[LISTELER[tur]].find((x) => x.kod === kod);
  return kayit && { kod, ad: kayit.ad, sahip: kayit.sahip_kodu, surum: kayit.surum ?? '1' };
}

/** Kullanıcı kaydı görüyor mu? Talebin görme kuralı destek uçlarındadır. */
const goruyorMu = (b: Baglam, tur: Tur, kayit: Satir) =>
  tur === 'talep' ? gorunenTalep(b, kayit.kod) !== null : gorebilir(b, kayit.sahip);

/** İşin değerlerini denetler. Geçersizse yanıtı döner. */
function hazirla(
  b: Baglam,
  islem: string,
  d: Alanlar,
): { degerler: Alanlar; hedef: string } | OrnekYanit {
  if (islem === 'devret') {
    const gecersizTemsilci = temsilciHatasi(b, d.sahip_kodu);
    if (gecersizTemsilci) return gecersizTemsilci;
    const kod = String(d.sahip_kodu);
    return { degerler: { sahip_kodu: kod }, hedef: ortakAdi(kod) };
  }
  if (islem === 'durum') {
    const grup = grupBul(b.proje, d.grup);
    const durum = grup && !grup.otomatik ? durumBul(b.proje, grup.kod, d.durum) : null;
    if (!grup || !durum) {
      return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
    }
    if (durum.kod === 'planlandi') {
      const mesaj = 'Randevuyu her müşteriye ayrı verin. Bu durum topluca seçilmez.';
      return hata(400, 'toplu-olmaz', mesaj);
    }
    const cevaplar = nesne(d.cevaplar);
    if (cevaplar.telefon) {
      return hata(400, 'toplu-olmaz', 'Telefon numarasını her müşteriye ayrı yazın.');
    }
    const cevap = cevaplariOku(b, durum.sorular, cevaplar);
    if (typeof cevap === 'string') return hata(400, 'alan-gecersiz', cevap);
    return {
      degerler: { grup: grup.kod, durum: durum.kod, cevaplar },
      hedef: `${grup.ad}: ${durum.ad}`,
    };
  }
  if (islem === 'gun') {
    const gun = gunOku(d.bitis_tarihi);
    if (typeof gun !== 'string') return gun;
    return { degerler: { bitis_tarihi: gun }, hedef: haftaGunluTarih(gun) };
  }
  if (islem === 'tamamla') return { degerler: { durum: 'tamamlandi' }, hedef: 'Tamamlandı' };
  const asama = ASAMALAR.find((a) => a.kod === d.asama);
  if (!asama) return hata(400, 'asama-gecersiz', 'Aşama listedeki aşamalardan biri olmalı.');
  if (asama.kod !== 'kaybedildi') return { degerler: { asama: asama.kod }, hedef: asama.ad };
  if (!KAYIP_NEDENLERI.some((n) => n.kod === d.kayip_nedeni)) {
    return hata(400, 'kayip-nedeni-gerekli', 'Kayıp nedenini seçin.');
  }
  return { degerler: { asama: asama.kod, kayip_nedeni: d.kayip_nedeni }, hedef: asama.ad };
}

const gecersiz = (mesaj: string) => hata(400, 'alan-gecersiz', mesaj);

function isaretlenenler(ham: unknown): Secilen[] | OrnekYanit {
  if (!Array.isArray(ham) || ham.length === 0) return gecersiz('En az bir kayıt seçin.');
  if (ham.length > ISTEK_SINIRI) {
    return hata(400, 'secim-cok', `Bir istekte en çok ${ISTEK_SINIRI} kayıt seçebilirsiniz.`);
  }
  const secim = new Map<string, Secilen>();
  for (const satir of ham.map(nesne)) {
    if (typeof satir.kod !== 'string' || typeof satir.surum !== 'string') {
      return gecersiz('Her kaydın kodunu ve sürümünü gönderin.');
    }
    secim.set(satir.kod, { kod: satir.kod, surum: satir.surum });
  }
  return [...secim.values()];
}

/** Süzgece uyan kayıtları listenin kendi ucu bulur. Böylece ekrandaki liste ile seçim aynıdır. */
async function suzulenler(tur: Tur, govde: Alanlar): Promise<Secilen[] | OrnekYanit> {
  const suzgec = nesne(govde.suzgec);
  const sorgu = new URLSearchParams();
  for (const [ad, deger] of Object.entries(suzgec)) {
    const izinli = tur === 'talep' ? TALEP_SUZGECI : SUZGEC_ALANLARI;
    if (!izinli.includes(ad) || typeof deger !== 'string') {
      return gecersiz('Listenin süzgecini düzeltin.');
    }
    sorgu.set(ad, deger);
  }
  const liste = LISTELER[tur];
  const cevap = await yerel('GET', `${yolu(tur)}?${sorgu.toString()}`);
  if (!cevap.ok) return cevap as OrnekYanit;
  const satirlar = ((await cevap.json()) as Record<string, { kod: string }[]>)[liste] ?? [];
  if (satirlar.length !== govde.beklenen_sayi) {
    const mesaj = 'Listedeki kayıt sayısı değişti. Listeye bakın ve yeniden seçin.';
    return hata(409, 'secim-degisti', mesaj);
  }
  if (satirlar.length === 0) return gecersiz('En az bir kayıt seçin.');
  return satirlar.map(({ kod }) => ({ kod }));
}

async function yerel(yontem: string, yol: string, govde?: Alanlar): Promise<Response> {
  const istek = new Request(`http://localhost/api/v1/crm/${yol}`, {
    method: yontem,
    ...(govde
      ? { body: JSON.stringify(govde), headers: { 'Content-Type': 'application/json' } }
      : {}),
  });
  const isleyiciler = [...crmIsleyicileri, ...crmDestekIsleyicileri];
  return (await getResponse(isleyiciler, istek)) ?? HATALAR.kayitYok();
}

/** Bir kaydı tekil ucun kuralıyla değiştirir. Değişmezse nedeni döner. */
async function birKayit(b: Baglam, is: Is, secilen: Secilen): Promise<string | null> {
  const kayit = satirBul(is.kayit_turu, secilen.kod);
  if (!kayit || !goruyorMu(b, is.kayit_turu, kayit)) {
    return 'Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.';
  }
  const surum = secilen.surum ?? kayit.surum;
  if (is.islem === 'devret' && is.kayit_turu === 'gorev') {
    return goreviDevret(is, { ...kayit, surum });
  }
  if (is.islem === 'devret' && kayit.sahip === is.degerler.sahip_kodu) {
    if (is.kayit_turu === 'talep') return 'Talep zaten bu kişide.';
    const ad = KAYIT_ADLARI[is.kayit_turu];
    return `${ad.charAt(0).toLocaleUpperCase('tr')}${ad.slice(1)} zaten bu temsilcide.`;
  }
  const yol = `${yolu(is.kayit_turu)}/${secilen.kod}`;
  if (is.kayit_turu === 'talep') {
    return istegiYap('PATCH', yol, { sorumlu_kodu: is.degerler.sahip_kodu, surum });
  }
  const [yontem, adres] = is.islem === 'durum' ? ['POST', `${yol}/durum`] : ['PATCH', yol];
  const neden = await istegiYap(yontem, adres, { ...is.degerler, surum });
  if (neden || (is.islem !== 'gun' && is.islem !== 'tamamla')) return neden;
  if (satirBul('gorev', secilen.kod)?.surum !== kayit.surum) return null;
  return is.islem === 'gun' ? 'Görevin günü zaten bu.' : 'Görev zaten tamamlanmış.';
}

/** Görevin bağlı olduğu kaydı devreder. Aynı kayda bağlı ikinci görevde kayıt yeniden geçmez. */
async function goreviDevret(is: Is, gorev: Satir): Promise<string | null> {
  const g = crmDeposu().gorevler.find((x) => x.kod === gorev.kod);
  const tur = g && g.kayit_turu !== 'talep' ? g.kayit_turu : null;
  const bagli = g && tur ? satirBul(tur, g.kayit_kodu) : undefined;
  if (!g || !tur || !bagli) return 'Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.';
  if (g.surum !== gorev.surum) {
    return 'Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.';
  }
  if (is.tasinan.some((x) => x.tur === tur && x.kod === g.kayit_kodu)) return null;
  if (bagli.sahip === is.degerler.sahip_kodu) return 'Görev zaten bu temsilcide.';
  const adres = `${LISTELER[tur]}/${g.kayit_kodu}`;
  const neden = await istegiYap('PATCH', adres, { ...is.degerler, surum: bagli.surum });
  if (!neden) is.tasinan.push({ tur, kod: g.kayit_kodu });
  return neden;
}

async function istegiYap(yontem: string, yol: string, govde: Alanlar): Promise<string | null> {
  const cevap = await yerel(yontem, yol, govde);
  if (cevap.ok) return null;
  if (cevap.status === 404) return 'Kayıt bulunamadı ya da bu kaydı göremiyorsunuz.';
  return ((await cevap.json()) as { mesaj: string }).mesaj;
}

async function ilerlet(b: Baglam, is: Is, adet: number): Promise<void> {
  const depo = crmDeposu();
  const bildirimler = [...depo.bildirimler];
  for (const secilen of is.secim.slice(is.islenen, is.islenen + adet)) {
    const neden = await birKayit(b, is, secilen);
    const kayit = satirBul(is.kayit_turu, secilen.kod);
    const ad = kayit && goruyorMu(b, is.kayit_turu, kayit) ? kayit.ad : null;
    if (neden) is.butunDegismeyenler.push({ kod: secilen.kod, ad, neden });
    else is.degisenler.push(secilen.kod);
    is.islenen += 1;
  }
  // Kayıt başına bildirim yazılmaz. Yeni temsilci bütün iş için tek bildirim alır.
  depo.bildirimler.splice(0, depo.bildirimler.length, ...bildirimler);
  is.durum = is.islenen < is.toplam ? 'suruyor' : 'bitti';
  if (is.durum === 'bitti' && is.degisenler.length > 0) sonucuBildir(b, is);
}

function sonucuBildir(b: Baglam, is: Is): void {
  const sayi = is.degisenler.length;
  const cumleler = {
    devret: `${sayi} ${is.kayit_turu === 'talep' ? 'destek talebini' : BELIRTME[is.kayit_turu]} topluca ${is.hedef} adlı sorumluya atadı.`,
    durum: `${sayi} adayın durumunu topluca “${is.hedef}” yaptı.`,
    asama: `${sayi} fırsatı topluca “${is.hedef}” aşamasına taşıdı.`,
    gun: `${sayi} görevin gününü topluca ${is.hedef} yaptı.`,
    tamamla: `${sayi} görevi topluca tamamladı.`,
  };
  denetimYaz(b, 'kayit-degisikligi', cumleler[is.islem]);
  if (is.islem !== 'devret') return;
  // Bildirim ilk kaydı açar. Görevin kendi sayfası yoktur, bağlı kaydı açılır.
  const ilk =
    is.kayit_turu === 'gorev' ? is.tasinan[0] : { tur: is.kayit_turu, kod: is.degisenler[0] ?? '' };
  if (!ilk) return;
  bildirimEkle(b, String(is.degerler.sahip_kodu), {
    tur: is.kayit_turu === 'talep' ? 'talep' : 'atama',
    cumle: `${b.oturum.kullanici.ad} size ${sayi} ${KAYIT_ADLARI[is.kayit_turu]} atadı.`,
    kayit_turu: ilk.tur,
    kayit_kodu: ilk.kod,
  });
}

function gorunum(is: Is): Islem {
  const sayilar = new Map<string, number>();
  for (const { neden } of is.butunDegismeyenler) sayilar.set(neden, (sayilar.get(neden) ?? 0) + 1);
  return {
    kod: is.kod,
    kayit_turu: is.kayit_turu,
    islem: is.islem,
    hedef: is.hedef,
    durum: is.durum,
    toplam: is.toplam,
    islenen: is.islenen,
    yapilan: is.degisenler.length,
    degismeyen: is.butunDegismeyenler.length,
    nedenler: [...sayilar]
      .map(([neden, sayi]) => ({ neden, sayi }))
      .sort((x, y) => y.sayi - x.sayi),
    degismeyenler: is.butunDegismeyenler.slice(0, 100),
  };
}

const listem = (b: Baglam): Sema<'CrmTopluIslemler'> => ({ islemler: islerim(b).map(gorunum) });

export const crmTopluIslemIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/toplu-islemler`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(listem(b));
  }),

  http.post(`${API}/crm/toplu-islemler`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = (await govdeOku(request)) ?? {};
    const tur =
      typeof govde.kayit_turu === 'string' && govde.kayit_turu in ISLEMLER
        ? (govde.kayit_turu as Tur)
        : null;
    const islem = String(govde.islem);
    if (!tur || !ISLEMLER[tur].includes(islem)) {
      return hata(400, 'islem-gecersiz', 'Bu kayıtlarda bu işlem yapılamaz.');
    }
    if (tur === 'firsat' && !izinler(b).firsat_yazabilir) return FIRSATI_OKUR();
    if ('kayitlar' in govde === 'suzgec' in govde) {
      return gecersiz('Kayıtları ya da listenin süzgecini gönderin.');
    }
    const degerler = nesne(govde.degerler);
    const hazir = tur === 'talep' ? await talepSorumlusu(degerler) : hazirla(b, islem, degerler);
    if (hazir instanceof HttpResponse) return hazir;
    const secim =
      'kayitlar' in govde ? isaretlenenler(govde.kayitlar) : await suzulenler(tur, govde);
    if (secim instanceof HttpResponse) return secim;
    if (islerim(b).some(suruyorMu)) {
      const mesaj = 'Önceki toplu işlem sürüyor. Bitince yeniden deneyin.';
      return hata(409, 'is-suruyor', mesaj);
    }
    const is: Is = {
      kod: `TPL-${String(Date.now())}`,
      sahip: anahtar(b),
      kayit_turu: tur,
      islem: islem as Islem['islem'],
      hedef: hazir.hedef,
      degerler: hazir.degerler,
      durum: 'sirada',
      toplam: secim.length,
      islenen: 0,
      yapilan: 0,
      degismeyen: 0,
      degismeyenler: [],
      secim,
      degisenler: [],
      tasinan: [],
      butunDegismeyenler: [],
    };
    const digerleri = isler().filter((i) => i.sahip !== is.sahip);
    bellek.set(crmDeposu(), [is, ...digerleri]);
    if (secim.length <= ISTEK_SINIRI) await ilerlet(b, is, secim.length);
    return yanit(gorunum(is), 201);
  }),

  http.get(`${API}/crm/toplu-islemler/:kod`, async ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const is = islerim(b).find((i) => i.kod === params.kod);
    if (!is) return HATALAR.kayitYok();
    if (suruyorMu(is)) await ilerlet(b, is, OBEK);
    return yanit(gorunum(is));
  }),

  http.post(`${API}/crm/toplu-islemler/:kod/kapat`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const is = islerim(b).find((i) => i.kod === params.kod);
    if (!is) return HATALAR.kayitYok();
    if (suruyorMu(is)) {
      const mesaj = 'İşlem sürüyor. Bitince sonucu kapatabilirsiniz.';
      return hata(409, 'is-suruyor', mesaj);
    }
    bellek.set(
      crmDeposu(),
      isler().filter((i) => i !== is),
    );
    return yanit(listem(b));
  }),
];
