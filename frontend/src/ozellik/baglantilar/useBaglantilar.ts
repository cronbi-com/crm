import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi, ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { aiEylemManifesti, type AiBaglami } from '@/katalog/ai';
import { useOturum } from '@/baglanti/oturum';
import { sayi, tarihGunu } from '@/uygulama/bicim';
import { useBaglantilarSorgusu, type Baglanti } from './sorgular';

/** Personel görünümünde bir seferde açılan bağlantı sayısı. */
export const SAYFA_BOYU = 10;

/** Pano ve paylaşım bağımlılığı. Testler sahte pano verir. */
export interface Pano {
  yaz: (metin: string) => Promise<void>;
  paylas?: (veri: { text: string; url: string }) => Promise<void>;
}

export type KopyaHedefi = 'adres' | 'metin';

export interface BaglantiSatiri {
  kod: string;
  baslik: string;
  adres: string;
  paylasimMetni: string;
  gecerlilik: string;
  tiklama: string;
  tanistirma: string;
  /** Tanıştırma yoksa satış cümlesi yazılmaz. */
  satis: string | null;
  olusturma: string;
  /**
   * Masaüstü tablosunun hücre değerleri. Sayılar sunucudan gelir, yalnız biçimlenir.
   * Tıklama ölçülmüyorsa `tiklama` boştur.
   */
  sayilar: { tiklama: string | null; tanistirma: string; satis: string; olusturma: string };
  /** Son kopyalama sonucunun cümlesi. Yoksa boştur. */
  duyuru: string | null;
  duyuruHata: boolean;
  /** Cümlenin hangi düğmenin yanında görüneceği. */
  duyuruHedefi: KopyaHedefi | null;
  /** "Daha fazla" sonrası odağın gideceği ilk yeni bağlantı. */
  odakla: boolean;
  /** Satırın AI bağlamı. Eylemler sunucunun eylem listesinden gelir. Konu satırın başlığıdır. */
  ai: AiBaglami;
}

interface KopyaSonucu {
  kod: string;
  hedef: KopyaHedefi;
  basarili: boolean;
}

function tarayiciPanosu(): Pano {
  const gezgin = typeof navigator !== 'undefined' ? navigator : undefined;
  return {
    yaz: (metin) =>
      gezgin?.clipboard
        ? gezgin.clipboard.writeText(metin)
        : Promise.reject(new Error('Pano kullanılamıyor.')),
    paylas: gezgin && typeof gezgin.share === 'function' ? (veri) => gezgin.share(veri) : undefined,
  };
}

function ayniSure(liste: Baglanti[]): Baglanti['takip_suresi'] | null {
  const ilk = liste[0]?.takip_suresi;
  if (!ilk) return null;
  const hepsi = liste.every(
    (b) => b.takip_suresi.deger === ilk.deger && b.takip_suresi.birim === ilk.birim,
  );
  return hepsi ? ilk : null;
}

