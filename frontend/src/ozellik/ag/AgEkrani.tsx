import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { AgAgaci } from './parcalar/AgAgaci';
import type { AgEkrani as AgEkraniModeli } from './useAgEkrani';
import stiller from './AgEkrani.module.css';

/** Ağ ekranının gövdesi. Yalnız çizer. Başlık sayfadadır. */
export function AgEkrani({ ekran }: { ekran: AgEkraniModeli }) {
  const { t } = useTranslation();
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
        <CevapBolumu>
          <p>{ekran.cevap}</p>
          {ekran.cevapAciklamasi ? <p>{ekran.cevapAciklamasi}</p> : null}
        </CevapBolumu>
      ) : null}
      {ekran.politikaAciklamasi ? (
        <BilgiKutusu baslik={t('ag:politika.baslik')}>{ekran.politikaAciklamasi}</BilgiKutusu>
      ) : null}
      <AgAgaci
        ref={yeniBaglanti}
        satirlar={ekran.satirlar}
        baslik={ekran.listeBasligi}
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
