import { useEffect, useRef, useState, type CSSProperties } from 'react';
import stiller from './crm.module.css';

/** A4 sayfanın 96 dpi genişliği ve yüksekliği. Belge bu ölçüyle çizilir, ekrana göre küçültülür. */
const SAYFA_GENISLIGI = 794;
const SAYFA_YUKSEKLIGI = 1123;

/**
 * Teklif belgesinin önizlemesi. Belge A4 genişliğinde çizilir ve kutuya sığacak kadar küçültülür.
 * Böylece telefonda da sayfanın tamamı görünür. Çerçevenin içi tıklanmaz.
 *
 * Çerçeve yalıtılmıştır: içinde betik çalışmaz. Yalnız belgenin boyu ölçülür.
 * Uzun özellik listesi hesap sayfasını uzatır. Ölçüm sayesinde belgenin sonu kesilmez.
 */
export function BelgeOnizleme({
  html,
  etiket,
  tamBoy = false,
}: {
  html: string;
  etiket: string;
  /** Doğruysa kutu belgenin tamamını gösterir ve kendi içinde kaymaz. Sayfa kayar. */
  tamBoy?: boolean;
}) {
  const kutu = useRef<HTMLDivElement>(null);
  const [olcek, setOlcek] = useState(1);
  const [olculenBoy, setOlculenBoy] = useState(0);
  useEffect(() => {
    const oge = kutu.current;
    if (!oge) return undefined;
    const gozlemci = new ResizeObserver(([kayit]) => {
      if (kayit) setOlcek(Math.min(1, kayit.contentRect.width / SAYFA_GENISLIGI));
    });
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }, []);

  /** Belge ve yazı tipleri yüklenince belgenin gerçek boyunu okur. */
  function boyuOlc(cerceve: HTMLIFrameElement) {
    const belge = cerceve.contentDocument;
    if (!belge?.body) return;
    setOlculenBoy(belge.body.scrollHeight);
    void belge.fonts?.ready.then(() => setOlculenBoy(belge.body.scrollHeight));
  }

  const sayfaSayisi = Math.max(1, html.split('data-sayfa=').length - 1);
  const olculer = {
    '--crm-belge-olcek': olcek,
    '--crm-belge-yukseklik': `${Math.max(sayfaSayisi * SAYFA_YUKSEKLIGI, olculenBoy)}px`,
  } as CSSProperties;
  return (
    <div
      ref={kutu}
      className={tamBoy ? stiller.belgeKutusu : stiller.epostaKutusu}
      role="region"
      aria-label={etiket}
      tabIndex={0}
      style={olculer}
    >
      <div className={stiller.belgeAlani}>
        <iframe
          title={etiket}
          sandbox="allow-same-origin"
          srcDoc={html}
          tabIndex={-1}
          className={stiller.belgeCercevesi}
          onLoad={(olay) => boyuOlc(olay.currentTarget)}
        />
      </div>
    </div>
  );
}