export function useBaglantilar({ pano: verilenPano }: { pano?: Pano } = {}) {
  const { t } = useTranslation();
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const sorgu = useBaglantilarSorgusu();
  const [varsayilanPano] = useState(tarayiciPanosu);
  const pano = verilenPano ?? varsayilanPano;
  const [gorunen, setGorunen] = useState(SAYFA_BOYU);
  const [odakKodu, setOdakKodu] = useState<string | null>(null);
  const [kopya, setKopya] = useState<KopyaSonucu | null>(null);

  const liste = useMemo(() => sorgu.data ?? [], [sorgu.data]);
  const veriZamani =
    sorgu.dataUpdatedAt > 0 ? new Date(sorgu.dataUpdatedAt).toISOString() : undefined;
  const ortakKodu = oturum?.ortakKodu ?? null;
  const kendiMi = useCallback(
    (b: Baglanti) => ortakKodu !== null && b.ortak_kodu === ortakKodu,
    [ortakKodu],
  );
  const hepsiKendi = liste.length > 0 && liste.every(kendiMi);
  const toplam = liste.length;

  const paylasimMetni = useCallback(
    (adres: string) => t('baglantilar:paylasimMetni', { adres }),
    [t],
  );

  const tiklamaCumlesi = useCallback(
    (deger: number | null, kendi: boolean) => {
      if (deger === null) return t('baglantilar:tiklama.olculmuyor');
      return kendi
        ? t('baglantilar:tiklama.kendi', { sayi: sayi(deger) })
        : t('baglantilar:tiklama.ortak', { sayi: sayi(deger) });
    },
    [t],
  );

  const tanistirmaCumlesi = useCallback(
    (deger: number, kendi: boolean) => {
      if (deger > 0) {
        return kendi
          ? t('baglantilar:tanistirma.kendi', { sayi: sayi(deger) })
          : t('baglantilar:tanistirma.ortak', { sayi: sayi(deger) });
      }
      return kendi ? t('baglantilar:tanistirma.kendiYok') : t('baglantilar:tanistirma.ortakYok');
    },
    [t],
  );

  const gecerlilikCumlesi = useCallback(
    (sure: Baglanti['takip_suresi']) =>
      sure.birim === 'gun'
        ? t('baglantilar:gecerlilik.gun', { sayi: sayi(sure.deger) })
        : t('baglantilar:gecerlilik.ay', { sayi: sayi(sure.deger) }),
    [t],
  );

  const duyuruCumlesi = useCallback(
    ({ hedef, basarili }: KopyaSonucu) => {
      if (hedef === 'adres') {
        return basarili ? t('baglantilar:duyuru.adresTamam') : t('baglantilar:duyuru.adresHata');
      }
      return basarili ? t('baglantilar:duyuru.metinTamam') : t('baglantilar:duyuru.metinHata');
    },
    [t],
  );

  const satirlar: BaglantiSatiri[] = useMemo(
    () =>
      liste.slice(0, gorunen).map((b) => {
        const kendi = kendiMi(b);
        const tiklama = tiklamaCumlesi(b.tiklama_sayisi, kendi);
        const tanistirma = tanistirmaCumlesi(b.tanistirma_sayisi, kendi);
        const sonuc = kopya?.kod === b.kod ? kopya : null;
        const baslik = kendi
          ? t('baglantilar:baslik.kendi')
          : t('baglantilar:baslik.ortak', { kod: b.ortak_kodu });
        return {
          kod: b.kod,
          baslik,
          ai: {
            nesne: { tur: 'baglanti', kimlik: b.kod },
            konu: baslik,
            uretim: ORNEK_VERI_ETKIN ? 'ornek' : 'kural',
            veriZamani: veriZamani,
            ...aiEylemManifesti(b.eylemler),
          },
          adres: b.adres,
          paylasimMetni: paylasimMetni(b.adres),
          gecerlilik: gecerlilikCumlesi(b.takip_suresi),
          tiklama,
          tanistirma,
          satis:
            b.tanistirma_sayisi > 0 ? t('baglantilar:satis', { sayi: sayi(b.satis_sayisi) }) : null,
          olusturma: t('baglantilar:olusturma', { tarih: tarihGunu(b.olusturma_tarihi) }),
          sayilar: {
            tiklama: b.tiklama_sayisi === null ? null : sayi(b.tiklama_sayisi),
            tanistirma: sayi(b.tanistirma_sayisi),
            satis: sayi(b.satis_sayisi),
            olusturma: tarihGunu(b.olusturma_tarihi),
          },
          duyuru: sonuc ? duyuruCumlesi(sonuc) : null,
          duyuruHata: sonuc ? !sonuc.basarili : false,
          duyuruHedefi: sonuc?.hedef ?? null,
          odakla: odakKodu === b.kod,
        };
      }),
    [
      liste,
      veriZamani,
      gorunen,
      kendiMi,
      t,
      kopya,
      odakKodu,
      paylasimMetni,
      tiklamaCumlesi,
      tanistirmaCumlesi,
      gecerlilikCumlesi,
      duyuruCumlesi,
    ],
  );

  const sure = ayniSure(liste);
  let sonCumle: string;
  if (sure) {
    const sureMetni =
      sure.birim === 'gun'
        ? t('baglantilar:sure.gun', { sayi: sayi(sure.deger) })
        : t('baglantilar:sure.ay', { sayi: sayi(sure.deger) });
    sonCumle = hepsiKendi
      ? t('baglantilar:cerez.kendi', { sure: sureMetni })
      : t('baglantilar:cerez.proje', { sure: sureMetni });
  } else {
    sonCumle = hepsiKendi
      ? t('baglantilar:cerez.kendiSuresiz')
      : t('baglantilar:cerez.projeSuresiz');
  }
  const cerezAciklamasi = [
    hepsiKendi ? t('baglantilar:cerez.tiklamaKendi') : t('baglantilar:cerez.tiklamaProje'),
    t('baglantilar:cerez.terim'),
    sonCumle,
  ];

  let cevap = t('baglantilar:cevap.proje', { sayi: sayi(toplam) });
  if (hepsiKendi) {
    cevap =
      toplam === 1
        ? t('baglantilar:cevap.kendi')
        : t('baglantilar:cevap.kendiCok', { sayi: sayi(toplam) });
  }

  const kopyala = useCallback(
    async (kod: string, hedef: KopyaHedefi) => {
      const b = liste.find((x) => x.kod === kod);
      if (!b) return;
      const metin = hedef === 'adres' ? b.adres : paylasimMetni(b.adres);
      let basarili = true;
      try {
        await pano.yaz(metin);
      } catch {
        basarili = false;
      }
      setKopya({ kod, hedef, basarili });
    },
    [liste, pano, paylasimMetni],
  );

  const paylas = useCallback(
    async (kod: string) => {
      const b = liste.find((x) => x.kod === kod);
      if (!b || !pano.paylas) return;
      try {
        await pano.paylas({ text: paylasimMetni(b.adres), url: b.adres });
      } catch {
        // Kişi paylaşımı kapatırsa bir şey yapılmaz. Kopyalama düğmeleri yine çalışır.
      }
    },
    [liste, pano, paylasimMetni],
  );

  const dahaFazlaGoster = useCallback(() => {
    setOdakKodu(liste[gorunen]?.kod ?? null);
    setGorunen((g) => g + SAYFA_BOYU);
  }, [liste, gorunen]);

  const yetkiYok = sorgu.error instanceof ApiHatasi && sorgu.error.durum === 403;

  return {
    yukleniyor: sorgu.isPending || oturumYukleniyor,
    hata: sorgu.isError && !yetkiYok,
    yetkiYok,
    yetkiYokMetni: t('baglantilar:yetkiYok'),
    tekrarDene: () => {
      void sorgu.refetch();
    },
    bos: sorgu.isSuccess && toplam === 0,
    bosBaslik: ortakKodu === null ? t('baglantilar:bos.proje') : t('baglantilar:bos.kendi'),
    bosAciklama: t('baglantilar:bos.aciklama'),
    cevap,
    toplam,
    satirlar,
    /** Ekranda tek bağlantı varsa onun kopyalama düğmesi ana düğmedir. */
    tekBaglanti: toplam === 1,
    cerezBasligi: t('baglantilar:cerez.baslik'),
    cerezAciklamasi,
    listeAdi: t('baglantilar:liste.ad'),
    gorunenCumlesi:
      toplam > SAYFA_BOYU
        ? t('baglantilar:liste.gorunen', {
            toplam: sayi(toplam),
            gorunen: sayi(Math.min(gorunen, toplam)),
          })
        : null,
    dahaFazlaVar: gorunen < toplam,
    dahaFazlaGoster,
    paylasilabilir: Boolean(pano.paylas),
    kopyala,
    paylas,
    etiketler: {
      adres: t('baglantilar:etiket.adres'),
      metin: t('baglantilar:etiket.metin'),
      adresKopyala: t('baglantilar:dugme.adresKopyala'),
      metinKopyala: t('baglantilar:dugme.metinKopyala'),
      paylas: t('baglantilar:dugme.paylas'),
      dahaFazla: t('baglantilar:dugme.dahaFazla'),
    },
  };
}

export type BaglantilarGorunumu = ReturnType<typeof useBaglantilar>;
