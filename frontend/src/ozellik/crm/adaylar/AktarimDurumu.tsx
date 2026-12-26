import { Link } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import ortak from '../ortak/crm.module.css';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import stiller from './AktarimDurumu.module.css';
import type { AktarimIsiModeli } from './useAktarimIsi';

/** Arka planda süren ya da biten aktarımın ilerlemesi, sayıları ve eklenmeyen satırları. */
export function AktarimDurumu({
  model,
  listeAdresi,
  listeyeDon,
}: {
  model: AktarimIsiModeli;
  listeAdresi: string;
  listeyeDon: string;
}) {
  const { t } = useTranslation();
  const kutu = useRef<HTMLDivElement>(null);
  const { is, yeniBasladi } = model;
  // Aktarım başlayınca form kaybolur. Odak ilerlemenin olduğu bölüme geçer.
  useEffect(() => {
    if (yeniBasladi) kutu.current?.focus();
  }, [yeniBasladi]);

  if (!is) return null;
  return (
    <div ref={kutu} tabIndex={-1} className={stiller.kutu}>
      <Bolum baslik={is.bitti ? t('crm:aktarim.is.sonuc') : t('crm:aktarim.is.baslik')}>
        <p className={ortak.cumle}>{is.baslik}</p>
        <p className={ortak.ikincilCumle}>{is.baslangic}</p>
        <div role="status" className={ortak.etiketler}>
          <DurumEtiketi durum={is.etiket} metin={is.durumAdi} />
        </div>
        <div
          role="progressbar"
          aria-label={t('crm:aktarim.is.baslik')}
          aria-valuenow={is.yuzde}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={is.ilerleme}
          className={stiller.cubuk}
        >
          <div className={stiller.dolu} style={{ inlineSize: `${is.yuzde}%` }} />
        </div>
        <p className={ortak.cumle}>{is.cumle}</p>
        <Bilgiler bilgiler={is.sayilar} />
        {is.durdu ? (
          <div className={ortak.eylemler}>
            <AnaDugme loading={model.devamBekliyor} onClick={model.devamEt}>
              {t('crm:aktarim.is.devam')}
            </AnaDugme>
          </div>
        ) : null}
        {model.hata ? <UyariKutusu>{model.hata}</UyariKutusu> : null}
        {is.bitti ? (
          <Link to={listeAdresi} className={ortak.kayitBaglantisi}>
            {listeyeDon}
          </Link>
        ) : null}
        {is.sorunlar.length > 0 ? (
          <details>
            <summary className={stiller.sorunBasligi}>{t('crm:aktarim.is.sorunlar')}</summary>
            {is.fazlaSorun ? <p className={ortak.ikincilCumle}>{is.fazlaSorun}</p> : null}
            <ol className={ortak.huniAdimlari} aria-label={t('crm:aktarim.is.sorunlar')}>
              {is.sorunlar.map((satir) => (
                <li key={satir.sira} className={ortak.huniAdimi}>
                  <h3 className={ortak.kartAdi}>{satir.baslik}</h3>
                  {satir.ad ? <p className={ortak.cumle}>{satir.ad}</p> : null}
                  <p className={ortak.ikincilCumle}>{satir.cumle}</p>
                </li>
              ))}
            </ol>
          </details>
        ) : null}
      </Bolum>
    </div>
  );
}
