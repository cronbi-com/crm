import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Gecis } from '@/katalog/Gecis';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import type { AgEkrani } from '../useAgEkrani';
import { AgacMasaustu } from './AgacMasaustu';
import { seciliYolu, useAgacAcikligiMasaustu } from './useAgacAcikligiMasaustu';
import stiller from './AgMasaustu.module.css';

interface AgMasaustuOzellikleri {
  ekran: AgEkrani;
  /** Seçili kişinin kodu. Adres `/ag` ise boştur. */
  seciliKod: string | null;
  /** Sağ sütunda çizilen ayrıntı paneli. */
  panel: ReactNode;
}

/**
 * Masaüstünde ağ ekranının gövdesi. Yalnız çizer.
 * Üstte özet, solda ağaç, sağda seçili kişinin paneli durur.
 * Özet her zaman görünür. Panel yapışıktır, bu yüzden seçim yapınca ekranda kalır.
 */
export function AgMasaustu({ ekran, seciliKod, panel }: AgMasaustuOzellikleri) {
  const { t } = useTranslation();
  const yol = useMemo(() => seciliYolu(ekran.satirlar, seciliKod), [ekran.satirlar, seciliKod]);
  const aciklik = useAgacAcikligiMasaustu(yol);
  const yeniBaglanti = useRef<HTMLAnchorElement>(null);
  const { yeniIlkSira } = ekran;

  // "Daha fazla" sonrası odak yeni açılan ilk ortağa taşınır.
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
    <div className={stiller.kap}>
      {/* Özet her zaman görünür. Seçim değişince düzen kaymaz. */}
      {
        <div className={stiller.ozet}>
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
        </div>
      }
      <div className={stiller.duzen} data-secim={seciliKod ? 'var' : undefined}>
        <div className={stiller.ana}>
          <AgacMasaustu
            ref={yeniBaglanti}
            satirlar={ekran.satirlar}
            baslik={ekran.listeBasligi}
            aciklik={aciklik}
            seciliKod={seciliKod}
            odakSirasi={yeniIlkSira}
          />
          {ekran.dahaFazlaVar ? (
            <div className={stiller.dahaFazla}>
              {ekran.gosterilenMetni ? (
                <p className={stiller.not}>{ekran.gosterilenMetni}</p>
              ) : null}
              <IkincilDugme onClick={ekran.dahaFazlaGoster}>{t('ag:liste.dahaFazla')}</IkincilDugme>
            </div>
          ) : null}
        </div>
        <aside className={stiller.yan} aria-label={t('ag:agMasaustu.panelBaslik')}>
          <Gecis anahtar={seciliKod ?? 'bos'}>{panel}</Gecis>
        </aside>
      </div>
    </div>
  );
}

/** Kimse seçili değilken sağ panelde görünen yönlendirme. */
export function SecimYok() {
  const { t } = useTranslation();
  return (
    <BosDurum
      baslik={t('ag:agMasaustu.secimYokBaslik')}
      aciklama={t('ag:agMasaustu.secimYokAciklama')}
    />
  );
}
