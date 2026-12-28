import { Radio } from 'antd';
import { useEffect, useId, useRef } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import crm from '../ortak/crm.module.css';
import { paraMetni } from '../ortak/model';
import { useIzinler } from '../ortak/useIzinler';
import type { AcikTeklif, Teklif, TeklifOnizleme } from '../sorgular';
import karar from './TeklifKarari.module.css';
import stiller from './Paketler.module.css';

export type Paket = AcikTeklif['onay']['paketler'][number];

/** Seçenekli teklifin paketleri. Fiyatı ve notları sunucu yazar. Tek toplamlı teklifte liste boştur. */
export function teklifPaketleri(hesap: TeklifOnizleme): Paket[] {
  if (hesap.sunum !== 'secenek') return [];
  return hesap.kalemler.map((k, i) => ({
    sira: k.sira ?? i + 1,
    ad: k.urun_adi,
    fiyat_metni: k.fiyat_metni ?? '',
    notlar: k.notlar ?? [],
    ozellikler: k.ozellikler,
  }));
}

/** Teklifin tutarını anlatan tek cümle. Seçenekli teklifte toplam yazılmaz. */
export function tutarCumlesi(
  t: TFunction,
  teklif: TeklifOnizleme & { secilen_paket?: number | null },
): string {
  if (teklif.genel_toplam !== null) {
    return t('crm:teklif.toplam', { tutar: paraMetni(teklif.genel_toplam, teklif.para_birimi) });
  }
  const paketler = teklifPaketleri(teklif);
  const secilen = paketler.find((p) => p.sira === teklif.secilen_paket);
  return secilen
    ? t('crm:teklif.paket.secilen', { ad: secilen.ad, fiyat: secilen.fiyat_metni })
    : t('crm:teklif.paket.sayi', { sayi: paketler.length });
}

