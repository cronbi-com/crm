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
import { useAcikTeklifOnayi, useAcikTeklifSorgusu } from '../sorgular';

/** Belirteç yalnız harf, rakam, tire ve alt çizgi taşır. Başka biçim sunucuya sorulmaz. */
const BELIRTEC_BICIMI = /^[A-Za-z0-9_-]{22,128}$/;

export type AcikTeklifDurumu = 'yukleniyor' | 'gecersiz' | 'hata' | 'hazir';

export function useAcikTeklif(belirtec: string) {
  const gecerli = BELIRTEC_BICIMI.test(belirtec);
  const sorgu = useAcikTeklifSorgusu(gecerli ? belirtec : '');

  const onaylama = useAcikTeklifOnayi(belirtec);
  const [soruluyor, setSoruluyor] = useState(false);

  // Sunucu 404 derse bağlantı artık geçersizdir. Önbellekteki eski belge gösterilmez.
  const iptalEdildi = sorgu.error instanceof ApiHatasi && sorgu.error.durum === 404;
  let durum: AcikTeklifDurumu = 'hazir';
  if (!gecerli || iptalEdildi) durum = 'gecersiz';
  else if (sorgu.data === undefined && sorgu.isPending) durum = 'yukleniyor';
  else if (sorgu.data === undefined && sorgu.isError) durum = 'hata';

  const onay = durum === 'hazir' ? (sorgu.data?.onay ?? null) : null;

  return {
    durum,
    /** Teklifin toplamı ve onay durumu. Cümleleri sunucu yazar. */
    onay,
    onaylanabilir: onay?.durum === 'bekliyor',
    /** İkinci adım açık mı? */
    soruluyor,
    onayIste: () => {
      onaylama.reset();
      setSoruluyor(true);
    },
    vazgec: () => setSoruluyor(false),
    onayla: () => {
      if (!onay || onaylama.isPending) return;
      // Müşterinin gördüğü belgenin özeti gider. Belge o arada değiştiyse sunucu onayı yazmaz.
      onaylama.mutate(onay.belge_surumu, { onSettled: () => setSoruluyor(false) });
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
