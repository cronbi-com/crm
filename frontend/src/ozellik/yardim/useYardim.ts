import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, ApiHatasi, sorguAnahtari, type Sema } from '@/baglanti/api';
import { hakedisGorurMu, useOturum, yonetimRoluMu } from '@/baglanti/oturum';

/** Ekranın gösterdiği üç konu, sırayla. Kişiyi ve adresi backend verir. Burada adres yoktur. */
const KONULAR = ['muhasebe', 'operasyon', 'sahip'] as const;
type Konu = (typeof KONULAR)[number];

/** Cevabı "Ödemelerim", "Belgelerim" ya da "Profilim" sayfasında olan sorular. */
const ORTAK_SORULARI: ReadonlySet<string> = new Set(['odeme', 'fatura', 'bilgi']);

export interface YardimKisisi {
  kimlik: Konu;
  konu: string;
  aciklama: string;
  eylemEtiketi: string;
  /** Backend'in cümlesi. Konuya kimin baktığını ya da adresin girilmediğini söyler. */
  cumle: string;
  /** Adres girilmediyse boştur. O zaman bağlantı çizilmez. */
  eposta: string | null;
  /** `mailto:` bağlantısı. Adres yoksa boştur. */
  baglanti: string | null;
  adresMetni: string | null;
  /** Ekranın tek ana eylemi mi? Adresi olan ilk kişidir. */
  ana: boolean;
}

export interface YardimSorusu {
  kimlik: string;
  /** Görünür numara, örneğin "1.". */
  numara: string;
  soru: string;
  cevap: string;
  baglanti?: { yol: string; etiket: string };
}

export interface YardimModeli {
  cevap: { ana: string; ek: string };
  kisilerBasligi: string;
  /** Kişiler backend'den gelir. Gelene kadar liste boştur. */
  kisiDurumu: 'yukleniyor' | 'hata' | 'hazir';
  /** Backend'in hata cümlesi. Cümle yoksa boştur. */
  kisiHatasi: string | null;
  kisileriYenidenIste: () => void;
  kisiler: YardimKisisi[];
  sorularBasligi: string;
  sorular: YardimSorusu[];
}

/**
 * Yardım ekranının görünüm modeli.
 * Sorular sabit metindir. Ortağın kendi sayfalarını anlatan sorular yönetim ekibine gösterilmez,
 * çünkü ekip o sayfaları açamaz. İletişim kişileri backend'den gelir:
 * `GET /yardim/kisiler`. Kişiler projeye özeldir. Bu dosyada adres ve kişi adı yoktur.
 */
