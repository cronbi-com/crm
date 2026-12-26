import { useTranslation } from 'react-i18next';
import type { ListeDuzeniOzellikleri } from '@/katalog/ListeDuzeni';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { ozetAi } from '../ai';
import type { SecimDegeri } from '../useMusteriler';
import type { MusteriListesiModeli } from '../useMusteriListesi';
import { MusterilerAkilliSuzgec } from './MusterilerAkilliSuzgec';

/**
 * Müşteri listesinin üst alanı: özet, arama, durum seçimi ve cümleyle süzme.
 * Telefon ve masaüstü aynı alanı kullanır. Yerleşimi `ListeDuzeni` verir.
 */
export function useMusteriUstAlani(
  model: MusteriListesiModeli,
): Pick<ListeDuzeniOzellikleri, 'ozet' | 'suzgec' | 'acilanlar'> {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const ozet = {
    baslik: model.ozetBasligi,
    cumleler: model.ozet,
    ai: ozetAi(model.ozetBasligi, model.personel),
  };
  if (model.yetkiYok || model.hata) return { ozet };

  const durumlar = [
    { value: 'hepsi', label: t('musteriler:secim.hepsi') },
    { value: 'aktif', label: t('musteriler:secim.aktif') },
    { value: 'ayrildi', label: t('musteriler:secim.ayrildi') },
    { value: 'iade', label: t('musteriler:telefon.iadeKisa') },
  ];
  const seciliDurum = durumlar.find((d) => d.value === model.secimDegeri);
  return {
    // Telefonda yer dardır. Aynı bilgi orada listenin sonunda yazar.
    ozet: genis ? { ...ozet, cumleler: [...ozet.cumleler, t('musteriler:kurum.farkKisa')] } : ozet,
    suzgec: {
      baslik: t('musteriler:telefon.suzgecBasligi'),
      araEtiketi: t('musteriler:telefon.araEtiketi'),
      ara: model.suzgec.ara,
      aramaYap: model.aramaYap,
      secili: Boolean(model.suzgec.durum || model.suzgec.ara),
      temizle: model.temizle,
      temizleEtiketi: t('musteriler:telefon.temizle'),
      etkinSecimler:
        model.suzgec.durum && seciliDurum
          ? [`${t('musteriler:secim.etiket')}: ${seciliDurum.label}`]
          : [],
      secimler: [
        {
          kod: 'durum',
          etiket: t('musteriler:secim.etiket'),
          kisaEtiket: t('musteriler:secim.kisaEtiket'),
          deger: model.secimDegeri,
          secenekler: durumlar,
          sec: (deger) => model.durumSec(deger as SecimDegeri),
        },
      ],
    },
    acilanlar: [
      {
        kod: 'cumle',
        etiket: t('katalog:akilliSuzgec.etiket'),
        icerik: <MusterilerAkilliSuzgec model={model} />,
      },
    ],
  };
}
