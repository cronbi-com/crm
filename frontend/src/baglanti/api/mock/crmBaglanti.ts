/**
 * Hesap bağlantıları: Gmail, Outlook, Google Takvim ve Microsoft Takvim.
 *
 * Örnek API sunucu gibi davranır:
 * - Bağlantı kullanıcıya özeldir. Her kullanıcı yalnız kendi bağlantısını görür, bağlar ve kaldırır.
 * - Yönetici bağlantıyı sunucuda kurmadıysa durum "kurulmadı" olur ve bağlantı başlamaz.
 * - Başlatma ucu sağlayıcının yetki sayfasının adresini döner. Ön yüz parola ve belirteç görmez.
 * - Posta kutusu bağlanınca müşterinin e-postaları kaydın geçmişine düşer.
 * - Görev, sorumlusunun bağlı takvimine yazılır. Bu bilgi görevin `takvimde` alanındadır.
 *
 * Gerçek hesaba bağlanılmaz. Yetki sayfasının yerinde uygulamanın içindeki örnek onay sayfası
 * açılır. O sayfa `ornekBaglantiyiOnayla` işlevini çağırır. Bu işlev sözleşmede yoktur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import { crmDeposu, izinler, kullaniciKimligi, sonrakiKod, yazanBilgisi } from './crm';
import {
  BAGLANTI_SIRASI,
  BAGLANTI_TURLERI,
  ORNEK_ILETILER,
  type BaglantiKaydi,
  type BaglantiTuru,
} from './crmBaglantiVeri';
import type { HareketKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const BUGUN = meta.bugun;
/** Uygulamanın içindeki örnek onay sayfası. Gerçek sunucuda burada sağlayıcının sayfası açılır. */
export const ORNEK_ONAY_YOLU = '/crm/ayarlar/baglantilar/ornek-onay';
/** Sunucunun dönüş yolu. Tek eğik çizgiyle başlar ve ters eğik çizgi taşımaz. */
const DONUS_DESENI = /^\/(?![/\\])[^\\]*$/;
const DONUS_EN_UZUN = 200;

const KURULMADI = 'Yöneticiniz bu bağlantıyı henüz kurmadı.';
/** Kişi bağlantısı takvim bağlantısının ayarıyla kurulur. */
const KISI_KAYNAGI: Partial<Record<BaglantiTuru, BaglantiTuru>> = {
  'google-kisiler': 'google-takvim',
  'microsoft-kisiler': 'microsoft-takvim',
};
const calismiyor = (ad: string) => `${ad} bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.`;
const bagliDegil = (ad: string) => `${ad} hesabınız bağlı değil.`;

function turOku(deger: unknown): BaglantiTuru | null {
  return BAGLANTI_SIRASI.find((tur) => tur === deger) ?? null;
}

function kayitBul(b: Baglam, tur: BaglantiTuru): BaglantiKaydi | undefined {
  const kullanici = kullaniciKimligi(b);
  return crmDeposu().baglantilar.find((x) => x.kullanici === kullanici && x.tur === tur);
}

/** "2026-11-18T09:30:00+03:00" zamanını gün adıyla ve saatiyle yazar. */
function esitlemeCumlesi(zaman: string): string {
  const [gun = '', saat = ''] = zaman.split('T');
  return `Son eşitleme ${haftaGunluTarih(gun)} günü saat ${saat.slice(0, 5).replace(':', '.')} idi.`;
}

/** Örnek saat. Gerçek sunucu kendi saatini yazar. Her eşitleme bir dakika ilerler. */
function simdi(): string {
  const depo = crmDeposu();
  const sira = depo.baglantilar.filter((x) => x.son_esitleme?.startsWith(BUGUN)).length;
  const dakika = 30 + sira + depo.hareketler.filter((h) => h.posta !== undefined).length;
  const saat = String(9 + Math.floor(dakika / 60)).padStart(2, '0');
  return `${BUGUN}T${saat}:${String(dakika % 60).padStart(2, '0')}:00+03:00`;
}

