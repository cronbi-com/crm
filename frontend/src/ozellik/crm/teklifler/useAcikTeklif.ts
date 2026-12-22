/**
 * Açık teklif sayfasının ViewModel kancası.
 *
 * Müşteri teklifin web bağlantısını oturum açmadan açar. Belgeyi ve geçerlilik cümlesini sunucu verir.
 * Bağlantının geçerli olup olmadığına sunucu karar verir. Bu kanca gün hesabı yapmaz.
 */
import { ApiHatasi } from '@/baglanti/api';
import { hataMesaji } from '../ortak/model';
import { useAcikTeklifSorgusu } from '../sorgular';

/** Belirteç yalnız harf, rakam, tire ve alt çizgi taşır. Başka biçim sunucuya sorulmaz. */
const BELIRTEC_BICIMI = /^[A-Za-z0-9_-]{22,128}$/;

export type AcikTeklifDurumu = 'yukleniyor' | 'gecersiz' | 'hata' | 'hazir';

export function useAcikTeklif(belirtec: string) {
  const gecerli = BELIRTEC_BICIMI.test(belirtec);
  const sorgu = useAcikTeklifSorgusu(gecerli ? belirtec : '');

  // Sunucu 404 derse bağlantı artık geçersizdir. Önbellekteki eski belge gösterilmez.
  const iptalEdildi = sorgu.error instanceof ApiHatasi && sorgu.error.durum === 404;
  let durum: AcikTeklifDurumu = 'hazir';
  if (!gecerli || iptalEdildi) durum = 'gecersiz';
  else if (sorgu.data === undefined && sorgu.isPending) durum = 'yukleniyor';
  else if (sorgu.data === undefined && sorgu.isError) durum = 'hata';

  return {
    durum,
    /** Teklif belgesinin HTML metni. Yalıtılmış çerçevede gösterilir. */
    belge: durum === 'hazir' ? (sorgu.data?.belge_html ?? null) : null,
    /** Bağlantının hangi güne kadar çalıştığını söyleyen cümle. Sunucu yazar. */
    cumle: sorgu.data?.cumle ?? '',
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
  };
}

export type AcikTeklifModeli = ReturnType<typeof useAcikTeklif>;
