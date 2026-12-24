import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { AsistanGeriBildirimi } from '@/baglanti/asistan';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { GeriBildirim, type GeriBildirimMetinleri } from '@/katalog/GeriBildirim';
import { KaynakListesi } from '@/katalog/KaynakListesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { KoyuBolum } from '@/tasarim/KoyuBolum';
import { tarihGunu } from '@/uygulama/bicim';
import { AsistanKartlari } from '../kartlar/AsistanKartlari';
import type { Mesaj } from '../model/konusmaDeposu';
import { AracAdimlari } from './AracAdimlari';
import { CevapMetni } from './CevapMetni';
import { KararNoktasi } from './KararNoktasi';
import stiller from './parcalar.module.css';

/** Geri bildirim parçasının metinleri. Çeviri anahtarları düz yazılır. */
function geriBildirimMetinleri(t: TFunction): GeriBildirimMetinleri {
  return {
    soru: t('asistan:geriBildirim.soru'),
    iyi: t('asistan:geriBildirim.iyi'),
    kotu: t('asistan:geriBildirim.kotu'),
    nedenEtiketi: t('asistan:geriBildirim.nedenEtiketi'),
    nedenGonder: t('asistan:geriBildirim.nedenGonder'),
    alindi: t('asistan:geriBildirim.alindi'),
    nedenAlindi: t('asistan:geriBildirim.nedenAlindi'),
    hata: t('asistan:geriBildirim.hata'),
  };
}

/**
 * Asistanın bir cevabı. Önce cevap metni gelir. Altında kaynaklar, karar noktası ve kartlar durur.
 * Asistanın baktığı veriler en altta kapalı durur. Cevap hazırlanırken bu liste tek başına ve açıktır.
 * En son cevap ekranın tek koyu bölümüdür. Önceki cevaplar açık kalır.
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
  const uretim =
    cevap.uretim === 'yapay_zeka'
      ? { ad: t('asistan:etiket.yapayZeka'), aciklama: t('asistan:etiket.yapayZekaAciklama') }
      : { ad: t('asistan:etiket.kural'), aciklama: t('asistan:etiket.kuralAciklama') };
  const govde = (
    <div className={stiller.cevapGovdesi}>
      <CevapMetni metin={cevap.metin} />
      {cevap.uretim ? (
        <p className={stiller.uretim}>
          <span className={stiller.uretimAdi}>{uretim.ad}</span> {uretim.aciklama}
        </p>
      ) : null}
      {cevap.zaman ? (
        <p className={stiller.uretim}>
          {t('asistan:panel.zaman', { tarih: tarihGunu(cevap.zaman) })}
        </p>
      ) : null}
    </div>
  );
  return (
    <div className={stiller.mesaj} ref={kok}>
      {cevap.metin === '' && cevap.adimlar.length > 0 ? (
        <AracAdimlari adimlar={cevap.adimlar} surer={!cevap.bitti} />
      ) : null}
      {cevap.metin === '' ? null : son ? (
        <KoyuBolum etiket={t('asistan:panel.cevapBasligi')}>{govde}</KoyuBolum>
      ) : (
        <section aria-label={t('asistan:panel.cevapBasligi')} className={stiller.acikCevap}>
          {govde}
        </section>
      )}
      <KaynakListesi
        baslik={t('asistan:kaynak.baslik', { sayi: cevap.kaynaklar.length })}
        aciklama={t('asistan:kaynak.aciklama')}
        kaynaklar={cevap.kaynaklar}
      />
      <KararNoktasi kararlar={cevap.kararlar} />
      <AsistanKartlari kartlar={cevap.kartlar} onek={mesaj.kimlik} />
      {cevap.metin !== '' && cevap.adimlar.length > 0 ? (
        <AracAdimlari adimlar={cevap.adimlar} surer={false} />
      ) : null}
      {cevap.hata ? <UyariKutusu>{cevap.hata.mesaj}</UyariKutusu> : null}
      {mesaj.durum === 'hata' && !cevap.hata ? (
        <UyariKutusu>{mesaj.hataMetni ?? t('asistan:panel.hata')}</UyariKutusu>
      ) : null}
      {cevap.sonuc === 'durduruldu' ? (
        <BilgiKutusu>{t('asistan:panel.durdurulduAciklama')}</BilgiKutusu>
      ) : null}
      {geriBildirim && tamam && cevap.metin !== '' ? (
        <GeriBildirim
          metinler={geriBildirimMetinleri(t)}
          gonder={(deger, neden) =>
            geriBildirim({
              mesaj: cevap.calismaKodu ?? mesaj.kimlik,
              deger,
              ...(neden ? { neden } : {}),
            })
          }
        />
      ) : null}
    </div>
  );
}
