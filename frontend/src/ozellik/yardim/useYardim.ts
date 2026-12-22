import { useTranslation } from 'react-i18next';

/**
 * ÖRNEK iletişim adresleri. Örnek kullanıcıların adresleridir.
 * Gerçek adresler ileride sunucudan ya da yapılandırmadan gelmelidir.
 */
const ORNEK_EPOSTALAR = {
  muhasebe: 'muhasebe@ornek.test',
  operasyon: 'operasyon@ornek.test',
  sahip: 'murat@ornek.test',
} as const;

export interface YardimKisisi {
  kimlik: keyof typeof ORNEK_EPOSTALAR;
  konu: string;
  aciklama: string;
  eylemEtiketi: string;
  eposta: string;
  /** `mailto:` bağlantısı. */
  baglanti: string;
  adresMetni: string;
  /** Ekranın tek ana eylemi mi? */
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
  ornekNotu: string;
  ornekAciklama: string;
  kisiler: YardimKisisi[];
  sorularBasligi: string;
  sorular: YardimSorusu[];
}

/**
 * Yardım ekranının görünüm modeli.
 * İçerik sabit metindir ve her rol için aynıdır. API çağrısı yoktur.
 */
export function useYardim(): YardimModeli {
  const { t } = useTranslation();

  const kisi = (
    kimlik: YardimKisisi['kimlik'],
    metin: { konu: string; aciklama: string; eylemEtiketi: string },
    ana: boolean,
  ): YardimKisisi => {
    const eposta = ORNEK_EPOSTALAR[kimlik];
    return {
      kimlik,
      ...metin,
      eposta,
      baglanti: `mailto:${eposta}`,
      adresMetni: t('yardim:kisiler.adres', { eposta }),
      ana,
    };
  };

  const kisiler: YardimKisisi[] = [
    kisi(
      'muhasebe',
      {
        konu: t('yardim:kisiler.muhasebe.konu'),
        aciklama: t('yardim:kisiler.muhasebe.aciklama'),
        eylemEtiketi: t('yardim:kisiler.muhasebe.eylem'),
      },
      true,
    ),
    kisi(
      'operasyon',
      {
        konu: t('yardim:kisiler.operasyon.konu'),
        aciklama: t('yardim:kisiler.operasyon.aciklama'),
        eylemEtiketi: t('yardim:kisiler.operasyon.eylem'),
      },
      false,
    ),
    kisi(
      'sahip',
      {
        konu: t('yardim:kisiler.sahip.konu'),
        aciklama: t('yardim:kisiler.sahip.aciklama'),
        eylemEtiketi: t('yardim:kisiler.sahip.eylem'),
      },
      false,
    ),
  ];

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

  return {
    cevap: { ana: t('yardim:cevap.ana'), ek: t('yardim:cevap.ek') },
    kisilerBasligi: t('yardim:kisiler.baslik'),
    ornekNotu: t('yardim:kisiler.ornekNotu'),
    ornekAciklama: t('yardim:kisiler.ornekAciklama'),
    kisiler,
    sorularBasligi: t('yardim:sss.baslik'),
    sorular: sorular.map((soru, sira) => ({ ...soru, numara: `${sira + 1}.` })),
  };
}
