import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi, type Sema } from '@/baglanti/api';
import { crmYenile } from '../../sorgular';
import { hataMesaji } from '../model';
import { bildir, bildirimiKapat, silmeyiKapat, useSilmeDurumu, type SilinecekKayit } from './depo';
import { onizlenirMi, silineniDusur, useKayitSil, useSilmeOnizlemeSorgusu } from './sorgular';
import { kayitSayfasi, listeSayfasi } from './turler';

/** `hazir` dışındaki hiçbir durumda silme düğmesi çizilmez. */
export type SilmeAsamasi = 'yukleniyor' | 'okunamadi' | 'engelli' | 'eskidi' | 'hazir';

/** Kayıt silinemez. Yeniden denemek sonucu değiştirmez, bu yüzden silme düğmesi kalkar. */
const ENGEL_KODLARI = new Set(['silinemez', 'silemez', 'sistem-olayi', 'alan-acik', 'alan-dolu']);

const parcaListesi = new Intl.ListFormat('tr', { type: 'conjunction' });

/**
 * Birlikte silinecekler ve sunucunun ek uyarısı. Randevu silinmez, kapanır. Bu yüzden listede yazmaz.
 * Cümlenin başı listeyle aynıysa yalnız kalanı gösterilir. Örnek: randevu kapanır, e-posta gitmez.
 * Baş kısım tanınmazsa liste çizilmez ve cümle olduğu gibi yazar. Böylece hiçbir uyarı kaybolmaz.
 */
function birlikteBilgisi(ad: string, cevap: Sema<'CrmSilmeOnizlemesi'> | undefined) {
  const birlikte = (cevap?.birlikte_silinecekler ?? [])
    .filter((parca) => parca.ad !== 'randevu')
    .map((parca) => `${parca.sayi} ${parca.ad}`);
  const bas = `“${ad}” ve ona bağlı ${parcaListesi.format(birlikte)} silinecek.`;
  if (birlikte.length === 0 || !cevap?.cumle.startsWith(bas)) {
    return { birlikte: [], uyari: null };
  }
  return { birlikte, uyari: cevap.cumle.slice(bas.length).trim() || null };
}

function hataAsamasi(h: unknown): 'eskidi' | 'engelli' | null {
  if (!(h instanceof ApiHatasi)) return null;
  if (h.kod === 'surum-eski') return 'eskidi';
  return h.kod !== undefined && ENGEL_KODLARI.has(h.kod) ? 'engelli' : null;
}

/**
 * Silme penceresinin ViewModel kancası. Önce sunucuya sorar, sonra onayla siler.
 * Kaydın kendi sayfası açıksa önce o sayfa kapanır, sonra listeler yenilenir.
 */
export function useSilmePenceresi() {
  const { t } = useTranslation();
  const { silinecek, silmeAcik } = useSilmeDurumu();
  const istemci = useQueryClient();
  const yonlendirici = useRouter();
  const onizleme = useSilmeOnizlemeSorgusu(silmeAcik ? silinecek : null);
  const silme = useKayitSil();
  const [hata, setHata] = useState<{
    cumle: string;
    asama: 'eskidi' | 'engelli' | null;
  } | null>(null);
  // Kapanış sırasında sorgu durur. Son cevap ekranda kalır, pencere boşalmaz.
  const [sonCevap, setSonCevap] = useState(onizleme.data);
  if (onizleme.data && onizleme.data !== sonCevap) setSonCevap(onizleme.data);
  const cevap = onizleme.data ?? (silmeAcik ? undefined : sonCevap);
  const onizlenir = silinecek !== null && onizlenirMi(silinecek.tur);

  let asama: SilmeAsamasi = 'hazir';
  if (hata?.asama) asama = hata.asama;
  else if (onizlenir && cevap === undefined) {
    asama = onizleme.isError && !onizleme.isFetching ? 'okunamadi' : 'yukleniyor';
  } else if (onizlenir && !cevap?.silinebilir) asama = 'engelli';

  /** Silinen kaydın sayfasından çıkar. Başka sayfada yalnız adresteki seçim düşer. */
  async function kayittanCik({ tur, kod, donus }: SilinecekKayit) {
    const { pathname, search } = yonlendirici.state.location;
    if (pathname === kayitSayfasi(tur, kod)) {
      // Kişi silmeyi zaten onayladı. Silinen kayıttaki yarım not için ikinci soru sorulmaz.
      await yonlendirici.navigate({
        to: donus ?? listeSayfasi(tur),
        replace: true,
        ignoreBlocker: true,
      });
    } else if ((search as Record<string, unknown>).secili === kod) {
      await yonlendirici.navigate({
        to: pathname,
        search: (onceki: Record<string, unknown>) => ({ ...onceki, secili: undefined }),
        replace: true,
        ignoreBlocker: true,
      });
    }
  }

  async function sil() {
    if (!silinecek || asama !== 'hazir' || silme.isPending) return;
    setHata(null);
    try {
      const sonuc = await silme.mutateAsync(silinecek);
      silmeyiKapat();
      await kayittanCik(silinecek);
      bildir({
        tur: silinecek.tur,
        ad: sonuc.ad,
        silinenKod: (sonuc.silinen_kod as string | undefined) ?? null,
        yol: yonlendirici.state.location.pathname,
      });
      // Silinen kaydın adı başka sayfada ve başka hesapta görünmez. Etki temizliği burada kullanılmaz:
      // yeni sayfa çizilirken de çalışır ve bildirimi daha görünmeden silerdi.
      const birak = yonlendirici.subscribe('onBeforeNavigate', ({ pathChanged }) => {
        if (!pathChanged) return;
        birak();
        bildirimiKapat();
      });
      await silineniDusur(istemci, silinecek.kod);
    } catch (h) {
      setHata({
        cumle: hataMesaji(h) ?? t('crm:durum.islemHatasi'),
        asama: hataAsamasi(h),
      });
      void crmYenile(istemci);
    }
  }

  return {
    acik: silmeAcik,
    silinecek,
    asama,
    cumle: cevap?.cumle ?? null,
    /** Engel, kullanıcı “Silin” dedikten sonra geldi. Eski “silinecek” cümlesi artık yanlıştır. */
    silinebilirDendi: hata?.asama === 'engelli',
    engel: hata?.asama === 'engelli' ? hata.cumle : (cevap?.engel ?? null),
    ...birlikteBilgisi(silinecek?.ad ?? '', cevap),
    okumaHatasi: hataMesaji(onizleme.error),
    yenidenOku: () => void onizleme.refetch(),
    // Engel pencerenin ortasında yazar. Altta ikinci kez yazılmaz.
    hata: hata?.asama === 'engelli' ? null : (hata?.cumle ?? null),
    bekliyor: silme.isPending,
    sil: () => void sil(),
    kapat: silmeyiKapat,
    kapandi: () => setHata(null),
  };
}
