import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import type { AgEkrani } from '../useAgEkrani';
import { AgacTelefon } from './AgacTelefon';
import { useAgacAcikligi } from './useAgacAcikligi';
import stiller from './AgTelefon.module.css';

/** Telefonda ağ ekranının gövdesi. Yalnız çizer. Başlık sayfadadır. */
export function AgTelefon({ ekran }: { ekran: AgEkrani }) {
  const { t } = useTranslation();
  const aciklik = useAgacAcikligi();
  const yeniBaglanti = useRef<HTMLAnchorElement>(null);
  const { yeniIlkSira } = ekran;

  // "Daha fazla" sonrası odak yeni açılan ilk ortağa taşınır. Düğme kaybolsa da odak kalır.
  useEffect(() => {
    if (yeniIlkSira !== null) yeniBaglanti.current?.focus();
  }, [yeniIlkSira]);

  if (ekran.yukleniyor) return <YukleniyorDurumu metin={t('ag:yukleniyor')} />;
  if (ekran.hata) {
    return <HataDurumu aciklama={t('ag:hata.aciklama')} tekrarDene={ekran.tekrarDene} />;
  }
  if (ekran.bos) {
    return <BosDurum baslik={t('ag:bos.baslik')} aciklama={t('ag:bos.aciklama')} />;
  }

  return (
    <div className={stiller.govde}>
      {ekran.cevap ? (
        <CevapBolumu ai={ekran.cevapAi}>
          <p>{ekran.cevap}</p>
          {ekran.cevapAciklamasi ? <p>{ekran.cevapAciklamasi}</p> : null}
          {ekran.seviyeCumleleri.length > 0 ? (
            <ul className={stiller.seviyeler} aria-label={t('ag:agac.seviyelerBaslik')}>
              {ekran.seviyeCumleleri.map((cumle) => (
                <li key={cumle}>{cumle}</li>
              ))}
            </ul>
          ) : null}
        </CevapBolumu>
      ) : null}
      {ekran.politikaAciklamasi ? (
        <BilgiKutusu baslik={t('ag:politika.baslik')}>{ekran.politikaAciklamasi}</BilgiKutusu>
      ) : null}
      <AgacTelefon
        ref={yeniBaglanti}
        satirlar={ekran.satirlar}
        baslik={ekran.listeBasligi}
        aciklik={aciklik}
        odakSirasi={yeniIlkSira}
      />
      {ekran.dahaFazlaVar ? (
        <div className={stiller.dahaFazla}>
          {ekran.gosterilenMetni ? <p className={stiller.not}>{ekran.gosterilenMetni}</p> : null}
          <IkincilDugme onClick={ekran.dahaFazlaGoster}>{t('ag:liste.dahaFazla')}</IkincilDugme>
        </div>
      ) : null}
    </div>
  );
}