function satir(b: Baglam, tur: BaglantiTuru): Sema<'CrmBaglanti'> {
  const { ad, is } = BAGLANTI_TURLERI[tur];
  const bos = { tur, ad, is, adres: null, son_esitleme: null, esitleme_cumlesi: null };
  if (!crmDeposu().baglantiKurulumu[tur]) return { ...bos, durum: 'kurulmadi', cumle: KURULMADI };
  const kayit = kayitBul(b, tur);
  if (!kayit) return { ...bos, durum: 'bagli-degil', cumle: bagliDegil(ad) };
  return {
    tur,
    ad,
    is,
    durum: kayit.durum,
    cumle: kayit.durum === 'bagli' ? `${ad} hesabınız bağlı.` : calismiyor(ad),
    adres: kayit.adres,
    son_esitleme: kayit.son_esitleme,
    esitleme_cumlesi: kayit.son_esitleme ? esitlemeCumlesi(kayit.son_esitleme) : null,
  };
}

function listeYaniti(b: Baglam): Sema<'CrmBaglantiListesi'> {
  const baglantilar = BAGLANTI_SIRASI.map((tur) => satir(b, tur));
  const bagli = baglantilar.filter((x) => x.durum === 'bagli').length;
  const kurulum = crmDeposu().baglantiKurulumu;
  return {
    baglantilar,
    cumle: bagli === 0 ? 'Henüz bağlı hesabınız yok.' : `${bagli} hesabınız bağlı.`,
    // Kurulum durumunu yalnız ayarları yönetebilen kullanıcı görür.
    kurulum: izinler(b).ayar_yonetebilir
      ? BAGLANTI_SIRASI.map((tur) => {
          const { ad } = BAGLANTI_TURLERI[tur];
          const kaynak = KISI_KAYNAGI[tur];
          // Örnek API'de sahip aynı zamanda sistem yöneticisidir.
          const takvimleKurulur = !kurulum[tur] && kaynak !== undefined && kurulum[kaynak];
          return {
            tur,
            ad,
            kuruldu: kurulum[tur],
            cumle: kurulum[tur]
              ? `${ad} bağlantısı kuruldu. Kullanıcılar hesabını bağlayabilir.`
              : takvimleKurulur
                ? `${ad} bağlantısı kurulmadı. Takvimin ayarıyla tek düğmeyle kurabilirsiniz.`
                : `${ad} bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın.`,
            takvimle_kurulur: takvimleKurulur,
            donus_adresi: kurulum[tur] ? `https://crm.ornek.test/donus/crm-${tur}` : null,
          };
        })
      : [],
  };
}

/** E-postanın düşeceği kayıtlar: kullanıcının gördüğü ilk aday ve ilk fırsat. */
function postaHedefleri(b: Baglam) {
  const depo = crmDeposu();
  const aday = depo.adaylar
    .filter((a) => gorebilir(b, a.sahip_kodu) && a.eposta)
    .sort((x, y) => x.kod.localeCompare(y.kod))[0];
  const firsat = depo.firsatlar
    .filter((f) => gorebilir(b, f.sahip_kodu))
    .sort((x, y) => x.kod.localeCompare(y.kod))
    .map((f) => ({ f, kisi: depo.kisiler.find((k) => k.kod === f.kisi_kodu) }))
    .find(({ kisi }) => kisi?.eposta);
  return {
    aday: aday
      ? {
          tur: 'aday' as const,
          kod: aday.kod,
          sahip: aday.sahip_kodu,
          musteri: `${aday.ad} (${aday.eposta ?? ''})`,
        }
      : null,
    firsat: firsat?.kisi
      ? {
          tur: 'firsat' as const,
          kod: firsat.f.kod,
          sahip: firsat.f.sahip_kodu,
          musteri: `${firsat.kisi.ad} (${firsat.kisi.eposta ?? ''})`,
        }
      : null,
  };
}

type Hedef = NonNullable<ReturnType<typeof postaHedefleri>['aday' | 'firsat']>;

/**
 * Örnek iletiyi kaydın geçmişine yazar. Aynı ileti ikinci kez yazılmaz.
 * Gelen iletide olayı yapan kaydın satış temsilcisi sayılır. Gerçek sunucu da böyle yazar.
 */
