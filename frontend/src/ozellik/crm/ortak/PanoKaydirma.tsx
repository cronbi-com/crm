import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { useEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { azHareketMi } from '@/tasarim';
import stiller from './PanoKaydirma.module.css';

/** Bu kadar pikselden azı görünmüyorsa sütun görünür sayılır. */
const PAY = 24;

export interface GizliSutunlar {
  sol: number;
  sag: number;
}

/** Panonun solunda ve sağında görünmeyen ya da yarım görünen sütunların sayısı. */
export function gizliSutunlar(
  kap: { kayma: number; genislik: number },
  sutunlar: readonly { sol: number; genislik: number }[],
): GizliSutunlar {
  return {
    sol: sutunlar.filter((s) => s.sol < kap.kayma - PAY).length,
    sag: sutunlar.filter((s) => s.sol + s.genislik > kap.kayma + kap.genislik + PAY).length,
  };
}

const olculer = (kap: HTMLElement) =>
  [...kap.children].flatMap((oge) =>
    oge instanceof HTMLElement
      ? [{ sol: oge.offsetLeft - kap.offsetLeft, genislik: oge.offsetWidth }]
      : [],
  );

/** Pano kaydıkça ve boyu değiştikçe gizli sütunları sayar. */
function useGizliSutunlar(kap: RefObject<HTMLElement | null>, sutunSayisi: number): GizliSutunlar {
  const [gizli, setGizli] = useState<GizliSutunlar>({ sol: 0, sag: 0 });
  useEffect(() => {
    const oge = kap.current;
    if (!oge) return undefined;
    const olc = () => {
      const yeni = gizliSutunlar(
        { kayma: oge.scrollLeft, genislik: oge.clientWidth },
        olculer(oge),
      );
      setGizli((eski) => (eski.sol === yeni.sol && eski.sag === yeni.sag ? eski : yeni));
    };
    // İlk ölçü yerleşim bitince yapılır.
    const ilk = requestAnimationFrame(olc);
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(oge);
    oge.addEventListener('scroll', olc, { passive: true });
    return () => {
      cancelAnimationFrame(ilk);
      gozlemci.disconnect();
      oge.removeEventListener('scroll', olc);
    };
  }, [kap, sutunSayisi]);
  return gizli;
}

/**
 * Masaüstü panosunun kaydırma satırı. Sağda ve solda kaç sütun kaldığını yazar.
 * Düğmeler klavyeyle de çalışır ve panoyu bir sütun kaydırır. Bütün sütunlar sığıyorsa satır çizilmez.
 */
export function PanoKaydirma({
  kap,
  sutunSayisi,
}: {
  kap: RefObject<HTMLElement | null>;
  sutunSayisi: number;
}) {
  const { t } = useTranslation();
  const { sol, sag } = useGizliSutunlar(kap, sutunSayisi);
  if (sol === 0 && sag === 0) return null;

  function kaydir(yon: 1 | -1) {
    const oge = kap.current;
    const [ilk, ikinci] = oge ? olculer(oge) : [];
    if (!oge || !ilk) return;
    const adim = ikinci ? ikinci.sol - ilk.sol : ilk.genislik;
    oge.scrollBy({ left: yon * adim, behavior: azHareketMi() ? 'auto' : 'smooth' });
  }

  // Son sütuna gelince düğme kapanır ama odağı kaybetmez. Bu yüzden `disabled` kullanılmaz.
  return (
    <div className={stiller.satir} role="group" aria-label={t('crm:panoKaydirma.etiket')}>
      <IkincilDugme
        icon={<LeftOutlined aria-hidden="true" />}
        aria-disabled={sol === 0}
        className={stiller.dugme}
        onClick={() => (sol > 0 ? kaydir(-1) : undefined)}
      >
        {sol > 0 ? t('crm:panoKaydirma.sol', { sayi: sol }) : t('crm:panoKaydirma.solYok')}
      </IkincilDugme>
      <IkincilDugme
        icon={<RightOutlined aria-hidden="true" />}
        iconPlacement="end"
        aria-disabled={sag === 0}
        className={stiller.dugme}
        onClick={() => (sag > 0 ? kaydir(1) : undefined)}
      >
        {sag > 0 ? t('crm:panoKaydirma.sag', { sayi: sag }) : t('crm:panoKaydirma.sagYok')}
      </IkincilDugme>
    </div>
  );
}
