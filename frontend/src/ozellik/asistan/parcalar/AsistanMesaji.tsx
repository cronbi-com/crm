import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { AsistanGeriBildirimi } from '@/baglanti/asistan';
import { AiKarakteri } from '@/katalog/AiKarakteri';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { tarih } from '@/uygulama/bicim';
import { AsistanKartlari } from '../kartlar/AsistanKartlari';
import type { Mesaj } from '../model/konusmaDeposu';
import { AracAdimlari } from './AracAdimlari';
import { CevapAltligi } from './CevapAltligi';
import { CevapMetni } from './CevapMetni';
import { KararNoktasi } from './KararNoktasi';
import stiller from './parcalar.module.css';

/**
 * Asistanın bir cevabı. Cevap kutusuz düz yazıdır. Başında asistanın simgesi durur.
 * Metnin altında cevabı kimin ürettiği ve verinin günü yazar. Sonra karar noktası ve kartlar gelir.
 * Kaynaklar, bakılan veriler ve geri bildirim en alttaki küçük satırdadır.
 * Cevap hazırlanırken bakılan veriler tek başına görünür.
 */
export function AsistanMesaji({
  mesaj,
  son,
  geriBildirim,
}: {
  mesaj: Mesaj;
  son: boolean;
  /** Verilirse biten cevabın altında "Faydalı" ve "Faydalı değil" düğmeleri durur. */
  geriBildirim?: ((bildirim: AsistanGeriBildirimi) => Promise<void>) | null;
}) {
  const { t } = useTranslation();
  const kok = useRef<HTMLDivElement>(null);
  const tamam = mesaj.durum === 'tamam';
  // Cevap bitince cevabın başı görünür alana gelir. Kaydırma animasyonsuzdur.
  useEffect(() => {
    if (son && tamam) kok.current?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
  }, [son, tamam]);
  const cevap = mesaj.cevap;
  const bos = !cevap || (cevap.metin === '' && cevap.adimlar.length === 0);
  if (mesaj.durum === 'hata' && bos) {
    return <UyariKutusu>{mesaj.hataMetni ?? t('asistan:panel.hata')}</UyariKutusu>;
  }
  if (!cevap) return null;
  return (
    <div className={stiller.mesaj} ref={kok}>
      <p className={stiller.konusan}>
        <AiKarakteri boyut="kucuk" bakiyor={!cevap.bitti} dikkat={false} />
        <span>{t('asistan:panel.asistan')}</span>
      </p>
      {cevap.metin === '' ? (
        cevap.adimlar.length > 0 ? (
          <AracAdimlari adimlar={cevap.adimlar} />
        ) : null
      ) : (
        <section aria-label={t('asistan:panel.cevapBasligi')} className={stiller.cevap}>
          <CevapMetni metin={cevap.metin} />
          {cevap.uretim || cevap.zaman ? (
            <p className={stiller.kunye}>
              {cevap.uretim ? (
                <span className={stiller.uretimAdi}>
                  {cevap.uretim === 'yapay_zeka'
                    ? t('asistan:etiket.yapayZeka')
                    : t('asistan:etiket.kural')}
                </span>
              ) : null}{' '}
              {cevap.zaman ? (
                <span>{t('asistan:panel.zaman', { tarih: tarih(cevap.zaman) })}</span>
              ) : null}
            </p>
          ) : null}
        </section>
      )}
      <KararNoktasi kararlar={cevap.kararlar} />
      <AsistanKartlari kartlar={cevap.kartlar} onek={mesaj.kimlik} />
      {cevap.hata ? <UyariKutusu>{cevap.hata.mesaj}</UyariKutusu> : null}
      {mesaj.durum === 'hata' && !cevap.hata ? (
        <UyariKutusu>{mesaj.hataMetni ?? t('asistan:panel.hata')}</UyariKutusu>
      ) : null}
      {cevap.sonuc === 'durduruldu' ? (
        <BilgiKutusu>{t('asistan:panel.durdurulduAciklama')}</BilgiKutusu>
      ) : null}
      {cevap.metin === '' ? null : (
        <CevapAltligi
          mesajKimligi={mesaj.kimlik}
          cevap={cevap}
          geriBildirim={tamam ? (geriBildirim ?? null) : null}
        />
      )}
    </div>
  );
}
