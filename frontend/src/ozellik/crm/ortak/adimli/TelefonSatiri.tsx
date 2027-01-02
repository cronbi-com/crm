import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { CopyIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import crm from '../crm.module.css';
import { tarayiciPanosu } from '../panoyaYaz';
import stiller from './AdimParcalari.module.css';

/** Aranacak kişinin numarası. Telefonda dokununca arar. Masaüstünde kişi numarayı kopyalar. */
export function TelefonSatiri({
  numara,
  adres,
  aramaBasladi,
}: {
  numara: string;
  /** `tel:` bağlantısı. Numaranın biçimi bozuksa boştur ve numara düz yazı kalır. */
  adres: string | null;
  aramaBasladi: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const [sonuc, setSonuc] = useState<'kopyalandi' | 'olmadi' | null>(null);

  function kopyala() {
    setSonuc(null);
    tarayiciPanosu(Promise.resolve(numara)).then(
      () => setSonuc('kopyalandi'),
      () => setSonuc('olmadi'),
    );
  }

  return (
    <div className={stiller.telefon}>
      {adres ? (
        // Bağlantı engellenmez. Arama başlarken sayfa sonraki adımı gösterir.
        <a href={adres} className={stiller.numara} onClick={aramaBasladi}>
          {numara}
        </a>
      ) : (
        <span className={stiller.numara}>{numara}</span>
      )}
      <IkincilDugme
        yalnizSimge={telefonda}
        aria-label={t('crm:aday.numarayiKopyala')}
        icon={<CopyIcon aria-hidden size="1.25em" />}
        onClick={kopyala}
      >
        {telefonda ? null : t('crm:aday.numarayiKopyala')}
      </IkincilDugme>
      <p role="status" className={crm.ikincilCumle}>
        {sonuc === 'kopyalandi' ? t('crm:aday.numaraKopyalandi') : null}
        {sonuc === 'olmadi' ? t('crm:aday.numaraKopyalanmadi') : null}
      </p>
    </div>
  );
}
