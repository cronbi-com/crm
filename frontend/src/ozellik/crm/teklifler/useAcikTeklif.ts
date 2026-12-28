/**
 * Açık teklif sayfasının ViewModel kancası.
 *
 * Müşteri teklifin web bağlantısını oturum açmadan açar. Belgeyi ve geçerlilik cümlesini sunucu verir.
 * Bağlantının geçerli olup olmadığına sunucu karar verir. Bu kanca gün hesabı yapmaz.
 * Onay iki adımdır: müşteri önce ister, sonra kesinleştirir. Sayfayı açmak teklifi onaylamaz.
 */
import { useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import { hataMesaji } from '../ortak/model';
import { useAcikTeklifOnayi, useAcikTeklifSorgusu, type AcikTeklif } from '../sorgular';

/** Belirteç yalnız harf, rakam, tire ve alt çizgi taşır. Başka biçim sunucuya sorulmaz. */
const BELIRTEC_BICIMI = /^[A-Za-z0-9_-]{22,128}$/;

/** Sunucu bu onayı kabul etmiyor: teklif değişti, kapandı ya da seçilen paket artık yok. */
const teklifDegisti = (h: unknown): boolean =>
  h instanceof ApiHatasi && (h.durum === 404 || h.durum === 409 || h.kod === 'paket-secin');

/** Eski sunucu paketleri ve koşulları göndermez. O zaman iki liste de boştur, sayfa yine açılır. */
function onayiTamamla(onay: AcikTeklif['onay']): AcikTeklif['onay'] {
  const gelen: Partial<Pick<AcikTeklif['onay'], 'paketler' | 'kosullar'>> = onay;
  return { ...onay, paketler: gelen.paketler ?? [], kosullar: gelen.kosullar ?? [] };
}

export type AcikTeklifDurumu = 'yukleniyor' | 'gecersiz' | 'hata' | 'hazir';

export function useAcikTeklif(belirtec: string) {
  const gecerli = BELIRTEC_BICIMI.test(belirtec);
  const sorgu = useAcikTeklifSorgusu(gecerli ? belirtec : '');

  const onaylama = useAcikTeklifOnayi(belirtec);
  const [soruluyor, setSoruluyor] = useState(false);
  /** Müşterinin seçtiği paketin sırası. Hiçbir paket önceden seçili gelmez. */
  const [paket, setPaket] = useState<number | null>(null);
  /** Seçimsiz her basışta artar. 0 ise uyarı yoktur. */
  const [paketUyarisi, setPaketUyarisi] = useState(0);
  /** Adım değişince artar. Sayfa o zaman odağı yeni başlığa verir. */
  const [adimSirasi, setAdimSirasi] = useState(0);
  const adimDegisti = () => setAdimSirasi((sira) => sira + 1);

  // Sunucu 404 derse bağlantı artık geçersizdir. Önbellekteki eski belge gösterilmez.
  const iptalEdildi = sorgu.error instanceof ApiHatasi && sorgu.error.durum === 404;
  let durum: AcikTeklifDurumu = 'hazir';
  if (!gecerli || iptalEdildi) durum = 'gecersiz';
  else if (sorgu.data === undefined && sorgu.isPending) durum = 'yukleniyor';
  else if (sorgu.data === undefined && sorgu.isError) durum = 'hata';

  const onay = durum === 'hazir' && sorgu.data ? onayiTamamla(sorgu.data.onay) : null;

  const paketler = onay?.durum === 'bekliyor' ? onay.paketler : [];

  return {
    durum,
    /** Teklifin toplamı ve onay durumu. Cümleleri sunucu yazar. */
    onay,
    onaylanabilir: onay?.durum === 'bekliyor',
    /** İkinci adım açık mı? */
    soruluyor,
    /** Seçilecek paketler. Tek toplamlı teklifte ve karar verilince boştur. */
    paketler,
    paket,
    secilen: paketler.find((p) => p.sira === paket) ?? null,
    paketSec: (sira: number) => {
      setPaket(sira);
      setPaketUyarisi(0);
    },
    paketUyarisi,
    adimSirasi,
    onayIste: () => {
      onaylama.reset();
      if (paketler.length > 0 && paket === null) {
        setPaketUyarisi((sayi) => sayi + 1);
        return;
      }
      setSoruluyor(true);
      adimDegisti();
    },
    vazgec: () => {
      setSoruluyor(false);
      adimDegisti();
    },
    onayla: () => {
      if (!onay || onaylama.isPending) return;
      // Müşterinin gördüğü belgenin özeti gider. Belge o arada değiştiyse sunucu onayı yazmaz.
      onaylama.mutate(
        { belge_surumu: onay.belge_surumu, ...(paket === null ? {} : { paket }) },
        {
          onSuccess: () => setSoruluyor(false),
          onError: (h) => {
            // Teklif değiştiyse müşteri yeniden seçer. Yalnız bağlantı koptuysa seçim ve soru yerinde kalır.
            if (!teklifDegisti(h)) return;
            setPaket(null);
            setSoruluyor(false);
          },
          onSettled: adimDegisti,
        },
      );
    },
    onayBekliyor: onaylama.isPending,
    onayHatasi: onaylama.isError ? (hataMesaji(onaylama.error) ?? '') : null,
    /** Teklif belgesinin HTML metni. Yalıtılmış çerçevede gösterilir. */
    belge: durum === 'hazir' ? (sorgu.data?.belge_html ?? null) : null,
    /** Bağlantının hangi güne kadar çalıştığını söyleyen cümle. Sunucu yazar. */
    cumle: sorgu.data?.cumle ?? '',
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
  };
}

export type AcikTeklifModeli = ReturnType<typeof useAcikTeklif>;
