import { useRef, type ReactNode, type Ref } from 'react';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';

/**
 * Fotoğraf seçtiren düğme. `kamera` telefonda arka kamerayı doğrudan açar.
 * Kişi kameradan vazgeçerse hiçbir şey değişmez.
 */
export function FotografSecici({
  secildi,
  bekliyor = false,
  kamera = false,
  coklu = false,
  ana = false,
  block = false,
  disabled = false,
  className,
  icon,
  ref,
  children,
  ...kalan
}: {
  secildi: (dosyalar: File[]) => void;
  bekliyor?: boolean;
  kamera?: boolean;
  coklu?: boolean;
  /** Ekranın tek ana düğmesidir. */
  ana?: boolean;
  /** Düğme satırın tamamını kaplar. */
  block?: boolean;
  disabled?: boolean | undefined;
  className?: string | undefined;
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement | HTMLAnchorElement>;
  children: ReactNode;
  'aria-label'?: string | undefined;
}) {
  const girdi = useRef<HTMLInputElement>(null);
  const dugme = {
    ...kalan,
    block,
    disabled,
    className,
    icon,
    loading: bekliyor,
    onClick: () => girdi.current?.click(),
    children,
  };
  return (
    <>
      <input
        ref={girdi}
        type="file"
        accept="image/*"
        capture={kamera ? 'environment' : undefined}
        multiple={coklu}
        hidden
        data-alan={kamera ? 'kamera' : 'fotograf'}
        onChange={(olay) => {
          const dosyalar = [...(olay.target.files ?? [])];
          olay.target.value = '';
          if (dosyalar.length > 0) secildi(dosyalar);
        }}
      />
      {ana ? <AnaDugme {...dugme} /> : <IkincilDugme {...dugme} ref={ref} />}
    </>
  );
}