/** Teklif listesinde ve fırsatta duran özet: tutar cümlesi. Paket seçilmediyse paketlerin fiyatları da yazar. */
export function TeklifTutari({ teklif }: { teklif: Teklif }) {
  const { t } = useTranslation();
  const paketler = teklif.secilen_paket === null ? teklifPaketleri(teklif) : [];
  return (
    <>
      <p className={crm.cumle}>{tutarCumlesi(t, teklif)}</p>
      {paketler.length > 0 ? (
        <ul className={stiller.fiyatlar} aria-label={t('crm:teklif.paket.liste')}>
          {paketler.map((p) => (
            <li key={p.sira} className={crm.cumle}>
              {t('crm:teklif.paket.fiyati', { ad: p.ad, fiyat: p.fiyat_metni })}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function PaketIci({ paket, ozellikli }: { paket: Paket; ozellikli: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.ic}>
      <span className={stiller.ad}>{paket.ad}</span>
      <span className={stiller.fiyat}>{paket.fiyat_metni}</span>
      {paket.notlar.map((not) => (
        <span key={not}>{not}</span>
      ))}
      {ozellikli && paket.ozellikler.length > 0 ? (
        <ul
          className={crm.ozellikListesi}
          aria-label={t('crm:teklif.ozellikler', { urun: paket.ad })}
        >
          {paket.ozellikler.map((ozellik) => (
            <li key={ozellik}>{ozellik}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Paketlerin okunur listesi. Teklif formundaki hesapta ve teklif sayfasında durur. */
export function PaketListesi({
  paketler,
  secilen,
}: {
  paketler: readonly Paket[];
  secilen: number | null;
}) {
  const { t } = useTranslation();
  return (
    <ul className={stiller.liste} aria-label={t('crm:teklif.paket.liste')}>
      {paketler.map((paket) => (
        <li key={paket.sira} className={stiller.paket} data-paket={paket.sira}>
          {paket.sira === secilen ? (
            <p className={crm.cumle}>{t('crm:teklif.paket.secildi')}</p>
          ) : null}
          <PaketIci paket={paket} ozellikli />
        </li>
      ))}
    </ul>
  );
}

/** Tek paket seçtiren radyo grubu. Hiçbir paket önceden seçili gelmez. */
export function PaketSecimi({
  soru,
  paketler,
  secilen,
  sec,
  hata,
  uyariSirasi = 0,
  mesgul,
  ozellikli = false,
}: {
  soru: string;
  paketler: readonly Paket[];
  secilen: number | null;
  sec: (sira: number) => void;
  hata: string | null;
  /** Aynı uyarı yeniden çıkınca artar. Odak yeniden ilk pakete gider. */
  uyariSirasi?: number;
  mesgul: boolean;
  /** Doğruysa paketin özellikleri de yazar. */
  ozellikli?: boolean;
}) {
  const kimlik = useId();
  const kutu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Uyarı seçeneklerin üstünde durur. Odak ilk pakete geçer, kullanıcı hemen seçer.
    if (hata) kutu.current?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
  }, [hata, uyariSirasi]);
  return (
    <div ref={kutu} className={karar.alan}>
      <p id={kimlik} className={`${crm.cumle} ${karar.etiket}`}>
        {soru}
      </p>
      {hata ? (
        <p id={`${kimlik}-hata`} className={crm.hataSatiri} role="alert">
          {hata}
        </p>
      ) : null}
      <Radio.Group
        className={stiller.liste}
        aria-labelledby={kimlik}
        aria-describedby={hata ? `${kimlik}-hata` : undefined}
        aria-invalid={hata ? true : undefined}
        value={secilen}
        disabled={mesgul}
        onChange={(olay) => sec(Number(olay.target.value))}
      >
        {paketler.map((paket) => (
          <Radio
            key={paket.sira}
            value={paket.sira}
            className={`${stiller.paket} ${stiller.secenek}`}
          >
            <PaketIci paket={paket} ozellikli={ozellikli} />
          </Radio>
        ))}
      </Radio.Group>
    </div>
  );
}

/** Fiyatı 0 olan ürünlerin adları. */
function fiyatsizUrunler(hesap: TeklifOnizleme): string[] {
  return [...new Set(hesap.kalemler.filter((k) => k.birim_fiyat === 0).map((k) => k.urun_adi))];
}

/** Ürünün fiyatı var, ama iskonto paketi 0 TL yapıyor. Tek toplamlı teklifte bu serbesttir. */
function iskontoylaBiten(hesap: TeklifOnizleme): string[] {
  if (hesap.sunum !== 'secenek') return [];
  const bitenler = hesap.kalemler.filter((k) => k.haric_tutar === 0 && k.birim_fiyat !== 0);
  return [...new Set(bitenler.map((k) => k.urun_adi))];
}

/** Paketli teklifte 0 TL olan paket varsa teklif gönderilemez. Kuralı sunucu da uygular. */
export function fiyatEngeli(hesap: TeklifOnizleme): boolean {
  if (hesap.sunum !== 'secenek') return false;
  return fiyatsizUrunler(hesap).length + iskontoylaBiten(hesap).length > 0;
}

/** Teklifin yeri: kaydedilmemiş form, düzenlenen taslak ya da yalnız kopyalanabilen teklif. */
type TeklifYeri = 'form' | 'taslak' | 'gonderildi';

/** 0 TL engelini kaldıran işler. Uyarı ve kapalı düğmelerin nedeni aynı işleri aynı sözle yazar. */
function engelAdimlari(
  t: TFunction,
  hesap: TeklifOnizleme,
  kayit: TeklifYeri,
  urunYonetebilir: boolean,
): string[] {
  const sonAdim = {
    form: t('crm:teklif.fiyatsiz.formuAcin'),
    taslak: t('crm:teklif.fiyatsiz.duzenleyin'),
    gonderildi: t('crm:teklif.fiyatsiz.kopyalayin'),
  };
  const iskontoAdimi = {
    form: t('crm:teklif.fiyatsiz.iskonto.form'),
    taslak: t('crm:teklif.fiyatsiz.iskonto.taslak'),
    gonderildi: t('crm:teklif.fiyatsiz.iskonto.gonderildi'),
  };
  return [
    ...(fiyatsizUrunler(hesap).length > 0
      ? [
          urunYonetebilir
            ? t('crm:teklif.fiyatsiz.fiyatiYazin')
            : t('crm:teklif.fiyatsiz.haberVerin'),
          sonAdim[kayit],
        ]
      : []),
    ...(iskontoylaBiten(hesap).length > 0 ? [iskontoAdimi[kayit]] : []),
  ];
}

/** Kapalı düğmelerin kısa nedeni. İşi kullanıcının yetkisine ve engelin nedenine göre söyler. */
export function useEngelMetinleri(hesap: TeklifOnizleme, kayit: TeklifYeri) {
  const { t } = useTranslation();
  const { urunYonetebilir } = useIzinler();
  const fiyatYok = fiyatsizUrunler(hesap).length > 0;
  const nedenler = [
    ...(fiyatYok ? [t('crm:teklif.fiyatsiz.neden')] : []),
    ...(iskontoylaBiten(hesap).length > 0 ? [t('crm:teklif.fiyatsiz.iskonto.neden')] : []),
  ];
  const isler = [...nedenler, ...engelAdimlari(t, hesap, kayit, urunYonetebilir)].join(' ');
  return {
    dugmeler:
      kayit === 'gonderildi'
        ? `${isler} ${t('crm:teklif.fiyatsiz.artikDuzenlenmez')}`
        : `${isler} ${t('crm:teklif.fiyatsiz.dugmelerAcilir')}`,
    durum: `${isler} ${t('crm:teklif.fiyatsiz.dugmeAcilir')}`,
    /** Telefonun alt çubuğunda duran en kısa metin: ilk iş. */
    cubuk: fiyatYok
      ? urunYonetebilir
        ? t('crm:teklif.fiyatsiz.cubuk.fiyatiYazin')
        : t('crm:teklif.fiyatsiz.cubuk.haberVerin')
      : t('crm:teklif.fiyatsiz.cubuk.iskonto'),
  };
}

/**
 * Fiyatı 0 olan ürün için uyarı ve yapılacak adımlar.
 * Tek toplamlı teklifte ürün bilerek ücretsiz olabilir, o teklif gönderilir. Paketli teklif gönderilmez.
 */
export function FiyatsizUyarisi({ hesap, kayit }: { hesap: TeklifOnizleme; kayit: TeklifYeri }) {
  const { t } = useTranslation();
  const { urunYonetebilir } = useIzinler();
  const adlar = fiyatsizUrunler(hesap);
  const iskontolular = iskontoylaBiten(hesap);
  if (adlar.length + iskontolular.length === 0) return null;
  return (
    <UyariKutusu>
      {adlar.map((urun) => (
        <p key={urun} className={crm.cumle}>
          {t('crm:teklif.fiyatsiz.urun', { urun })}
        </p>
      ))}
      {iskontolular.map((paket) => (
        <p key={paket} className={crm.cumle}>
          {t('crm:teklif.fiyatsiz.iskonto.paket', { paket })}
        </p>
      ))}
      <p className={crm.cumle}>
        {fiyatEngeli(hesap) ? t('crm:teklif.fiyatsiz.engel') : t('crm:teklif.fiyatsiz.serbest')}
      </p>
      <ol className={stiller.kosullar} aria-label={t('crm:teklif.fiyatsiz.adimlar')}>
        {engelAdimlari(t, hesap, kayit, urunYonetebilir).map((adim) => (
          <li key={adim}>{adim}</li>
        ))}
      </ol>
    </UyariKutusu>
  );
}
