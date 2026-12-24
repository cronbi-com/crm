import { useTranslation } from 'react-i18next';
import type { ListeDuzeniOzellikleri } from '@/katalog/ListeDuzeni';
import { sayi as sayiYaz } from '@/uygulama/bicim';
import {
  SENARYO_DURUMLARI,
  type SenaryolarGorunumu,
  type SenaryolarSuzgeci,
} from '../useSenaryolarSayfasi';
import { SenaryolarAkilliSuzgec } from './SenaryolarSuzgeci';

const HEPSI = 'hepsi';

/**
 * Senaryo listesinin üst alanı: sayı cümlesi, durum, tür ve cümleyle süzme.
 * Telefon ve masaüstü aynı alanı kullanır. Yerleşimi `ListeDuzeni` verir.
 */
export function useSenaryolarUstAlani(
  g: SenaryolarGorunumu,
  suzgec: SenaryolarSuzgeci,
  degistir: (yeni: SenaryolarSuzgeci) => void,
): Pick<ListeDuzeniOzellikleri, 'ozet' | 'suzgec' | 'acilanlar'> {
  const { t } = useTranslation();
  if (g.durum !== 'hazir') return {};
  const hepsi = { value: HEPSI, label: t('yonetim-senaryolar:liste.hepsi') };
  const durumAdi: Record<(typeof SENARYO_DURUMLARI)[number], string> = {
    sirada: t('yonetim-senaryolar:durum.sirada'),
    calisiyor: t('yonetim-senaryolar:durum.calisiyor'),
    tamamlandi: t('yonetim-senaryolar:durum.tamamlandi'),
    hata: t('yonetim-senaryolar:durum.hata'),
  };
  const turler = [hepsi, ...g.turler.map((tur) => ({ value: tur.kod, label: tur.ad }))];
  const durumlar = [hepsi, ...SENARYO_DURUMLARI.map((d) => ({ value: d, label: durumAdi[d] }))];
  const etkinSecimler = [
    suzgec.durum ? `${t('yonetim-senaryolar:liste.sutunDurum')}: ${durumAdi[suzgec.durum]}` : null,
    suzgec.tur
      ? `${t('yonetim-senaryolar:liste.sutunTur')}: ${
          turler.find((tur) => tur.value === suzgec.tur)?.label ?? suzgec.tur
        }`
      : null,
  ].filter((metin): metin is string => metin !== null);

  return {
    ozet: {
      baslik: t('yonetim-senaryolar:liste.tabloBasligi'),
      cumleler: [
        <span key="sayi" role="status">
          {g.suzgecVar
            ? t('yonetim-senaryolar:liste.suzgecSayi', {
                sayi: sayiYaz(g.sayi),
                toplam: sayiYaz(g.toplam),
              })
            : t('yonetim-senaryolar:liste.sayi', { sayi: sayiYaz(g.sayi) })}
        </span>,
      ],
    },
    suzgec: {
      baslik: t('yonetim-senaryolar:liste.suzgecBasligi'),
      secili: g.suzgecVar,
      temizle: () => degistir({}),
      temizleEtiketi: t('yonetim-senaryolar:liste.temizle'),
      etkinSecimler,
      secimler: [
        {
          kod: 'durum',
          etiket: t('yonetim-senaryolar:liste.sutunDurum'),
          kisaEtiket: t('yonetim-senaryolar:liste.sutunDurum'),
          deger: suzgec.durum ?? HEPSI,
          secenekler: durumlar,
          sec: (deger) =>
            degistir({ ...suzgec, durum: SENARYO_DURUMLARI.find((d) => d === deger) }),
        },
        {
          kod: 'tur',
          etiket: t('yonetim-senaryolar:liste.sutunTur'),
          kisaEtiket: t('yonetim-senaryolar:liste.turKisa'),
          deger: suzgec.tur ?? HEPSI,
          secenekler: turler,
          sec: (deger) => degistir({ ...suzgec, tur: deger === HEPSI ? undefined : deger }),
        },
      ],
    },
    acilanlar: [
      {
        kod: 'cumle',
        etiket: t('katalog:akilliSuzgec.etiket'),
        icerik: <SenaryolarAkilliSuzgec suzgec={suzgec} uygula={degistir} />,
      },
    ],
  };
}
