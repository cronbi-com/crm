import { useNavigate, useParams } from '@tanstack/react-router';
import { Select } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { adresBul } from '@/uygulama/adresler';
import { ay as ayMetni } from '@/uygulama/bicim';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useKapsam } from '@/uygulama/hooks/useKapsam';
import stiller from './AySecimi.module.css';

/**
 * Üst çubuktaki ay seçimi. Yalnız ayı kullanan ekranlarda çizilir. Hangi ekranlar olduğunu
 * adres tablosundaki `aySecimi` alanı söyler.
 * Ekranın kendi ayı varsa kutu o ayı gösterir ve seçim o ayın sayfasını açar.
 */
export function AySecimi() {
  const { t } = useTranslation();
  const kimlik = useId();
  const git = useNavigate();
  const { ay: kapsamAyi, aylar, aySec } = useKapsam();
  const adres = adresBul(useAktifAdres().kimlik ?? '');
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  if (!adres?.aySecimi) return null;

  const sayfaAyi = adres.aySecimi === 'sayfa' ? parametreler.ay : undefined;
  const secili = sayfaAyi ?? kapsamAyi;
  // Adresteki ay listedekilerden eski olabilir. O zaman listeye eklenir, kutu boş kalmaz.
  const secenekler = aylar.includes(secili) ? aylar : [...aylar, secili];

  function sec(yeniAy: string) {
    aySec(yeniAy);
    if (sayfaAyi && adres) void git({ to: adres.yol, params: { ay: yeniAy } });
  }

  return (
    <div className={stiller.kok}>
      <label htmlFor={kimlik} className={stiller.etiket}>
        {t('ortak:kabuk.ay')}
      </label>
      <Select
        id={kimlik}
        className={stiller.secim}
        value={secili}
        onChange={sec}
        options={secenekler.map((deger) => ({ value: deger, label: ayMetni(deger) }))}
        popupMatchSelectWidth={false}
      />
    </div>
  );
}