function iletiYaz(b: Baglam, kayit: BaglantiKaydi, hedef: Hedef, sira: number): void {
  const ileti = ORNEK_ILETILER[sira];
  if (!ileti) return;
  const depo = crmDeposu();
  const ek = `${ileti.yon === 'gelen' ? 'yanit' : 'giden'}:ornek-${kayit.tur}-${sira}`;
  const var_ = depo.hareketler.some(
    (h) => h.kayit_turu === hedef.tur && h.kayit_kodu === hedef.kod && h.ek === ek,
  );
  if (var_) return;
  const yeni: HareketKaydi = {
    kod: sonrakiKod(
      'HRK',
      depo.hareketler.map((h) => h.kod),
    ),
    kayit_turu: hedef.tur,
    kayit_kodu: hedef.kod,
    tur: 'eposta',
    yapan_kodu: ileti.yon === 'gelen' ? hedef.sahip : (b.ortakKodu ?? hedef.sahip),
    ...(ileti.yon === 'giden' ? yazanBilgisi(b) : {}),
    ek,
    ozet: ileti.konu,
    posta: {
      yon: ileti.yon,
      kutu: kayit.tur,
      gonderen: ileti.yon === 'gelen' ? hedef.musteri : `${b.oturum.kullanici.ad} (${kayit.adres})`,
      konu: ileti.konu,
      alinti: ileti.alinti,
    },
    tarih: BUGUN,
  };
  depo.hareketler.push(yeni);
}

/** Posta kutusunu çeker. `ilk` doğruysa ilk iki ileti, değilse sıradaki ileti gelir. */
function postayiCek(b: Baglam, kayit: BaglantiKaydi, ilk: boolean): void {
  const { aday, firsat } = postaHedefleri(b);
  if (ilk) {
    for (const hedef of [aday, firsat]) {
      if (!hedef) continue;
      iletiYaz(b, kayit, hedef, 0);
      iletiYaz(b, kayit, hedef, 1);
    }
  } else if (firsat) {
    iletiYaz(b, kayit, firsat, 2);
  }
}

/**
 * Örnek onay sayfasının işlevi. Gerçek sunucuda bu adımı sağlayıcının yetki sayfası yapar.
 * Yalnız başlatılmış bağlantıyı bağlar. Bağlandıysa `true` döner. Bu işlev sözleşmede yoktur.
 */
export function ornekBaglantiyiOnayla(turAdi: string): boolean {
  const b = baglamAl();
  const tur = turOku(turAdi);
  if (b instanceof HttpResponse || tur === null) return false;
  const depo = crmDeposu();
  const anahtar = `${kullaniciKimligi(b)}|${tur}`;
  if (!depo.bekleyenBaglantilar.delete(anahtar) || !depo.baglantiKurulumu[tur]) return false;
  const eski = kayitBul(b, tur);
  const kayit: BaglantiKaydi = eski ?? {
    kullanici: kullaniciKimligi(b),
    tur,
    durum: 'bagli',
    adres: b.oturum.kullanici.eposta,
    son_esitleme: null,
  };
  if (!eski) depo.baglantilar.push(kayit);
  kayit.durum = 'bagli';
  if (BAGLANTI_TURLERI[tur].is === 'posta') postayiCek(b, kayit, true);
  kayit.son_esitleme = simdi();
  return true;
}

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

const TAKVIM_KOKU =
  'https://crm.ornek.test/api/method/sales_partner_core.rest.yonlendir?yol=takvim-aboneligi/';

/** Örnek telefon takvimi. Adres gerçek değildir, hiçbir takvim uygulaması bu adresi okuyamaz. */
function telefonTakvimi(b: Baglam): Sema<'CrmTelefonTakvimi'> {
  const sira = crmDeposu().telefonTakvimleri.get(kullaniciKimligi(b));
  if (sira === undefined) {
    return {
      acik: false,
      adres: null,
      telefon_adresi: null,
      google_adresi: null,
      outlook_adresi: null,
      internetten_ulasilir: true,
      cumle: 'Telefon takviminiz henüz açık değil.',
      son_okuma_cumlesi: null,
    };
  }
  const adres = `${TAKVIM_KOKU}ornek-adres-${sira}.ics`;
  const telefon = adres.replace('https://', 'webcal://');
  return {
    acik: true,
    adres,
    telefon_adresi: telefon,
    google_adresi: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(telefon)}`,
    outlook_adresi: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(adres)}&name=CRM%20g%C3%B6revleri`,
    internetten_ulasilir: true,
    cumle: 'Takvim adresiniz hazır. Henüz hiçbir takvim bu adresi okumadı.',
    son_okuma_cumlesi: null,
  };
}

