import { Drawer } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../crm.module.css';
import { KayitDurumu } from '../KayitDurumu';
import kart from './kart.module.css';

export interface KartSecenegi {
  kod: string;
  ad: string;
}

/**
 * Kart değişince odağı kaybolmaz. Kart başka sütuna geçtiyse çekmeceyi açan düğme yeniden çizilmiştir.
 * O zaman odak kartın yeni yerindeki düğmeye gider.
 */
function odagiKartaVer(kod: string) {
  // Çekmece odağı kendi geri verir. Karar bundan sonra alınır.
  requestAnimationFrame(() => {
    const odak = document.activeElement;
    if (odak && odak !== document.body && !odak.closest('.ant-drawer')) return;
    document
      .querySelector<HTMLElement>(`li[data-kod="${CSS.escape(kod)}"] [data-eylem="degistir"]`)
      ?.focus();
  });
}

/** Karttan açılan pencere. Telefonda alttan, masaüstünde sağdan açılır. */
export function KartCekmecesi({
  acik,
  kapat,
  kod,
  baslik,
  altAlan,
  children,
}: {
  acik: boolean;
  kapat: () => void;
  /** Çekmeceyi açan kartın kodu. */
  kod: string;
  baslik: string;
  /** Pencerenin sabit alt alanı. Verilmezse "Kartlara dönün" ana düğmesi durur. */
  altAlan?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (!acildi) odagiKartaVer(kod);
  });
  return (
    <Drawer
      open={acik}
      onClose={kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={baslik}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      {...yasam}
      classNames={{ close: stiller.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
      footer={altAlan ?? <AnaDugme onClick={kapat}>{t('crm:kart.tamam')}</AnaDugme>}
    >
      <div className={stiller.bolum}>{children}</div>
    </Drawer>
  );
}

/** Kartın gidebileceği yerler. Şimdiki yer yazıyla da belirtilir. Seçim hemen kaydedilir. */
export function KartSecenekleri({
  etiket,
  secenekler,
  simdiki,
  sec,
  bekliyor,
  sonuc,
  hata,
  eylem,
}: {
  etiket: string;
  secenekler: readonly KartSecenegi[];
  simdiki: string | null;
  sec: (kod: string) => void;
  bekliyor: boolean;
  sonuc: string | null;
  hata: string | null;
  /** Hatadan sonra yapılacak işin düğmesi. */
  eylem?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className={kart.secenekler} role="group" aria-label={etiket} aria-busy={bekliyor}>
        {secenekler.map((secenek) => {
          const secili = secenek.kod === simdiki;
          return (
            <button
              key={secenek.kod}
              type="button"
              className={kart.secenek}
              data-secenek={secenek.kod}
              aria-pressed={secili}
              onClick={() => {
                if (!secili && !bekliyor) sec(secenek.kod);
              }}
            >
              <span>{secenek.ad}</span>
              {secili ? <span className={kart.simdiki}>{t('crm:kart.simdiki')}</span> : null}
            </button>
          );
        })}
      </div>
      <KayitDurumu sonuc={sonuc} hata={hata} eylem={eylem} />
    </>
  );
}
