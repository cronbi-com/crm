/** Fırsat sayfasının yan bilgisi. Her adımda yalnız o işe yarayan konular durur. */
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { tarih, tutar, yuzde } from '@/uygulama/bicim';
import { AcikGorevlerYani, KisaBilgilerYani, SonNotlarYani } from '../ortak/adimli/AdimParcalari';
import crm from '../ortak/crm.module.css';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import type { Firsat } from '../sorgular';
import type { FirsatModeli } from './useFirsat';

/** Kurumun adı. Kurumun sayfasını açar. */
function Kurum({ firsat }: { firsat: Firsat }) {
  return (
    <Link to={`/crm/kurumlar/${firsat.kurum_kodu}`} className={crm.kayitBaglantisi}>
      {firsat.kurum_adi}
    </Link>
  );
}

/** 1. adım: müşteri kim, son görüşmede ne oldu? İlgili kişi adımın kendisinde yazar. */
export function MusteriYani({ firsat }: { firsat: Firsat }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:firsatAkisi.musteri')}>
      <Bilgiler
        bilgiler={[
          ...(firsat.kurum_kodu && firsat.kurum_adi
            ? [{ etiket: t('crm:alan.kurum'), deger: <Kurum firsat={firsat} /> }]
            : []),
          {
            etiket: t('crm:alan.sonTemas'),
            deger: firsat.son_gorusme ?? t('crm:firsat.cevap.gorusmeYok'),
          },
        ]}
      />
    </Bolum>
  );
}

/** 2. adım: daha önce ne yazıldı, başka hangi görev var? İkisi de yoksa müşterinin ihtiyacı yazar. */
export function NotYani({ firsat, model }: { firsat: Firsat; model: FirsatModeli }) {
  const { t } = useTranslation();
  // İlk açık görev ve bu ekranda biten görev adımın kendisindedir.
  const [, ...oteki] = model.gorevler.filter((g) => g.durum === 'acik');
  const gorevler = oteki.filter((g) => !model.gorevIslemi.izliMi(g.kod));
  if (model.notlar.length === 0 && gorevler.length === 0) {
    return (
      <KisaBilgilerYani
        baslik={t('crm:akis.musteri')}
        bilgiler={[
          { etiket: t('crm:alan.ihtiyac'), deger: firsat.ihtiyac },
          {
            etiket: t('crm:alan.kurum'),
            deger: firsat.kurum_kodu && firsat.kurum_adi ? <Kurum firsat={firsat} /> : null,
          },
        ]}
        bos={t('crm:akis.bilgiYok')}
      />
    );
  }
  return (
    <>
      <SonNotlarYani notlar={model.notlar} />
      <AcikGorevlerYani gorevler={gorevler} />
    </>
  );
}

/** 3. ve 4. adım: satışın büyüklüğü. Teklifte ihtiyaç ve kapanış, aşamada beklenen değer yazar. */
export function SatisYani({ firsat, adim }: { firsat: Firsat; adim: 'teklif' | 'asama' }) {
  const { t } = useTranslation();
  const ekler =
    adim === 'teklif'
      ? [
          {
            etiket: t('crm:firsatAkisi.kapanis'),
            deger: firsat.beklenen_kapanis
              ? tarih(firsat.beklenen_kapanis)
              : t('crm:firsat.cevap.bilinmiyor'),
          },
          {
            etiket: t('crm:alan.ihtiyac'),
            deger: firsat.ihtiyac ?? t('crm:firsat.cevap.bilinmiyor'),
          },
        ]
      : firsat.acik
        ? [{ etiket: t('crm:firsatAkisi.beklenenDeger'), deger: tutar(firsat.beklenen_tutar) }]
        : [];
  return (
    <Bolum baslik={t('crm:firsatAkisi.satis')}>
      <Bilgiler
        bilgiler={[
          { etiket: t('crm:firsatAkisi.tutar'), deger: tutar(firsat.tutar) },
          { etiket: t('crm:firsatAkisi.olasilik'), deger: yuzde(firsat.olasilik) },
          ...ekler,
        ]}
      />
    </Bolum>
  );
}
