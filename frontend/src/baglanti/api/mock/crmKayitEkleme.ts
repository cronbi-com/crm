/**
 * Formla yeni kişi ve yeni kurum ekleme, form önerileri ve yeni kaydın benzerlerini arama.
 * Kurallar backend'deki `crm/kayit_ekleme.py` ile aynıdır.
 * Kaydı açan işlevleri dosyadan içe aktarma da kullanır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  benzerKayitlar,
  bildirimEkle,
  crmDeposu,
  denetimYaz,
  govdeOku,
  hareketEkle,
  kayitAlanlariniDogrula,
  kisiAyrintisi,
  kurumAyrintisi,
  nesne,
  ozelDegerleriOku,
  sade,
  sonrakiKod,
  varsayilanSahip,
  yazanBaglami,
} from './crm';
import { degisenBenzerler } from './crmAdayDuzenle';
import { BOLGELER, bolgeOku } from './crmBolge';
import type { KisiKaydi, KurumKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, HATALAR, hata, yanit, type Baglam } from './yardimci';

type Alanlar = Record<string, unknown>;
type Benzer = Sema<'CrmMukerrerKaydi'>;
const metin = (deger: unknown) => (typeof deger === 'string' && deger ? deger : null);

export function kisiOlustur(b: Baglam, alanlar: Alanlar, sahip: string): KisiKaydi {
  const depo = crmDeposu();
  const kodlar = depo.kisiler.map((k) => k.kod);
  const yeni: KisiKaydi = {
    kod: sonrakiKod('KSI', kodlar),
    ad: String(alanlar.ad),
    unvan: metin(alanlar.unvan),
    kurum_kodu: metin(alanlar.kurum_kodu),
    telefon: metin(alanlar.telefon),
    eposta: metin(alanlar.eposta),
    sahip_kodu: sahip,
    ozel: ozelDegerleriOku('kisi', alanlar),
  };
  depo.kisiler.push(yeni);
  hareketEkle(b, 'kisi', yeni.kod, sahip, { tur: 'kayit' });
  return yeni;
}

export function kurumOlustur(b: Baglam, alanlar: Alanlar, sahip: string): KurumKaydi {
  const depo = crmDeposu();
  const kodlar = depo.kurumlar.map((k) => k.kod);
  const yeni: KurumKaydi = {
    kod: sonrakiKod('KRM', kodlar),
    ad: String(alanlar.ad),
    sektor: metin(alanlar.sektor) ?? 'Belirtilmedi',
    ...bolgeOku(alanlar),
    sehir: metin(alanlar.sehir) ?? 'Belirtilmedi',
    sahip_kodu: sahip,
    ozel: ozelDegerleriOku('kurum', alanlar),
  };
  depo.kurumlar.push(yeni);
  hareketEkle(b, 'kurum', yeni.kod, sahip, { tur: 'kayit' });
  return yeni;
}

const BENZERLER = {
  aday: benzerKayitlar,
  /** E-posta ve telefon yanında aynı kurumdaki aynı ad da benzerdir. */
  kisi(b: Baglam, alanlar: Alanlar): Benzer[] {
    const bulunan = benzerKayitlar(b, alanlar);
    const kodlar = new Set(bulunan.map((k) => k.kayit_kodu));
    const ad = sade(metin(alanlar.ad));
    const adaslar = crmDeposu().kisiler.filter(
      (k) =>
        ad !== '' &&
        gorebilir(b, k.sahip_kodu) &&
        !kodlar.has(k.kod) &&
        sade(k.ad) === ad &&
        k.kurum_kodu === metin(alanlar.kurum_kodu),
    );
    return [
      ...bulunan,
      ...adaslar.map((k): Benzer => ({
        kayit_turu: 'kisi',
        kayit_kodu: k.kod,
        ad: k.ad,
        aciklama: 'Kişiler listesinde kayıtlı.',
      })),
    ];
  },
  kurum(b: Baglam, alanlar: Alanlar): Benzer[] {
    const ad = sade(metin(alanlar.ad));
    return crmDeposu()
      .kurumlar.filter((k) => ad !== '' && gorebilir(b, k.sahip_kodu) && sade(k.ad) === ad)
      .map((k) => ({
        kayit_turu: 'kurum',
        kayit_kodu: k.kod,
        ad: k.ad,
        aciklama: `${k.sehir}, ${k.sektor}`,
      }));
  },
};

