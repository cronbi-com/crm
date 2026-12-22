import { useId, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { DOSYA_KABUL } from '../useBelgeler';
import stiller from './YuklemeAlani.module.css';

export interface YuklemeAlaniOzellikleri {
  dosyaAdi: string | null;
  hata: string | null;
  yukleniyor: boolean;
  dosyaSec: (dosya: File | null) => void;
  yukle: () => void;
}

/**
 * Faturayı seçme ve yükleme alanı.
 * Gerçek dosya girdisi görsel olarak gizlidir ama klavyeyle odaklanır.
 * Görünen etiket ikincil düğme gibi çizilir.
 */
export function YuklemeAlani({
  dosyaAdi,
  hata,
  yukleniyor,
  dosyaSec,
  yukle,
}: YuklemeAlaniOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const girdiKimligi = useId();
  const yardimKimligi = useId();
  const secimKimligi = useId();
  const hataKimligi = useId();

  function degisti(olay: ChangeEvent<HTMLInputElement>) {
    dosyaSec(olay.target.files?.[0] ?? null);
  }

  const aciklayanlar = [yardimKimligi, secimKimligi, hata ? hataKimligi : null]
    .filter(Boolean)
    .join(' ');

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {t('belgeler:yukleme.baslik')}
      </h2>
      <p id={yardimKimligi} className={stiller.yardim}>
        {t('belgeler:yukleme.yardim')}
      </p>
      <div className={stiller.secim}>
        <input
          id={girdiKimligi}
          type="file"
          accept={DOSYA_KABUL}
          className={stiller.girdi}
          onChange={degisti}
          aria-describedby={aciklayanlar}
          aria-invalid={hata ? true : undefined}
        />
        <label htmlFor={girdiKimligi} className={stiller.dosyaDugmesi}>
          {t('belgeler:yukleme.dosyaSecin')}
        </label>
        <p id={secimKimligi} className={stiller.secilen}>
          {dosyaAdi
            ? t('belgeler:yukleme.secilen', { ad: dosyaAdi })
            : t('belgeler:yukleme.secilmedi')}
        </p>
      </div>
      <div aria-live="polite" className={stiller.ileti} id={hataKimligi}>
        {hata ? <UyariKutusu>{hata}</UyariKutusu> : null}
      </div>
      <div className={stiller.eylem}>
        <AnaDugme onClick={yukle} loading={yukleniyor} aria-busy={yukleniyor || undefined}>
          {t('belgeler:yukleme.dugme')}
        </AnaDugme>
        {yukleniyor ? (
          <p className={stiller.yardim} role="status">
            {t('belgeler:yukleme.yukleniyor')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
