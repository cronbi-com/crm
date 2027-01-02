import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useSonBakilan } from '../arama/useSonBakilan';
import { AnaEylemYeri } from '../ortak/altCubuk/AnaEylemYeri';
import { KayitGecisi } from '../ortak/KayitGecisi';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { adayAdimiCoz } from '../ortak/model';
import { adayAdresi } from './adayAdresi';
import { AdayIcerigi } from './AdayIcerigi';
import { gecisIletisi, GecisSonucu, useGecisKorumasi } from './GecisSonucu';
import { useAday } from './useAday';
import { useAdayGecisi } from './useAdayGecisi';
import type { KayitSonucu } from './useGorusmeSonucu';

/** Kayda özel durum bu bileşende durur. Kod değişince bileşen yeniden kurulur. */
function AdayGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useAday(kod);
  const gecis = useAdayGecisi(kod, model.aday !== null);
  const gezin = useNavigate();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  useGecisKorumasi(model.aday !== null);
  const { sonraki } = gecis;
  const siradakineGec = sonraki
    ? (sonuc: KayitSonucu) =>
        void gezin({
          to: sonraki.adres,
          state: gecisIletisi(t, sonuc, {
            hedef: sonraki.kod,
            ad: model.aday?.ad ?? '',
            // Süzgeç adreste kalır. Önceki adaya dönen kişi aynı listededir ve ilk adımdan başlar.
            adres: adayAdresi(kod, arama, adayAdimiCoz(arama.sutun)),
          }),
          // Yeni aday en üstten okunur.
          resetScroll: true,
        })
    : null;
  const bitis = gecis.sonrakineGec
    ? { ad: t('crm:akis.siradakiAdaya'), git: gecis.sonrakineGec }
    : { ad: t('crm:geri.adaylar'), git: () => void gezin({ to: gecis.listeAdresi }) };
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: gecis.listeAdresi, metin: t('crm:geri.adaylar') }}
      gezinti={<KayitGecisi gecis={gecis} />}
      adimli
      bildirim={<GecisSonucu kod={kod} />}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <AnaEylemYeri>
        {model.aday ? (
          <AdayIcerigi
            model={model}
            aday={model.aday}
            siradakineGec={siradakineGec}
            bitis={bitis}
          />
        ) : null}
      </AnaEylemYeri>
    </KayitSayfasi>
  );
}

/**
 * Bir adayın sayfası. İş dört adımdır: arayın, sonucu seçin, notu yazın, sonraki işi seçin.
 * Yönlendirici aynı adres için bileşeni yeniden kurmaz. Bu yüzden gövde kayıt koduyla anahtarlanır.
 * Böylece bir adayın taslağı ve sonuç cümlesi başka adaya taşınmaz.
 */
export default function AdaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.adayKodu ?? '';
  useSonBakilan('aday', kod);
  return <AdayGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
