import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { AgMasaustu, SecimYok } from './masaustu/AgMasaustu';
import { AgOrtagiPaneli } from './masaustu/AgOrtagiPaneli';
import { AgOzeti } from './parcalar/AgOzeti';
import { agOzetiVar, useAgEkrani } from './useAgEkrani';
import { useAgOrtagiEkrani } from './useAgOrtagiEkrani';
import stiller from './masaustu/sayfa.module.css';

function SeciliOrtak({ kod }: { kod: string }) {
  return <AgOrtagiPaneli ekran={useAgOrtagiEkrani(kod)} />;
}

/**
 * Masaüstünde `/ag` ve `/ag/$ortakKodu` adreslerini çizer.
 * İki adres aynı bölünmüş görünümü kullanır. Solda ağaç, sağda seçili kişi durur.
 */
export default function AgMasaustuSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const parametreler: { ortakKodu?: string } = useParams({ strict: false });
  const ayrinti = adresKimligi === 'ag-ortak';
  const seciliKod = ayrinti ? (parametreler.ortakKodu ?? null) : null;
  const ekran = useAgEkrani();

  return (
    <div className={stiller.sayfa}>
      {/*
        Başlık iki adreste de aynıdır. Bir kişiyi seçmek yeni sayfa açmaz.
        Yalnız sağdaki panel değişir. Böylece sayfa sıçramaz.
      */}
      <SayfaBasligi
        baslik={t('ag:rotalar.ag.baslik')}
        aciklama={t('ag:rotalar.ag.soru')}
        ozet={agOzetiVar(ekran) ? <AgOzeti ekran={ekran} /> : undefined}
      />
      <AgMasaustu
        ekran={ekran}
        seciliKod={seciliKod}
        panel={seciliKod ? <SeciliOrtak kod={seciliKod} /> : <SecimYok />}
      />
    </div>
  );
}