export function useYardim(): YardimModeli {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const personel = oturum !== null && yonetimRoluMu(oturum.aktifRol);
  const sorgu = useQuery({
    queryKey: sorguAnahtari.yardimKisileri(),
    queryFn: async ({ signal }): Promise<Sema<'YardimKisileri'>> => {
      const { data } = await api.GET('/yardim/kisiler', { signal });
      if (!data) throw new Error('Yanıt boş geldi.');
      return data;
    },
  });

  /** Konunun sabit metinleri. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function konuMetinleri(konu: Konu) {
    switch (konu) {
      case 'muhasebe':
        return {
          konu: t('yardim:kisiler.muhasebe.konu'),
          aciklama: t('yardim:kisiler.muhasebe.aciklama'),
          eylemEtiketi: t('yardim:kisiler.muhasebe.eylem'),
        };
      case 'operasyon':
        return {
          konu: t('yardim:kisiler.operasyon.konu'),
          aciklama: t('yardim:kisiler.operasyon.aciklama'),
          eylemEtiketi: t('yardim:kisiler.operasyon.eylem'),
        };
      case 'sahip':
        return {
          konu: t('yardim:kisiler.sahip.konu'),
          aciklama: t('yardim:kisiler.sahip.aciklama'),
          eylemEtiketi: t('yardim:kisiler.sahip.eylem'),
        };
    }
  }

  // Backend'in sırası korunur. Tanınmayan konu atlanır. Adres yalnız `ayarli` doğruysa kullanılır.
  const gelenler = (sorgu.data?.kisiler ?? []).flatMap((kisi) => {
    const kimlik = KONULAR.find((konu) => konu === kisi.rol);
    if (!kimlik) return [];
    const eposta = kisi.ayarli && kisi.eposta ? kisi.eposta : null;
    return [{ kimlik, cumle: kisi.cumle, eposta }];
  });
  // Ekranda tek ana eylem olur. Ana eylem, adresi girilmiş ilk kişinin düğmesidir.
  const anaKisi = gelenler.find((kisi) => kisi.eposta !== null)?.kimlik;
  const kisiler: YardimKisisi[] = gelenler.map(({ kimlik, cumle, eposta }) => ({
    kimlik,
    ...konuMetinleri(kimlik),
    cumle,
    eposta,
    baglanti: eposta ? `mailto:${eposta}` : null,
    adresMetni: eposta ? t('yardim:kisiler.adres', { eposta }) : null,
    ana: kimlik === anaKisi,
  }));

  const sorular: Omit<YardimSorusu, 'numara'>[] = [
    {
      kimlik: 'odeme',
      soru: t('yardim:sss.odeme.soru'),
      cevap: t('yardim:sss.odeme.cevap'),
      baglanti: { yol: '/odemeler', etiket: t('yardim:sss.odeme.baglanti') },
    },
    {
      kimlik: 'fatura',
      soru: t('yardim:sss.fatura.soru'),
      cevap: t('yardim:sss.fatura.cevap'),
      baglanti: { yol: '/belgeler', etiket: t('yardim:sss.fatura.baglanti') },
    },
    {
      kimlik: 'tutar',
      soru: t('yardim:sss.tutar.soru'),
      cevap: t('yardim:sss.tutar.cevap'),
      baglanti: { yol: '/hakedis', etiket: t('yardim:sss.tutar.baglanti') },
    },
    {
      kimlik: 'bilgi',
      soru: t('yardim:sss.bilgi.soru'),
      cevap: t('yardim:sss.bilgi.cevap'),
      baglanti: { yol: '/profil', etiket: t('yardim:sss.bilgi.baglanti') },
    },
    { kimlik: 'stopaj', soru: t('yardim:sss.stopaj.soru'), cevap: t('yardim:sss.stopaj.cevap') },
    { kimlik: 'kdv', soru: t('yardim:sss.kdv.soru'), cevap: t('yardim:sss.kdv.cevap') },
    {
      kimlik: 'ornekVeri',
      soru: t('yardim:sss.ornekVeri.soru'),
      cevap: t('yardim:sss.ornekVeri.cevap'),
    },
  ];

  // Öteki sorular kazanç ve ödeme sayfalarını anlatır. Hakedişi göremeyen rolde bu sayfalar yoktur.
  const gorunenSorular =
    oturum && !hakedisGorurMu(oturum.aktifRol)
      ? sorular.filter((soru) => soru.kimlik === 'ornekVeri')
      : sorular;

  return {
    cevap: { ana: t('yardim:cevap.ana'), ek: t('yardim:cevap.ek') },
    kisilerBasligi: t('yardim:kisiler.baslik'),
    kisiDurumu: sorgu.data ? 'hazir' : sorgu.isPending ? 'yukleniyor' : 'hata',
    kisiHatasi: sorgu.error instanceof ApiHatasi ? sorgu.error.message : null,
    kisileriYenidenIste: () => void sorgu.refetch(),
    kisiler,
    sorularBasligi: t('yardim:sss.baslik'),
    sorular: gorunenSorular
      .filter((soru) => !personel || !ORTAK_SORULARI.has(soru.kimlik))
      .map((soru, sira) => ({ ...soru, numara: `${sira + 1}.` })),
  };
}