export const crmBaglantiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/telefon-takvimi`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(telefonTakvimi(b));
  }),

  http.post(`${API}/crm/telefon-takvimi`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const takvimler = crmDeposu().telefonTakvimleri;
    const kisi = kullaniciKimligi(b);
    if (!takvimler.has(kisi)) takvimler.set(kisi, 1);
    return yanit(telefonTakvimi(b));
  }),

  http.post(`${API}/crm/telefon-takvimi/yenile`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const takvimler = crmDeposu().telefonTakvimleri;
    const kisi = kullaniciKimligi(b);
    const sira = takvimler.get(kisi);
    if (sira === undefined) return HATALAR.kayitYok();
    takvimler.set(kisi, sira + 1);
    return yanit(telefonTakvimi(b));
  }),

  http.delete(`${API}/crm/telefon-takvimi`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    crmDeposu().telefonTakvimleri.delete(kullaniciKimligi(b));
    return yanit(telefonTakvimi(b));
  }),

  http.get(`${API}/crm/baglantilar`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(listeYaniti(b));
  }),

  http.post(`${API}/crm/baglantilar/:tur/baslat`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = turOku(params.tur);
    if (tur === null) return HATALAR.kayitYok();
    const depo = crmDeposu();
    if (!depo.baglantiKurulumu[tur]) return hata(409, 'baglanti-kurulmadi', KURULMADI);
    const donus = (await govdeOku(request)).donus_yolu;
    const gecerli =
      donus === undefined ||
      (typeof donus === 'string' && donus.length <= DONUS_EN_UZUN && DONUS_DESENI.test(donus));
    if (!gecerli) return hata(400, 'donus-gecersiz', 'Dönüş yolu bu sitenin içinde olmalı.');
    depo.bekleyenBaglantilar.add(`${kullaniciKimligi(b)}|${tur}`);
    return yanit({
      tur,
      adres: `${ORNEK_ONAY_YOLU}?tur=${tur}`,
    } satisfies Sema<'CrmBaglantiBaslatma'>);
  }),

  http.delete(`${API}/crm/baglantilar/:tur`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = turOku(params.tur);
    if (tur === null) return HATALAR.kayitYok();
    const depo = crmDeposu();
    const kayit = kayitBul(b, tur);
    // Bağlantı yoksa uç yine başarılı döner. Eski e-postalar kayıtların geçmişinde kalır.
    if (kayit) depo.baglantilar.splice(depo.baglantilar.indexOf(kayit), 1);
    depo.bekleyenBaglantilar.delete(`${kullaniciKimligi(b)}|${tur}`);
    return yanit(satir(b, tur));
  }),

  http.post(`${API}/crm/baglantilar/:tur/esitle`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = turOku(params.tur);
    if (tur === null) return HATALAR.kayitYok();
    const { ad, is } = BAGLANTI_TURLERI[tur];
    const kayit = crmDeposu().baglantiKurulumu[tur] ? kayitBul(b, tur) : undefined;
    if (!kayit) return hata(409, 'baglanti-yok', bagliDegil(ad));
    if (kayit.durum === 'hata') return hata(409, 'baglanti-hatali', calismiyor(ad));
    // Gerçek sunucu işi sıraya koyar ve hemen döner. Örnek API işi hemen yapar.
    if (is === 'posta') postayiCek(b, kayit, false);
    kayit.son_esitleme = simdi();
    return yanit(satir(b, tur), 202);
  }),

  http.post(`${API}/crm/baglantilar/:tur/kur`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const tur = turOku(params.tur);
    const kaynak = tur ? KISI_KAYNAGI[tur] : undefined;
    if (tur === null || kaynak === undefined) return HATALAR.kayitYok();
    if (!izinler(b).ayar_yonetebilir)
      return hata(403, 'yetki-yok', 'Bu kurulumu yalnız sistem yöneticisi yapabilir.');
    const kurulum = crmDeposu().baglantiKurulumu;
    if (!kurulum[tur] && !kurulum[kaynak])
      return hata(
        409,
        'baglanti-kurulmadi',
        `Önce ${BAGLANTI_TURLERI[kaynak].ad} bağlantısını kurun.`,
      );
    kurulum[tur] = true;
    return yanit(listeYaniti(b), 201);
  }),
];
