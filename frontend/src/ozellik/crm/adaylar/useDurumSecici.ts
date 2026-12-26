/**
 * Durum seçme ekranının ViewModel kancası.
 *
 * Ekranda bir grup açıktır: sırası gelen grup. Kullanıcı önceki gruplara dönebilir.
 * Sırası gelmeyen grup açılmaz. Durumların adını, açıklamasını ve sorularını sunucu verir.
 * Kullanıcı durumu seçer ve kaydeder. Görevi, geçmişi ve haberi sunucu yazar.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { adayDurumMetni, hataMesaji } from '../ortak/model';
import {
  useAdayDurumSec,
  useBosSaatler,
  useDurumKatalogu,
  type Aday,
  type DurumCevaplari,
  type DurumGrubu,
} from '../sorgular';

export type YolGrubu = 'arama' | 'ilgi' | 'tanisma' | 'abonelik';
const YOL: readonly YolGrubu[] = ['arama', 'ilgi', 'tanisma', 'abonelik'];

const yolGrubuMu = (kod: string): kod is YolGrubu => YOL.some((g) => g === kod);

export function useDurumSecici(aday: Aday, personel: boolean) {
  const { t } = useTranslation();
  const katalog = useDurumKatalogu();
  const kaydetme = useAdayDurumSec();
  const [acik, setAcik] = useState<YolGrubu | null>(null);
  const [secilen, setSecilen] = useState<string | null>(null);
  const [cevaplar, setCevaplar] = useState<DurumCevaplari>({});
  const [sonuc, setSonuc] = useState<string | null>(null);

  // Randevunun saati, adayın sorumlusunun boş saatlerinden seçilir.
  const randevuVeriliyor = secilen === 'planlandi';
  const saatler = useBosSaatler(aday.kod, randevuVeriliyor ? cevaplar.tarih : undefined);

  function bosSaatler() {
    if (!randevuVeriliyor) return null;
    let cumle = saatler.data?.cumle ?? t('crm:durumGrubu.saatlerYukleniyor');
    if (!cevaplar.tarih) cumle = t('crm:durumGrubu.onceGun');
    else if (saatler.error) cumle = hataMesaji(saatler.error) ?? t('crm:durum.islemHatasi');
    return { saatler: saatler.data?.saatler ?? [], yukleniyor: saatler.isFetching, cumle };
  }

  const gruplar = (katalog.data?.gruplar ?? []).filter((g): g is DurumGrubu & { kod: YolGrubu } =>
    yolGrubuMu(g.kod),
  );
  const seciliDurum = (kod: YolGrubu) =>
    gruplar.find((g) => g.kod === kod)?.durumlar.find((d) => d.kod === aday[kod]);
  const donustu = aday.durum === 'donustu';
  const aramayin = aday.arama === 'aramayin';

  /** Sıranın olduğu grup. Kayıt kapalıysa kaydı kapatan grup açılır. */
  function siradaki(): YolGrubu {
    if (yolGrubuMu(aday.adim)) return aday.adim;
    if (aday.adim === 'firsat') return 'abonelik';
    return YOL.find((kod) => seciliDurum(kod)?.kapatir) ?? 'arama';
  }
  const sira = siradaki();
  const acikKod = acik ?? sira;

  function acilir(kod: YolGrubu): boolean {
    if (aramayin) return kod === 'arama';
    if (donustu) return kod === 'arama' || kod === 'abonelik';
    return YOL.indexOf(kod) <= YOL.indexOf(sira);
  }

  const acikGrup = gruplar.find((g) => g.kod === acikKod) ?? null;
  // Fırsata dönüşen adayda Arama grubunda yalnız "Aramayın" seçilir.
  const durumlar = (acikGrup?.durumlar ?? []).filter(
    (d) => !donustu || aramayin || acikKod !== 'arama' || d.kod === 'aramayin',
  );

  function birak() {
    setSecilen(null);
    setCevaplar({});
    kaydetme.reset();
  }

  function kaydet(bitince: () => void) {
    if (!acikGrup || !secilen || kaydetme.isPending) return;
    setSonuc(null);
    kaydetme.mutate(
      { kod: aday.kod, grup: acikGrup.kod, durum: secilen, cevaplar, surum: aday.surum },
      {
        onSuccess: (yeni) => {
          setAcik(null);
          setSecilen(null);
          setCevaplar({});
          setSonuc(t('crm:aday.durumDegisti', { durum: adayDurumMetni(t, yeni.aday) }));
          bitince();
        },
        onError: (h) => {
          // Seçilen saat bu sırada doldu. Kullanıcı yenilenen listeden başka saat seçer.
          if (h instanceof ApiHatasi && h.kod === 'saat-dolu') {
            setCevaplar((eski) => ({ ...eski, saat: undefined }));
          }
        },
      },
    );
  }

  return {
    hazir: gruplar.length > 0,
    /** Bu müşterinin kaydını yalnız yönetim yeniden açar. */
    kilitli: aramayin && !personel,
    gruplar: gruplar.map((g) => ({
      kod: g.kod,
      ad: g.ad,
      acik: g.kod === acikKod,
      sirada: g.kod === sira,
      acilir: acilir(g.kod),
      bitti: acilir(g.kod) && YOL.indexOf(g.kod) < YOL.indexOf(sira),
    })),
    soru: acikGrup?.soru ?? '',
    durumlar,
    kayitli: aday[acikKod],
    secilen: durumlar.find((d) => d.kod === secilen) ?? null,
    eposta:
      katalog.data?.gruplar
        .find((g) => g.kod === 'eposta_durumu')
        ?.durumlar.find((d) => d.kod === aday.eposta_durumu)?.ad ?? null,
    konular: katalog.data?.konular ?? [],
    nedenler: katalog.data?.nedenler ?? [],
    cevaplar,
    bosSaatler: bosSaatler(),
    /** Gün değişince seçilen saat silinir. Yeni günün boş saatleri başkadır. */
    cevapla: (yeni: DurumCevaplari) =>
      setCevaplar((eski) => ({
        ...eski,
        ...(randevuVeriliyor && 'tarih' in yeni ? { saat: undefined } : {}),
        ...yeni,
      })),
    grupAc: (kod: YolGrubu) => {
      birak();
      setSonuc(null);
      setAcik(kod);
    },
    durumSec: (kod: string) => {
      birak();
      setSonuc(null);
      if (kod !== secilen) setSecilen(kod);
    },
    kaydet,
    bekliyor: kaydetme.isPending,
    sonuc,
    hata: kaydetme.error ? (hataMesaji(kaydetme.error) ?? t('crm:durum.islemHatasi')) : null,
  };
}

export type DurumSeciciModeli = ReturnType<typeof useDurumSecici>;
