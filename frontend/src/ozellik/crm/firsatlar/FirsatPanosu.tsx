import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import stiller from '../ortak/crm.module.css';
import { KartEylemleri, type KartDegisimi } from '../ortak/kart/KartEylemleri';
import { useKartCekmecesi } from '../ortak/kart/useKartCekmecesi';
import type { ListeDenetimi } from '../ortak/liste/useListeDenetimi';
import { Pano } from '../ortak/Pano';
import { cokSorumluMu, PanoSuzgeci } from '../ortak/PanoSuzgeci';
import { IsBilgisi, KayitKarti } from '../ortak/parcalar';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import type { AsamaKodu } from '../sorgular';
import { AsamaCekmecesi } from './AsamaCekmecesi';
import type { AsamaSutunu, FirsatKarti } from './useFirsatPanosu';
import { useFirsatTasima } from './useFirsatTasima';

/** Tutar cümlesinin kalıbında tutarın yeri. Çeviri bu yeri olduğu gibi bırakır. */
export const TUTAR = '{{tutar}}';

export function FirsatKartiGorunumu({
  kart,
  asama,
  seviye,
  suruklenir,
  degistir,
  sorumlu = false,
}: {
  kart: FirsatKarti;
  asama?: boolean;
  seviye?: 3 | 4;
  suruklenir?: boolean;
  /** Aşamayı karttan değiştiren düğme. */
  degistir?: KartDegisimi;
  /** Birden çok temsilcinin kaydını gören kişi kartta temsilcinin adını da görür. */
  sorumlu?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      seviye={seviye}
      suruklenir={suruklenir}
      eylemler={
        <KartEylemleri
          ad={kart.ad}
          telefon={kart.aramaTelefonu}
          degistir={degistir}
          yonetim={{ kayit: { tur: 'firsatlar', kod: kart.kod, ad: kart.ad, surum: kart.surum } }}
        />
      }
    >
      <p className={stiller.ikincilCumle}>
        {t('crm:firsatlar.kart.kurum', { kurum: kart.kurumAdi })}
      </p>
      {asama ? (
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={kart.asamaEtiketi} metin={kart.asamaAdi} />
        </div>
      ) : null}
      <p className={stiller.cumle}>
        <TutarCumlesi deger={kart.tutar} kalip={t('crm:firsatlar.kart.tutar', { tutar: TUTAR })} />
      </p>
      <IsBilgisi is={kart.is} zaman={kart.isZamani} gun={kart.isGunu} />
      {sorumlu ? (
        <p className={stiller.ikincilCumle}>
          {t('crm:kart.sorumlu', { ad: kart.kayit.sahip_adi })}
        </p>
      ) : null}
    </KayitKarti>
  );
}

/**
 * Fırsat panosu. Sütunlar satış aşamalarıdır. Ortak pano parçası çizer.
 * Fareyle çalışan kullanıcı kartı başka aşamaya sürükleyip bırakır. Taşımayı sunucu yapar.
 * Karttaki düğme aynı işi klavyeyle ve dokunarak yapar.
 * Kapalı aşamadaki fırsat sürüklenmez.
 */
export default function PanoGorunumu({
  asamalar,
  denetim,
}: {
  asamalar: readonly AsamaSutunu[];
  denetim: ListeDenetimi;
}) {
  const { t } = useTranslation();
  const tasima = useFirsatTasima();
  const izin = useFirsatIzinleri();
  const cekmece = useKartCekmecesi();
  const cokSorumlu = cokSorumluMu(denetim);
  return (
    <>
      <PanoSuzgeci denetim={denetim} tarihAlani="beklenen_kapanis" />
      <Pano
        etiket={t('crm:firsatlar.pano.etiket')}
        tur="firsat"
        sutunlar={asamalar.map((asama) => ({
          kod: asama.kod,
          ad: asama.ad,
          kartlar: asama.kartlar,
          kartlarTasinir: asama.acik,
          cumleler: (
            <>
              <p className={stiller.cumle}>{asama.sayiCumlesi}</p>
              {asama.firsatSayisi > 0 && asama.toplamTutar !== null ? (
                <p className={stiller.ikincilCumle}>
                  <TutarCumlesi
                    deger={asama.toplamTutar}
                    kalip={t('crm:firsatlar.pano.tutar', { tutar: TUTAR })}
                  />
                </p>
              ) : null}
            </>
          ),
        }))}
        kartCiz={(kart, suruklenir, degistir) => (
          <FirsatKartiGorunumu
            key={kart.kod}
            kart={kart}
            seviye={4}
            suruklenir={suruklenir}
            degistir={degistir}
            sorumlu={cokSorumlu}
          />
        )}
        // Yazamayan kullanıcı kartı sürükleyemez. Pano yalnız okunur.
        tasima={
          izin.yazabilir
            ? {
                tasi: (kartKodu, _kaynak, hedef) => {
                  const kart = asamalar.flatMap((a) => a.kartlar).find((k) => k.kod === kartKodu);
                  if (kart) {
                    tasima.tasi(
                      { kod: kart.kod, surum: kart.surum, asama: kart.asamaKodu },
                      hedef as AsamaKodu,
                    );
                  }
                },
                bekliyor: tasima.bekliyor,
                sonuc: tasima.sonuc,
                hata: tasima.hata,
                ipucu: t('crm:firsatlar.pano.surukle'),
                dugme: t('crm:kart.asama'),
                ac: cekmece.ac,
              }
            : undefined
        }
      />
      <AsamaCekmecesi cekmece={cekmece} />
    </>
  );
}