/** İzni, formu ve benzer kaydı denetler. Hata varsa yanıtı döner. */
async function hazirla(tur: 'kisi' | 'kurum', istek: Request) {
  const b = yazanBaglami();
  if (b instanceof HttpResponse) return b;
  const govde = await govdeOku(istek);
  const sonuc = kayitAlanlariniDogrula(b, tur, govde?.alanlar);
  if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
  const { alanlar } = sonuc;
  if (govde?.mukerrer_onayi !== true && BENZERLER[tur](b, alanlar).length > 0) {
    return hata(409, 'mukerrer', 'Benzer bir kayıt var. Önce o kaydı inceleyin.');
  }
  const sahip = b.ortakKodu ?? metin(alanlar.sahip_kodu) ?? varsayilanSahip(b);
  return { b, alanlar, sahip };
}

export const crmKayitEklemeIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/bolgeler`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(BOLGELER);
  }),

  http.post(`${API}/crm/kisiler`, async ({ request }) => {
    const istek = await hazirla('kisi', request);
    if (istek instanceof HttpResponse) return istek;
    const { b, alanlar, sahip } = istek;
    const yeni = kisiOlustur(b, alanlar, sahip);
    denetimYaz(b, 'kayit-ekleme', `“${yeni.ad}” adlı kişi kaydını ekledi.`, yeni);
    bildirimEkle(b, sahip, {
      tur: 'atama',
      cumle: `${b.oturum.kullanici.ad} “${yeni.ad}” adlı kişiyi sizin adınıza kaydetti.`,
      kayit_turu: 'kisi',
      kayit_kodu: yeni.kod,
    });
    return yanit(kisiAyrintisi(b, yeni), 201);
  }),

  http.post(`${API}/crm/kurumlar`, async ({ request }) => {
    const istek = await hazirla('kurum', request);
    if (istek instanceof HttpResponse) return istek;
    const { b, alanlar, sahip } = istek;
    const yeni = kurumOlustur(b, alanlar, sahip);
    denetimYaz(b, 'kayit-ekleme', `“${yeni.ad}” adlı kurum kaydını ekledi.`, yeni);
    bildirimEkle(b, sahip, {
      tur: 'atama',
      cumle: `${b.oturum.kullanici.ad} “${yeni.ad}” adlı kurumu sizin adınıza kaydetti.`,
      kayit_turu: 'kurum',
      kayit_kodu: yeni.kod,
    });
    return yanit(kurumAyrintisi(b, yeni), 201);
  }),

  http.post(`${API}/crm/mukerrer-denetimi`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const tur = govde?.kayit_turu ?? 'aday';
    if (tur !== 'aday' && tur !== 'kisi' && tur !== 'kurum') {
      return hata(400, 'tur-gecersiz', 'Kayıt türü aday, kisi ya da kurum olmalı.');
    }
    const alanlar = nesne(govde?.alanlar);
    const kod = govde?.aday_kodu;
    const aday = kod === undefined ? null : crmDeposu().adaylar.find((a) => a.kod === kod);
    // Düzenlenen adayda yalnız değişen telefon ve e-posta aranır.
    if (kod !== undefined && (!aday || !gorebilir(b, aday.sahip_kodu))) return HATALAR.kayitYok();
    return yanit({
      eslesmeler: aday ? degisenBenzerler(b, aday, alanlar) : BENZERLER[tur](b, alanlar),
    } satisfies Sema<'CrmMukerrerYaniti'>);
  }),
];
