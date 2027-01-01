import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { hataMesaji } from '../model';
import { FILTRE_DUGMESI } from './EtkinFiltreler';
import stiller from './liste.module.css';
import type { ListeDenetimi } from './useListeDenetimi';

/** Basılan düğme kaybolacaksa odak filtre düğmesine gider. Düğme yoksa sayfanın içeriğine gider. */
function odagiKoru() {
  const hedef = document.getElementById(FILTRE_DUGMESI) ?? document.getElementById('ana-icerik');
  hedef?.focus({ preventScroll: true });
}

/**
 * Pencerenin alanları daha gelmediyse ya da gelmediğini sunucu söylediyse görünür.
 * Alanlar gelmeden sütun ve sıralama seçilemez.
 */
export function AlanlarYok({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  const { alanSorgusu } = denetim;
  if (!alanSorgusu.isError) {
    return <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
  }
  return (
    <HataDurumu
      baslik={t('crm:durum.hataBaslik')}
      aciklama={hataMesaji(alanSorgusu.error)}
      tekrarDene={() => void alanSorgusu.refetch()}
    />
  );
}

/** Filtreye uyan kayıt yoksa liste yerine görünür. Çıkış yolu hemen altındadır. */
export function FiltreBos({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  return (
    <BosDurum
      baslik={t('crm:filtre.yok.baslik')}
      aciklama={t('crm:filtre.yok.aciklama')}
      eylem={
        <IkincilDugme
          onClick={() => {
            odagiKoru();
            denetim.kosulYaz(null);
          }}
        >
          {t('crm:filtre.etkin.kaldir')}
        </IkincilDugme>
      }
    />
  );
}

/** Sunucu filtreyi geri çevirdi. Örneğin adresteki filtre artık olmayan bir alanı soruyor. */
export function FiltreHatasi({
  denetim,
  mesaj,
}: {
  denetim: ListeDenetimi;
  mesaj: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <BosDurum
      baslik={t('crm:filtre.gecersiz.baslik')}
      aciklama={mesaj}
      eylem={
        <IkincilDugme
          onClick={() => {
            odagiKoru();
            denetim.sifirla();
          }}
        >
          {t('crm:filtre.gecersiz.kaldir')}
        </IkincilDugme>
      }
    />
  );
}

/** İki sorgu aynı özeti paylaşıyorsa yeniden deneme tek istek gönderir. */
export function OzetHatasi({
  birinci,
  ikinci,
  internetYok = false,
}: {
  birinci: (() => unknown) | undefined;
  ikinci?: (() => unknown) | undefined;
  /** İstek bağlantı gelince kendiliğinden gider. Bu yüzden düğme çıkmaz. */
  internetYok?: boolean;
}) {
  const { t } = useTranslation();
  if (!birinci && !ikinci) return null;
  return (
    <div className={stiller.ozetHatasi}>
      <p role="alert" className={stiller.hata}>
        {internetYok ? t('crm:filtre.ozetInternetYok') : t('crm:filtre.ozetHatasi')}
      </p>
      {internetYok ? null : (
        <IkincilDugme
          onClick={() => {
            void birinci?.();
            if (ikinci !== birinci) void ikinci?.();
          }}
        >
          {t('crm:filtre.ozetiYenile')}
        </IkincilDugme>
      )}
    </div>
  );
}
