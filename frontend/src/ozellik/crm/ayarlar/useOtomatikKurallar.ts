/**
 * "Otomatik kurallar" sayfasının ViewModel kancası.
 *
 * Kuralları, cümleleri ve son çalışmayı sunucu verir. Kullanıcı kuralı açar, kapatır ya da gün
 * sayısını seçer. Kaydedilmeyen seçimler bu kancada durur. Tek düğme hepsini kaydeder.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useOtomatikKurallariKaydet,
  useOtomatikKurallarSorgusu,
  type OtomatikKurallar,
} from '../sorgular';

type Secim = Partial<Pick<OtomatikKurallar['kurallar'][number], 'acik' | 'gun'>>;

export function useOtomatikKurallar() {
  const { t } = useTranslation();
  const sorgu = useOtomatikKurallarSorgusu();
  const kaydetme = useOtomatikKurallariKaydet();
  /** Kullanıcının değiştirdiği ama henüz kaydetmediği ayarlar. */
  const [secimler, setSecimler] = useState<Record<string, Secim>>({});
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const veri = sorgu.data;
  const guncel = (veri?.kurallar ?? []).map((k) => ({ ...k, ...secimler[k.kod] }));
  const degisenler = guncel.filter((k) => {
    const kayitli = veri?.kurallar.find((x) => x.kod === k.kod);
    return kayitli?.acik !== k.acik || kayitli.gun !== k.gun;
  });
  const sec = (kod: string, secim: Secim) => {
    setSonuc(null);
    setSecimler((onceki) => ({ ...onceki, [kod]: { ...onceki[kod], ...secim } }));
  };

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    kurallar: guncel.map((k) => ({
      kod: k.kod,
      /** Tam cümle. Gün sayısı seçime göre değişir. */
      cumle: k.cumle.replace('{gun}', String(k.gun)),
      aciklama: k.aciklama,
      acik: k.acik,
      /** Seçim kutusunun değeri. Gün beklemeyen kuralda `null` olur ve kutu çizilmez. */
      gun: k.gun === null ? null : String(k.gun),
    })),
    gunSecenekleri: veri
      ? Array.from({ length: veri.gun_en_cok - veri.gun_en_az + 1 }, (_, sira) => {
          const sayi = String(veri.gun_en_az + sira);
          return { value: sayi, label: t('crm:kural.gunSecenegi', { sayi }) };
        })
      : [],
    /** Son çalışmanın günü, saati ve bildirim sayısı. Cümle sunucudan gelir. */
    sonCalisma: veri?.son_calisma.cumle ?? '',
    sonCalismaSorunlu: veri?.son_calisma.sorunlu ?? false,
    acKapat: (kod: string, acik: boolean) => sec(kod, { acik }),
    gunSec: (kod: string, gun: string) => sec(kod, { gun: Number(gun) }),
    degisti: degisenler.length > 0,
    kaydet: () => {
      if (!veri || kaydetme.isPending || degisenler.length === 0) return;
      setSonuc(null);
      setHata(null);
      kaydetme.mutate(
        {
          surum: veri.surum,
          kurallar: degisenler.map(({ kod, acik, gun }) => ({ kod, acik, gun })),
        },
        {
          onSuccess: () => {
            setSecimler({});
            setSonuc(t('crm:kural.kaydedildi'));
          },
          // Seçimler yerinde kalır. Kullanıcı yeniden kaydedebilir.
          onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        },
      );
    },
    bekliyor: kaydetme.isPending,
    sonuc,
    hata,
  };
}
