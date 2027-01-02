import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { use, useCallback, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { CUBUK_KURALLARI, kararVer } from '@/tasarim/sistem/kurallar';
import { kisaAd } from '@/katalog/kisaAd';
import { GeriBaglantisi } from '../parcalar';
import stiller from './AltEylemCubugu.module.css';
import { useKlavyePayi } from './useKlavyePayi';
import {
  AltCubukYuvasi,
  AnaEylemBildirimi,
  CubukGerisiBaglami,
  useAltCubukYuvasi,
  type AdimGerisi,
} from './yuva';

export interface GeriYolu {
  adres: string;
  metin: string;
}

/**
 * Sayfanın ana düğmesini telefonda alt çubuğa taşır. Düğme sayfada ikinci kez çizilmez.
 * Çubuk yoksa düğme yerinde kalır. Örneğin masaüstünde ve "Liste ve ayrıntı" görünümünde böyledir.
 */
export function SabitAnaEylem({ children }: { children: ReactNode }) {
  const yuva = useAltCubukYuvasi();
  const bildir = use(AnaEylemBildirimi);
  const dolu = Boolean(children);
  // Boyamadan önce bildirilir. Çubuk sonradan belirip sayfayı kaydırmaz.
  useLayoutEffect(() => {
    if (!dolu || !bildir) return undefined;
    bildir(1);
    return () => bildir(-1);
  }, [bildir, dolu]);
  return yuva ? createPortal(children, yuva) : children;
}

/** Ana düğmenin yanındaki kısa parça. Telefondaki çubukta ikisi tek satırda durur. */
export function CubukSatiri({ children }: { children: ReactNode }) {
  return <div className={stiller.yanYana}>{children}</div>;
}

/** Telefondaki alt çubuk. Ekran klavyesi açılınca klavyenin üstüne çıkar. */
function Cubuk({
  geri,
  adimGerisi,
  yuvaVer,
}: {
  geri: GeriYolu;
  /** Çok adımlı sayfanın ilk adımından sonra doludur. */
  adimGerisi: AdimGerisi | null;
  yuvaVer: (oge: HTMLElement | null) => void;
}) {
  const cubuk = useKlavyePayi<HTMLDivElement>();
  return (
    <div
      ref={cubuk}
      className={stiller.cubuk}
      data-kabuk-cubugu="alt"
      data-parca="alt-eylem-cubugu"
    >
      {adimGerisi ? (
        <button
          type="button"
          className={stiller.geri}
          aria-label={adimGerisi.metin}
          onClick={adimGerisi.git}
        >
          <ArrowLeftOutlined aria-hidden="true" />
          <span>{kisaAd(adimGerisi.metin)}</span>
        </button>
      ) : (
        <Link to={geri.adres} className={stiller.geri} aria-label={geri.metin}>
          <ArrowLeftOutlined aria-hidden="true" />
          <span>{kisaAd(geri.metin)}</span>
        </Link>
      )}
      <div ref={yuvaVer} className={stiller.eylem} />
    </div>
  );
}

/**
 * Uzun sayfaların iskeleti. Telefonda geri bağlantısı ve ana düğme altta sabit durur.
 * Masaüstünde geri bağlantısı başlığın üstündedir. `ust` değeri başlığa verilir.
 */
export function AltCubukluSayfa({
  geri,
  className,
  hazir = true,
  bekliyor = false,
  children,
}: {
  geri: GeriYolu;
  /** Kayıt bulunamadıysa ya da açılamadıysa yanlıştır. O zaman dönüş yolu sayfanın içindedir. */
  hazir?: boolean;
  /** Veri gelirken ana düğme henüz yoktur. Çubuk yerini korur. */
  bekliyor?: boolean;
  className?: string;
  children: (ust: ReactNode) => ReactNode;
}) {
  const telefonda = useYerlesim() === 'telefon';
  const [yuva, setYuva] = useState<HTMLElement | null>(null);
  const [anaSayisi, setAnaSayisi] = useState(0);
  const [adimGerisi, setAdimGerisi] = useState<AdimGerisi | null>(null);
  const bildir = useCallback((fark: 1 | -1) => setAnaSayisi((sayi) => sayi + fark), []);
  const anaVar = bekliyor || anaSayisi > 0;
  const cubuklu = kararVer(CUBUK_KURALLARI, { telefonda, hazir, anaVar }) === 'goster';
  return (
    <AnaEylemBildirimi value={bildir}>
      <AltCubukYuvasi value={cubuklu ? yuva : null}>
        <CubukGerisiBaglami value={setAdimGerisi}>
          <div className={className}>
            {children(cubuklu ? undefined : <GeriBaglantisi {...geri} />)}
            {cubuklu ? <Cubuk geri={geri} adimGerisi={adimGerisi} yuvaVer={setYuva} /> : null}
          </div>
        </CubukGerisiBaglami>
      </AltCubukYuvasi>
    </AnaEylemBildirimi>
  );
}
