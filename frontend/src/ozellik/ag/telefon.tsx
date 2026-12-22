import { Link, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { AgOrtagiTelefon } from './telefon/AgOrtagiTelefon';
import { AgTelefon } from './telefon/AgTelefon';
import { useAgEkrani } from './useAgEkrani';
import { useAgOrtagiEkrani } from './useAgOrtagiEkrani';
import stiller from './telefon/sayfa.module.css';

function AgListesiSayfasi() {
  return <AgTelefon ekran={useAgEkrani()} />;
}

function AgOrtagiSayfasi() {
  const parametreler: { ortakKodu?: string } = useParams({ strict: false });
  return <AgOrtagiTelefon ekran={useAgOrtagiEkrani(parametreler.ortakKodu ?? '')} />;
}

/** Telefonda `/ag` ve `/ag/$ortakKodu` adreslerini çizer. Başlık her durumda görünür. */
export default function AgTelefonSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const ayrinti = adresKimligi === 'ag-ortak';
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`ag:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`ag:rotalar.${adresKimligi}.soru`)}
        ust={
          ayrinti ? (
            <Link to="/ag" className={stiller.geri}>
              {t('ag:ortak.geri')}
            </Link>
          ) : undefined
        }
      />
      {ayrinti ? <AgOrtagiSayfasi /> : <AgListesiSayfasi />}
    </div>
  );
}
