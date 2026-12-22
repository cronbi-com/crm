import { useEffect, useRef, useState, type ReactNode } from 'react';
import stiller from './Gecis.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

/** Çıkan içeriğin ekranda kalma süresi. CSS'teki sahne kapanış süresiyle aynıdır. */
const CIKIS_SURESI = 380;

export interface GecisOzellikleri {
  /** İçeriğin kimliği. Kimlik değişince eski içerik çıkar, yenisi girer. */
  anahtar: string;
  /**
   * "panel": yan panel içeriği sağdan kayarak girer, sola kayarak çıkar.
   * "icerik": sayfa içeriği aşağıdan yükselerek ve açılarak girer.
   */
  tur?: 'panel' | 'icerik';
  children: ReactNode;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/**
 * Ana geçiş parçası. Seçim ya da içerik değişince hareket bu parçadan gelir.
 * Hareket yavaş başlar, yavaş biter (easeInOut). Saydamlık geçişi yoktur.
 * Eğri ve süreler hareket tokenlarındandır. Az hareket tercihinde içerik hemen değişir.
 */
export function Gecis({ anahtar, tur = 'panel', children, ai }: GecisOzellikleri) {
  const [cikan, setCikan] = useState<{ anahtar: string; icerik: ReactNode } | null>(null);
  const onceki = useRef<{ anahtar: string; icerik: ReactNode }>({ anahtar, icerik: children });
  const zamanlayici = useRef<ReturnType<typeof setTimeout> | null>(null);

  /*
   * Kimlik değişince eski içerik çıkış süresi kadar kalır, sonra silinir.
   * İçerik çıkış sırasında yeniden çizilse de sayaç sıfırlanmaz. Böylece eski içerik takılı kalmaz.
   */
  useEffect(() => {
    if (onceki.current.anahtar !== anahtar) {
      setCikan(onceki.current);
      if (zamanlayici.current) clearTimeout(zamanlayici.current);
      zamanlayici.current = setTimeout(() => {
        zamanlayici.current = null;
        setCikan(null);
      }, CIKIS_SURESI);
    }
    onceki.current = { anahtar, icerik: children };
  }, [anahtar, children]);

  useEffect(
    () => () => {
      if (zamanlayici.current) clearTimeout(zamanlayici.current);
    },
    [],
  );

  return (
    <div
      className={stiller.kap}
      data-tur={tur}
      {...aiOznitelikleri('gecis', ai, tanim.ai.eylemler)}
    >
      {cikan ? (
        <div key={`cikan-${cikan.anahtar}`} className={stiller.cikan} aria-hidden="true" inert>
          {cikan.icerik}
        </div>
      ) : null}
      <div key={anahtar} className={stiller.giren}>
        {children}
      </div>
    </div>
  );
}
