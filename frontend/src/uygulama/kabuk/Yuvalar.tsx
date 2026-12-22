import { createElement } from 'react';
import { useYuva, type YuvaAdi } from '@/uygulama/yuvalar';

/**
 * Kabuğun yuvaları.
 * Yuvaya kayıtlı bileşen yoksa hiçbir şey çizilmez.
 * Bileşen boş dönerse sarmalayıcı `temel.css` kuralıyla gizlenir.
 */
function Yuva({ ad, className }: { ad: YuvaAdi; className?: string }) {
  const Bilesen = useYuva(ad);
  if (!Bilesen) {
    return null;
  }
  return (
    <div className={className} data-yuva={ad}>
      {createElement(Bilesen)}
    </div>
  );
}

export function IntentSurfaceSlot({ className }: { className?: string }) {
  return <Yuva ad="niyet-yuzeyi" className={className} />;
}

export function RunStripSlot({ className }: { className?: string }) {
  return <Yuva ad="calisma-seridi" className={className} />;
}

export function KararKuyruguSlot({ className }: { className?: string }) {
  return <Yuva ad="karar-kuyrugu" className={className} />;
}

export function InspectorSlot({ className }: { className?: string }) {
  return <Yuva ad="denetci" className={className} />;
}
