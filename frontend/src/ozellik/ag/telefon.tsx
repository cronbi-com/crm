import { Link, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { AgOrtagiTelefon } from './telefon/AgOrtagiTelefon';
import { AgTelefon } from './telefon/AgTelefon';
import { AgOzeti } from './parcalar/AgOzeti';
import { agOzetiVar, useAgEkrani } from './useAgEkrani';
import { useAgOrtagiEkrani } from './useAgOrtagiEkrani';
import stiller from './telefon/sayfa.module.css';

function AgListesiSayfasi() {
  const { t } = useTranslation();
  const ekran = useAgEkrani();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t('ag:rotalar.ag.baslik')}
        aciklama={t('ag:rotalar.ag.soru')}
        ozet={agOzetiVar(ekran) ? <AgOzeti ekran={ekran} /> : undefined}
      />
      <AgTelefon ekran={ekran} />
    </div>
  );
}

function AgOrtagiSayfasi() {
  const { t } = useTranslation();
  const parametreler: { ortakKodu?: string } = useParams({ strict: false });
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t('ag:rotalar.ag-ortak.baslik')}
        aciklama={t('ag:rotalar.ag-ortak.soru')}
        ust={
          <Link to="/ag" className={stiller.geri}>
            {t('ag:ortak.geri')}
          </Link>
        }
      />
      <AgOrtagiTelefon ekran={useAgOrtagiEkrani(parametreler.ortakKodu ?? '')} />
    </div>
  );
}

/** Telefonda `/ag` ve `/ag/$ortakKodu` adreslerini çizer. Başlık her durumda görünür. */
export default function AgTelefonSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return adresKimligi === 'ag-ortak' ? <AgOrtagiSayfasi /> : <AgListesiSayfasi />;
}
