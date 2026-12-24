import { useTranslation } from 'react-i18next';
import type { ListeDuzeniOzellikleri } from '@/katalog/ListeDuzeni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { ozetAi } from '../ai';
import type { OdemeSuzgeci } from '../model';
import type { OdemeTalepleriModeli, SuzgecAlani } from '../useOdemeTalepleri';
import { OdemelerAkilliSuzgec } from './OdemelerAkilliSuzgec';

/**
 * Ödeme taleplerinin üst alanı: ayın özeti, ay, durum, belge ve cümleyle süzme.
 * Telefon ve masaüstü aynı alanı kullanır. Yerleşimi `ListeDuzeni` verir.
 */
export function useTaleplerUstAlani(
  model: OdemeTalepleriModeli,
  islemler: {
    degistir: (alan: SuzgecAlani, deger: string | undefined) => void;
    uygula: (yeni: OdemeSuzgeci) => void;
  },
): Pick<ListeDuzeniOzellikleri, 'ozet' | 'suzgec' | 'acilanlar'> {
  const { t } = useTranslation();
  const { ozet, suzgec } = model;
  if (model.durum !== 'hazir' || !ozet) return {};
  const secim = (
    kod: 'durum' | 'belge',
    etiket: string,
    secenekler: OdemeTalepleriModeli['durumSecenekleri'],
  ) => ({
    kod,
    etiket,
    kisaEtiket: etiket,
    deger: suzgec[kod] ?? '',
    secenekler,
    sec: (deger: string) => islemler.degistir(kod, deger || undefined),
  });
  const durum = secim('durum', t('yonetim-odemeler:suzgec.durum'), model.durumSecenekleri);
  const belge = secim('belge', t('yonetim-odemeler:suzgec.belge'), model.belgeSecenekleri);

  return {
    ozet: ozet.talepleriAcik
      ? {
          baslik: t('yonetim-odemeler:masaustu.ozetEtiketi'),
          ai: ozetAi(t, ozet.ay, ozet.ayAdi),
          cumleler: [
            ozet.bekleyenCumlesi,
            ...(ozet.bekleyenToplamKalibi
              ? [
                  <TutarCumlesi
                    key="toplam"
                    deger={ozet.bekleyenToplam}
                    kalip={ozet.bekleyenToplamKalibi}
                  />,
                ]
              : []),
            ozet.talepSayisiCumlesi,
          ],
        }
      : null,
    suzgec: {
      baslik: t('yonetim-odemeler:suzgec.bolum'),
      secili: model.suzgecVar,
      temizle: () => islemler.uygula({}),
      temizleEtiketi: t('yonetim-odemeler:suzgec.temizle'),
      etkinSecimler: [durum, belge]
        .filter((s) => s.deger !== '')
        .map((s) => `${s.etiket}: ${s.secenekler.find((o) => o.value === s.deger)?.label ?? ''}`),
      secimler: [
        {
          kod: 'ay',
          etiket: t('yonetim-odemeler:suzgec.ay'),
          kisaEtiket: t('yonetim-odemeler:suzgec.ay'),
          deger: model.secilenAy ?? '',
          secenekler: model.aySecenekleri,
          sec: (deger) => islemler.degistir('ay', deger),
        },
        durum,
        belge,
      ],
    },
    // Ay açılmadıysa süzülecek talep yoktur. Cümleyle süzme o zaman çizilmez.
    acilanlar: ozet.talepleriAcik
      ? [
          {
            kod: 'cumle',
            etiket: t('katalog:akilliSuzgec.etiket'),
            icerik: <OdemelerAkilliSuzgec suzgec={suzgec} uygula={islemler.uygula} />,
          },
        ]
      : [],
  };
}
