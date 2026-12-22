/**
 * "Kullanıcılar" sayfasının ViewModel kancası.
 *
 * İşletme sahibi kullanıcının rolünü değiştirir, hesabını kapatır ve açar. Yeni kullanıcı davet eder.
 * Hangi rolün verilebildiğini, son sahibin korunmasını ve planın kullanıcı sınırını sunucu belirler.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  useKullaniciDavetEt,
  useKullaniciGuncelle,
  useKullanicilarSorgusu,
  type FormVerisi,
  type Kullanici,
} from '../sorgular';

const DURUM_ETIKETI: Record<Kullanici['durum'], EtiketDurumu> = {
  etkin: 'acik',
  kapali: 'kapandi',
  bekliyor: 'bekliyor',
};

export function useKullanicilar() {
  const { t } = useTranslation();
  const sorgu = useKullanicilarSorgusu();
  const guncelleme = useKullaniciGuncelle();
  const davet = useKullaniciDavetEt();
  const [bekleyen, setBekleyen] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const liste = sorgu.data?.kullanicilar ?? [];

  function degistir(
    kullanici: Kullanici,
    istek: { rol?: Kullanici['rol']; durum?: Kullanici['durum'] },
    basari: string,
  ) {
    if (bekleyen !== null) return;
    setSonuc(null);
    setHata(null);
    setBekleyen(kullanici.kod);
    guncelleme.mutate(
      { kod: kullanici.kod, istek: { ...istek, surum: kullanici.surum } },
      {
        onSuccess: () => setSonuc(basari),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        onSettled: () => setBekleyen(null),
      },
    );
  }

  /**
   * Kullanıcıyı davet eder. Çekmecedeki form bu işlevi çağırır. Hata fırlarsa çekmece açık kalır
   * ve sunucunun cümlesi formun altında yazar. Planın sınırını sunucu denetler.
   */
  async function davetEt(alanlar: FormVerisi) {
    setSonuc(null);
    setHata(null);
    const yeni = await davet.mutateAsync(alanlar);
    setSonuc(t('crm:kullanici.davetEdildi', { ad: yeni.ad }));
  }

  return {
    durum: sayfaDurumu(true, sorgu),
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    cumle: sorgu.data?.cumle ?? '',
    /** Planın sınırı dolmadıysa doğrudur. Sınırı sunucu abonelikten okur. */
    davetEdilebilir: sorgu.data?.davet_edilebilir ?? false,
    /** Planın kaç kullanıcıya izin verdiğini söyleyen sunucu cümlesi. */
    sinirCumlesi: sorgu.data?.sinir_cumlesi ?? '',
    davetEt,
    kullanicilar: liste.map((k) => ({
      kod: k.kod,
      ad: k.ad,
      eposta: k.eposta,
      rol: k.rol,
      rolEtiketi: t('crm:kullanici.rolEtiketi', { ad: k.ad }),
      rolSecenekleri: k.rol_secenekleri.map((s) => ({ value: s.kod, label: s.ad })),
      etkin: k.durum === 'etkin',
      /** Kullanıcı davet edildi ama daveti henüz kabul etmedi. */
      davetBekliyor: k.durum === 'bekliyor',
      durumAdi: k.durum_adi,
      etiketDurumu: DURUM_ETIKETI[k.durum],
      siz: k.siz,
    })),
    /** Seçilen rol sunucunun verdiği seçeneklerden biridir. Sunucu yine de denetler. */
    rolDegistir: (kod: string, rol: string) => {
      const kullanici = liste.find((k) => k.kod === kod);
      const secenek = kullanici?.rol_secenekleri.find((s) => s.kod === rol);
      if (!kullanici || !secenek || kullanici.rol === rol) return;
      degistir(
        kullanici,
        { rol: secenek.kod as Kullanici['rol'] },
        t('crm:kullanici.rolDegisti', { ad: kullanici.ad }),
      );
    },
    /** Etkin hesabı ve bekleyen daveti kapatır, kapalı hesabı açar. */
    durumDegistir: (kod: string) => {
      const kullanici = liste.find((k) => k.kod === kod);
      if (!kullanici) return;
      const kapat = kullanici.durum !== 'kapali';
      degistir(
        kullanici,
        { durum: kapat ? 'kapali' : 'etkin' },
        kapat
          ? t('crm:kullanici.kapatildi', { ad: kullanici.ad })
          : t('crm:kullanici.acildi', { ad: kullanici.ad }),
      );
    },
    bekleyen,
    sonuc,
    hata,
  };
}

export type KullanicilarModeli = ReturnType<typeof useKullanicilar>;
