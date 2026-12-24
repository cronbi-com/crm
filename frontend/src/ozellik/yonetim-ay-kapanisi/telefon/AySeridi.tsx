import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi, tarih } from '@/uygulama/bicim';
import type { TakvimGunu } from '../useTakvim';
import stiller from './telefon.module.css';

const kisaGun = new Intl.DateTimeFormat('tr-TR', { weekday: 'short' });

export interface AySeridiOzellikleri {
  /** Ekranda okunan ay adı. Örnek: "Kasım 2026". */
  ayAdi: string;
  gunler: TakvimGunu[];
  seciliGun: string | null;
  gunSec: (tarih: string) => void;
}

/**
 * Ayın günleri yan yana. Olaylı günün altında renkli noktalar durur.
 * Yalnız olaylı gün düğmedir. Olaysız gün düz metindir.
 * Şerit açılınca bugün ya da ilk olaylı gün görünür alana gelir.
 */
export function AySeridi({ ayAdi, gunler, seciliGun, gunSec }: AySeridiOzellikleri) {
  const { t } = useTranslation();
  const seritRef = useRef<HTMLOListElement>(null);
  const hedef =
    gunler.find((g) => g.tarih === seciliGun) ??
    gunler.find((g) => g.bugun) ??
    gunler.find((g) => g.olaySayisi > 0);
  const hedefTarih = hedef?.tarih ?? null;

  useEffect(() => {
    const serit = seritRef.current;
    if (!serit || !hedefTarih) return;
    const oge = serit.querySelector<HTMLElement>(`[data-tarih="${hedefTarih}"]`);
    if (!oge) return;
    serit.scrollLeft =
      oge.offsetLeft - serit.offsetLeft - serit.clientWidth / 2 + oge.offsetWidth / 2;
  }, [hedefTarih]);

  return (
    <ol
      ref={seritRef}
      className={stiller.serit}
      aria-label={t('yonetim-ay-kapanisi:takvim.serit.ad', { ay: ayAdi })}
    >
      {gunler.map((gun) => {
        const icerik = (
          <>
            <span className={stiller.gunAdi} aria-hidden="true">
              {kisaGun.format(new Date(`${gun.tarih}T12:00:00`))}
            </span>{' '}
            <span className={stiller.gunNo} aria-hidden="true">
              {gun.gunNo}
            </span>
            <span className={stiller.noktalar} aria-hidden="true">
              {gun.kumeler.map((k) => (
                <span key={k} className={stiller.nokta} data-kume={k} />
              ))}
            </span>
          </>
        );
        const ortak = {
          className: stiller.gun,
          'data-tarih': gun.tarih,
          'data-bugun': gun.bugun ? 'evet' : undefined,
          'data-secili': gun.tarih === seciliGun ? 'evet' : undefined,
        };
        return (
          <li key={gun.tarih}>
            {gun.olaySayisi > 0 ? (
              <button
                type="button"
                {...ortak}
                // Okunan ad, düğmede görünen "Per 1" yazısıyla başlar. Sesle komut veren kişi
                // düğmeyi gördüğü yazıyla çağırabilir.
                aria-label={`${kisaGun.format(new Date(`${gun.tarih}T12:00:00`))} ${gun.gunNo}, ${t(
                  'yonetim-ay-kapanisi:takvim.serit.gunOlayli',
                  { tarih: tarih(gun.tarih), sayi: sayi(gun.olaySayisi) },
                )}`}
                aria-current={gun.bugun ? 'date' : undefined}
                onClick={() => gunSec(gun.tarih)}
              >
                {icerik}
              </button>
            ) : (
              <span
                {...ortak}
                role="img"
                aria-label={t('yonetim-ay-kapanisi:takvim.serit.gunOlaysiz', {
                  tarih: tarih(gun.tarih),
                })}
                aria-current={gun.bugun ? 'date' : undefined}
              >
                {icerik}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
