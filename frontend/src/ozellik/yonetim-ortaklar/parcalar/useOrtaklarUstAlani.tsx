import { useTranslation } from 'react-i18next';
import type { ListeDuzeniOzellikleri } from '@/katalog/ListeDuzeni';
import { HEPSI, type OrtaklarSayfasiModeli, type OrtaklarSuzgeci } from '../useOrtaklarSayfasi';
import { OrtaklarAkilliSuzgec } from './OrtaklarAkilliSuzgec';

/**
 * Ortak listesinin üst alanı: sayı cümlesi, arama, durum, tür ve cümleyle süzme.
 * Telefon ve masaüstü aynı alanı kullanır. Yerleşimi `ListeDuzeni` verir.
 */
export function useOrtaklarUstAlani(
  model: OrtaklarSayfasiModeli,
  akilliUygula: (yeni: OrtaklarSuzgeci) => void,
): Pick<ListeDuzeniOzellikleri, 'ozet' | 'suzgec' | 'acilanlar'> {
  const { t } = useTranslation();
  if (model.durum === 'yasak') return {};
  const { suzgec } = model;
  const durumAdi = {
    etkin: t('yonetim-ortaklar:durum.etkin'),
    pasif: t('yonetim-ortaklar:durum.pasif'),
  };
  const etkinSecimler = [
    suzgec.durum ? `${t('yonetim-ortaklar:liste.durumEtiketi')}: ${durumAdi[suzgec.durum]}` : null,
    model.seciliTurAdi ? `${t('yonetim-ortaklar:liste.turEtiketi')}: ${model.seciliTurAdi}` : null,
  ].filter((metin): metin is string => metin !== null);

  return {
    ozet:
      model.durum === 'yukleniyor' || model.durum === 'hata'
        ? null
        : {
            baslik: t('yonetim-ortaklar:liste.ozetBasligi'),
            cumleler: [
              // Süzgeç değişince ekran okuyucu yeni sayıyı okur.
              <span key="sayi" role="status">
                {t('yonetim-ortaklar:liste.sayi', { sayi: model.sayi })}
              </span>,
            ],
          },
    suzgec: {
      baslik: t('yonetim-ortaklar:liste.suzgecBasligi'),
      araEtiketi: t('yonetim-ortaklar:liste.araEtiketi'),
      ara: suzgec.ara,
      aramaYap: model.aramaYap,
      secili: model.suzgecVar,
      temizle: model.suzgecleriTemizle,
      temizleEtiketi: t('yonetim-ortaklar:liste.temizle'),
      etkinSecimler,
      secimler: [
        {
          kod: 'durum',
          etiket: t('yonetim-ortaklar:liste.durumEtiketi'),
          kisaEtiket: t('yonetim-ortaklar:liste.sutun.durum'),
          deger: suzgec.durum ?? HEPSI,
          sec: model.durumSec,
          secenekler: [
            { value: HEPSI, label: t('yonetim-ortaklar:telefon.hepsi') },
            { value: 'etkin', label: durumAdi.etkin },
            { value: 'pasif', label: durumAdi.pasif },
          ],
        },
        {
          kod: 'tur',
          etiket: t('yonetim-ortaklar:liste.turEtiketi'),
          kisaEtiket: t('yonetim-ortaklar:liste.sutun.tur'),
          deger: suzgec.tur ?? HEPSI,
          sec: model.turSec,
          secenekler: [
            { value: HEPSI, label: t('yonetim-ortaklar:telefon.hepsi') },
            ...model.turSecenekleri.map((s) => ({ value: s.deger, label: s.ad })),
          ],
        },
      ],
    },
    acilanlar: [
      {
        kod: 'cumle',
        etiket: t('katalog:akilliSuzgec.etiket'),
        icerik: <OrtaklarAkilliSuzgec suzgec={suzgec} uygula={akilliUygula} />,
      },
    ],
  };
}
