import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayMetni, tutarMetni } from './bicim';
import { gorunenTalepler, vergiDokumu, vergiProfiliBul, yuklenenBelgeler } from './odemeler';
import type { Proje, Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';
import { izinli, izinsiz } from './eylemler';

type BelgeTuru = Sema<'BelgeTuru'>;

const BELGE_ADLARI: Record<BelgeTuru, string> = {
  fatura: 'fatura',
  serbest_meslek_makbuzu: 'serbest meslek makbuzu',
  gider_pusulasi: 'gider pusulası',
  bordro: 'bordro',
  yok: 'belge',
};

/** Belgenin kesileceği şirket. Bilgiler örnektir. */
const ALICILAR: Record<Proje, Sema<'Belge'>['alici']> = {
  istoc: {
    unvan: 'iStoc Örnek Teknoloji Anonim Şirketi',
    vergi_dairesi: 'Örnek Vergi Dairesi',
    vergi_no: 'ORNEK-0000000001',
    adres: 'Örnek Mahallesi, Örnek Caddesi No: 1, İstanbul',
  },
  segika: {
    unvan: 'Segika Örnek Yazılım Anonim Şirketi',
    vergi_dairesi: 'Örnek Vergi Dairesi',
    vergi_no: 'ORNEK-0000000002',
    adres: 'Örnek Mahallesi, Örnek Sokağı No: 2, Ankara',
  },
  canli: {
    unvan: 'Canlı Deneme Örnek Anonim Şirketi',
    vergi_dairesi: 'Örnek Vergi Dairesi',
    vergi_no: 'ORNEK-0000000003',
    adres: 'Örnek Mahallesi, Örnek Bulvarı No: 3, İzmir',
  },
};

/** En büyük dosya: 5 MB. */
export const EN_BUYUK_DOSYA = 5 * 1024 * 1024;
const IZINLI_TURLER = ['application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png'];
const IZINLI_UZANTILAR = /\.(pdf|xml|jpe?g|png)$/i;

function yuzdeMetni(oran: number): string {
  return `%${Math.round(oran * 10000) / 100}`;
}

/** Belgeyi kesmenin adımları. Gerçek sunucu bu adımları vergi profilinden üretir. */
function adimlar(tur: BelgeTuru, ay: string, fatura: Sema<'Belge'>['fatura'], unvan: string) {
  const hizmet = `“${ayMetni(ay)} satış ortaklığı hakedişi”`;
  const kdv =
    fatura.kdv_orani === null
      ? 'Bu belgede KDV yok. KDV alanını boş bırakın.'
      : `KDV oranını ${yuzdeMetni(fatura.kdv_orani)} seçin.`;
  if (tur === 'gider_pusulasi') {
    return [
      'Gider pusulasını şirket sizin adınıza düzenler.',
      `Belgede ${tutarMetni(fatura.kdv_haric)} yazdığını kontrol edin.`,
      'Belgeyi imzalayın.',
      'İmzalı belgenin fotoğrafını ya da PDF dosyasını yükleyin.',
    ];
  }
  const ilk =
    tur === 'serbest_meslek_makbuzu'
      ? 'e-SMM programınızda yeni bir serbest meslek makbuzu açın.'
      : 'Fatura programınızda yeni bir fatura açın.';
  const stopaj =
    fatura.stopaj_orani === null
      ? ['Stopaj oranını muhasebe ekibine sorun.']
      : fatura.stopaj_orani > 0
        ? [`Stopaj oranını ${yuzdeMetni(fatura.stopaj_orani)} seçin.`]
        : [];
  return [
    ilk,
    `Alıcı olarak ${unvan} yazın.`,
    `Hizmet adına ${hizmet} yazın.`,
    `KDV hariç tutara ${tutarMetni(fatura.kdv_haric)} yazın.`,
    kdv,
    ...stopaj,
    `Belgeyi kesin ve dosyasını kaydedin.`,
    'Dosyayı bu sayfaya yükleyin.',
  ];
}

/** Belgenin yapay zekâ eylemleri. Taslağı yalnız belgenin sahibi ister. */
function belgeEylemleri(b: Baglam, ortakKodu: string, durum: Sema<'Belge'>['durum']) {
  let taslak = izinli('taslak', true);
  if (b.ortakKodu !== ortakKodu) {
    taslak = izinsiz('taslak', 'Belgeyi yalnız belgenin sahibi hazırlar.');
  } else if (durum !== 'kesilmeli') {
    taslak = izinsiz('taslak', 'Belge geldi. Yeni taslak gerekmez.');
  }
  return [izinli('acikla'), izinli('sor'), izinli('rapor'), taslak];
}

/** Kullanıcının görebildiği belgeler. Açıklama ucu da bu listeyi okur. */
export function belgeler(b: Baglam): Sema<'Belge'>[] {
  const liste: Sema<'Belge'>[] = [];
  for (const talep of gorunenTalepler(b)) {
    if (talep.belge_durumu === 'gerekmiyor') continue;
    const tur = vergiProfiliBul(talep.ortak_kodu)?.belge_turu ?? 'fatura';
    if (tur === 'yok' || tur === 'bordro') continue;
    const dokum = vergiDokumu(talep);
    const fatura: Sema<'Belge'>['fatura'] = {
      kdv_haric: talep.tutar,
      kdv_orani: dokum?.kdv_orani ?? null,
      kdv: dokum?.kdv ?? null,
      toplam: Math.round((talep.tutar + (dokum?.kdv ?? 0)) * 100) / 100,
      stopaj_orani: dokum?.stopaj_orani ?? null,
      stopaj: dokum?.stopaj ?? null,
    };
    const alici = ALICILAR[b.proje];
    const kesilmeli = talep.belge_durumu === 'bekleniyor';
    const durum: Sema<'Belge'>['durum'] = kesilmeli
      ? 'kesilmeli'
      : talep.durum === 'odendi'
        ? 'onaylandi'
        : 'yuklendi';
    const aciklama =
      durum === 'kesilmeli'
        ? `${ayMetni(talep.ay)} için ${tutarMetni(fatura.toplam)} tutarında ${BELGE_ADLARI[tur]} kesin.`
        : durum === 'yuklendi'
          ? 'Belgenizi aldık. Muhasebe belgeyi ödemeyle eşleştiriyor.'
          : 'Belgeniz ödemeyle eşleşti.';
    liste.push({
      no: `BL-${talep.no.slice(3)}`,
      odeme_talebi_no: talep.no,
      ortak_kodu: talep.ortak_kodu,
      ortak_adi: talep.ortak_adi,
      tur,
      ay: talep.ay,
      tutar: talep.tutar,
      durum,
      son_tarih: talep.odeme_tarihi,
      aciklama,
      adimlar: adimlar(tur, talep.ay, fatura, alici.unvan),
      fatura,
      alici,
      dosya: yuklenenBelgeler.get(talep.no) ?? null,
      eylemler: belgeEylemleri(b, talep.ortak_kodu, durum),
    });
  }
  return liste;
}

function ortakBelgeTuru(b: Baglam): BelgeTuru | null {
  if (!b.ortakKodu) return null;
  return vergiProfiliBul(b.ortakKodu)?.belge_turu ?? 'fatura';
}

export const belgelerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/belgeler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit({
      belgeler: belgeler(b),
      ortak_belge_turu: ortakBelgeTuru(b),
    } satisfies Sema<'BelgeListesi'>);
  }),

  http.post(`${API}/belgeler`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!b.ortakKodu) {
      return hata(403, 'yetki-yok', 'Belgeyi yalnız belgenin sahibi yükleyebilir.');
    }
    const form = await request.formData().catch(() => null);
    const belgeNo = form?.get('belge_no');
    const dosya = form?.get('dosya');
    if (typeof belgeNo !== 'string' || belgeNo === '') {
      return hata(400, 'belge-no-eksik', 'Hangi belgeyi yüklediğinizi seçin.');
    }
    const belge = belgeler(b).find((x) => x.no === belgeNo);
    if (!belge) return HATALAR.kayitYok();
    if (belge.ortak_kodu !== b.ortakKodu) {
      return hata(403, 'yetki-yok', 'Belgeyi yalnız belgenin sahibi yükleyebilir.');
    }
    if (belge.durum === 'onaylandi') {
      return hata(409, 'belge-onayli', 'Bu belge ödemeyle eşleşti. Yeni dosya yükleyemezsiniz.');
    }
    if (!(dosya instanceof File) || dosya.size === 0) {
      return hata(400, 'dosya-yok', 'Yüklemek için bir dosya seçin.');
    }
    if (!IZINLI_TURLER.includes(dosya.type) && !IZINLI_UZANTILAR.test(dosya.name)) {
      return hata(400, 'dosya-turu', 'Dosya PDF, XML, JPG ya da PNG olmalı.');
    }
    if (dosya.size > EN_BUYUK_DOSYA) {
      return hata(400, 'dosya-buyuk', 'Dosya en çok 5 MB olmalı.');
    }
    // Örnek API dosyanın içeriğini saklamaz. Yalnız bilgisini tutar.
    yuklenenBelgeler.set(belge.odeme_talebi_no, {
      ad: dosya.name,
      tur: dosya.type || 'application/octet-stream',
      boyut: dosya.size,
      yuklenme_tarihi: meta.bugun,
    });
    const yeni = belgeler(b).find((x) => x.no === belgeNo);
    return yeni ? yanit(yeni satisfies Sema<'Belge'>) : HATALAR.kayitYok();
  }),
];
