/**
 * "Yapay zekâ" ayar ekranının ViewModel kancası.
 *
 * Ekranı yalnız sistem yöneticisi açar. Yetkiyi sunucu denetler: 403 gelirse ekran sunucunun
 * cümlesini yazar ve başka veri istemez.
 * Durum cümlelerini, hata cümlelerini ve geçiş cümlelerini sunucu yazar. Burada cümle üretilmez.
 * Her yazma işlemi sunucunun gerçek cevabını bekler. Ekran cevap gelmeden başarı göstermez.
 *
 * Anahtarın değeri bu kancanın durumuna hiç girmez. Değer yalnız işlevin girdisidir ve isteğin
 * gövdesinde gider. İstek bitince değere giden hiçbir başvuru kalmaz.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import {
  useYapayZekaAyarlari,
  useYapayZekaGecisleri,
  useYapayZekaKullanimi,
  yapayZekayiYenile,
  yetkiHatasiMi,
  yzAnahtarDegeriniYenile,
  yzAnahtarDegistir,
  yzAnahtarDene,
  yzAnahtarEkle,
  yzAnahtarSil,
  yzAyarDegistir,
  yzSaglayiciDegistir,
  yzSaglayiciEkle,
  yzSaglayiciSil,
  yzSirayiYaz,
  type YzAnahtar,
  type YzApiTuru,
  type YzAyarlar,
  type YzKademeKodu,
  type YzSaglayici,
} from '@/baglanti/api/yapayZeka';
import { sayi } from '@/uygulama/bicim';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import {
  ANAHTAR_ETIKETI,
  anahtarDurumAdi,
  anahtarDurumu,
  genelEtiket,
  sinirCumlesi,
  siraTasi,
  sonDortMetni,
  zamanMetni,
} from './model';

/** Yazma işleminin sonucu. Çekmecedeki form bu cümleyi kendi içinde gösterir. */
export interface IslemSonucu {
  tamam: boolean;
  metin: string;
}

/** Sonucun ekranda yazdığı yer: `genel`, `sinirlar`, `saglayicilar`, `saglayici:<kod>`, `anahtar:<kimlik>`. */
export type Hedef = string;

export interface EkranSonucu {
  hedef: Hedef;
  tur: 'tamam' | 'hata';
  metin: string;
}

export type OnayTuru =
  'salter-kapat' | 'saglayici-kapat' | 'saglayici-sil' | 'anahtar-kapat' | 'anahtar-sil';

/** Kullanıcının onayını bekleyen işlem. Onay gelmeden sunucuya istek gitmez. */
export interface Onay {
  tur: OnayTuru;
  /** Sağlayıcının kodu ya da anahtarın kimliği. Ana şalterde boştur. */
  kimlik: string;
  hedef: Hedef;
}

export type ModelDegerleri = Record<YzKademeKodu, string | null>;

export interface SaglayiciIstegi {
  kod: string;
  taban_adres?: string;
  api?: YzApiTuru;
}

export const saglayiciHedefi = (kod: string): Hedef => `saglayici:${kod}`;
export const anahtarHedefi = (kimlik: string): Hedef => `anahtar:${kimlik}`;

type OkumaDurumu = 'bekliyor' | 'yukleniyor' | 'hata' | 'hazir';

function okumaDurumu(
  etkin: boolean,
  sorgu: { data?: unknown; isPending: boolean; isError: boolean },
): OkumaDurumu {
  if (!etkin) return 'bekliyor';
  if (sorgu.data !== undefined) return 'hazir';
  if (sorgu.isError) return 'hata';
  return sorgu.isPending ? 'yukleniyor' : 'hazir';
}

export function useYapayZeka() {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const sorgu = useYapayZekaAyarlari();
  // Sunucu yetkiyi sonradan reddederse önbellekteki eski veri gösterilmez.
  // Örneğin kullanıcının sistem yöneticisi rolü oturum sürerken kaldırılır.
  const yetkiYok = yetkiHatasiMi(sorgu.error);
  const veri = yetkiYok ? undefined : sorgu.data;
  const acildi = veri !== undefined;
  const [gunSayisi, setGunSayisi] = useState(7);
  const [gecisSayfasi, setGecisSayfasi] = useState(1);
  const kullanimSorgusu = useYapayZekaKullanimi(gunSayisi, acildi);
  const gecisSorgusu = useYapayZekaGecisleri(gecisSayfasi, acildi);
  const [bekleyen, setBekleyen] = useState<{ hedef: Hedef; is: string } | null>(null);
  const [sonuc, setSonuc] = useState<EkranSonucu | null>(null);
  const [onay, setOnay] = useState<Onay | null>(null);
  /** Süren iş. Durum bir sonraki çizimde güncellenir. Bu başvuru çift tıklamayı hemen durdurur. */
  const mesgul = useRef(false);

  const saglayicilar: readonly YzSaglayici[] = veri?.saglayicilar ?? [];
  const saglayiciBul = (kod: string) => saglayicilar.find((s) => s.kod === kod);
  const anahtarBul = (kimlik: string): { anahtar: YzAnahtar; saglayici: YzSaglayici } | null => {
    for (const saglayici of saglayicilar) {
      const anahtar = saglayici.anahtarlar.find((a) => a.kimlik === kimlik);
      if (anahtar) return { anahtar, saglayici };
    }
    return null;
  };
  const saglayiciAdi = (kod: string): string =>
    saglayiciBul(kod)?.ad ?? veri?.eklenebilir_saglayicilar.find((s) => s.kod === kod)?.ad ?? kod;

  /**
   * Yazma işlemini çalıştırır. Aynı anda tek iş sürer. Sonuç sunucudan gelir:
   * başarıda işlemin cümlesi, hatada sunucunun cümlesi yazılır. Hatadan sonra veri yeniden okunur.
   * `basariHedefi` verilirse başarı cümlesi orada yazar. Örneğin silinen anahtarın satırı kalkar,
   * cümle sağlayıcının altında yazar.
   */
  async function calistir(
    hedef: Hedef,
    is: string,
    islem: () => Promise<string>,
    basariHedefi: Hedef = hedef,
  ) {
    if (mesgul.current) {
      // Başka bir iş sürüyor. İstek gitmez ve ekran bunu söyler. Sessizce yutulmaz.
      return { tamam: false, metin: t('yapay-zeka:sonuc.mesgul') } satisfies IslemSonucu;
    }
    mesgul.current = true;
    setBekleyen({ hedef, is });
    setSonuc(null);
    try {
      const metin = await islem();
      setSonuc({ hedef: basariHedefi, tur: 'tamam', metin });
      return { tamam: true, metin } satisfies IslemSonucu;
    } catch (h) {
      const metin = hataMesaji(h) ?? t('crm:durum.islemHatasi');
      setSonuc({ hedef, tur: 'hata', metin });
      void yapayZekayiYenile(istemci);
      return { tamam: false, metin } satisfies IslemSonucu;
    } finally {
      mesgul.current = false;
      setBekleyen(null);
    }
  }

  const sor = (tur: OnayTuru, kimlik: string, hedef: Hedef) => {
    if (mesgul.current) return;
    setSonuc(null);
    setOnay({ tur, kimlik, hedef });
  };

  function salteriYaz(acik: boolean) {
    void calistir('genel', 'salter', async () => {
      await yzAyarDegistir(istemci, { etkin: acik });
      return acik ? t('yapay-zeka:sonuc.salterAcildi') : t('yapay-zeka:sonuc.salterKapandi');
    });
  }

  function saglayiciEtkinYaz(kod: string, acik: boolean) {
    const ad = saglayiciAdi(kod);
    void calistir(saglayiciHedefi(kod), 'etkin', async () => {
      await yzSaglayiciDegistir(istemci, kod, { etkin: acik });
      return acik
        ? t('yapay-zeka:sonuc.saglayiciAcildi', { ad })
        : t('yapay-zeka:sonuc.saglayiciKapandi', { ad });
    });
  }

  function saglayiciSilYaz(kod: string) {
    const ad = saglayiciAdi(kod);
    // Silinen sağlayıcının yüzeyi kalkar. Başarı cümlesi listenin altında yazar.
    void calistir(
      saglayiciHedefi(kod),
      'sil',
      async () => {
        await yzSaglayiciSil(istemci, kod);
        return t('yapay-zeka:sonuc.saglayiciSilindi', { ad });
      },
      'saglayicilar',
    );
  }

  function anahtarEtkinYaz(kimlik: string, acik: boolean) {
    const etiket = anahtarBul(kimlik)?.anahtar.etiket ?? '';
    void calistir(anahtarHedefi(kimlik), 'etkin', async () => {
      await yzAnahtarDegistir(istemci, kimlik, { etkin: acik });
      return acik
        ? t('yapay-zeka:sonuc.anahtarAcildi', { etiket })
        : t('yapay-zeka:sonuc.anahtarKapandi', { etiket });
    });
  }

  function anahtarSilYaz(kimlik: string) {
    const bulunan = anahtarBul(kimlik);
    const etiket = bulunan?.anahtar.etiket ?? '';
    // Silinen anahtarın satırı kalkar. Başarı cümlesi bu yüzden sağlayıcının altında yazar.
    // Hata olursa satır yerinde kalır ve sunucunun cümlesi satırın altında yazar.
    void calistir(
      anahtarHedefi(kimlik),
      'sil',
      async () => {
        await yzAnahtarSil(istemci, kimlik);
        return t('yapay-zeka:sonuc.anahtarSilindi', { etiket });
      },
      bulunan ? saglayiciHedefi(bulunan.saglayici.kod) : 'saglayicilar',
    );
  }

  /** Kullanıcı onay verince bekleyen işlemi çalıştırır. Başka iş sürerken onay yerinde bekler. */
  function onayla() {
    if (onay === null || mesgul.current) return;
    const { tur, kimlik } = onay;
    setOnay(null);
    if (tur === 'salter-kapat') salteriYaz(false);
    else if (tur === 'saglayici-kapat') saglayiciEtkinYaz(kimlik, false);
    else if (tur === 'saglayici-sil') saglayiciSilYaz(kimlik);
    else if (tur === 'anahtar-kapat') anahtarEtkinYaz(kimlik, false);
    else anahtarSilYaz(kimlik);
  }

  function saglayiciTasi(kod: string, yon: -1 | 1) {
    const sira = siraTasi(
      saglayicilar.map((s) => s.kod),
      kod,
      yon,
    );
    if (sira === null) return;
    void calistir(saglayiciHedefi(kod), yon === -1 ? 'yukari' : 'asagi', async () => {
      const yeni = await yzSirayiYaz(istemci, sira);
      const birincil = yeni.saglayicilar.find((s) => s.birincil);
      return birincil
        ? t('yapay-zeka:sonuc.siraDegisti', { ad: birincil.ad })
        : t('yapay-zeka:sonuc.siraDegistiAcikYok');
    });
  }

  function gorunum(ayarlar: YzAyarlar) {
    const kademeler = ayarlar.kademeler;
    return ayarlar.saglayicilar.map((s, yer) => {
      const kendiAnahtari = s.anahtarlar.some((a) => a.kaynak === 'kendi');
      return {
        kod: s.kod,
        ad: s.ad,
        siraNo: yer + 1,
        birincil: s.birincil,
        etkin: s.etkin,
        adres: s.taban_adres,
        oncelikCumlesi: !s.etkin
          ? t('yapay-zeka:saglayici.kapaliCumle')
          : s.birincil
            ? t('yapay-zeka:saglayici.birincilCumle')
            : t('yapay-zeka:saglayici.siraCumlesi', { sira: yer + 1 }),
        hazirCumlesi:
          s.hazir_anahtar_sayisi > 0
            ? t('yapay-zeka:saglayici.hazirAnahtar', { count: s.hazir_anahtar_sayisi })
            : t('yapay-zeka:saglayici.hazirAnahtarYok'),
        /** Sağlayıcı Frappe'nin kendi ekranında da bağlıysa doğrudur. */
        frappeDe: s.kaynaklar.includes('frappe-flow'),
        modeller: kademeler.map((k) => ({
          kod: k.kod,
          ad: k.ad,
          model: s.modeller[k.kod] ?? null,
        })),
        yukari: yer > 0,
        asagi: yer < ayarlar.saglayicilar.length - 1,
        /** Sunucu yalnız kendi kaydı olan ve anahtarı olmayan sağlayıcıyı siler. */
        silinebilir: s.kaynaklar.includes('kendi') && !kendiAnahtari,
        anahtarlar: s.anahtarlar.map((a) => {
          const durum = anahtarDurumu(a);
          return {
            kimlik: a.kimlik,
            etiket: a.etiket,
            sonDort: sonDortMetni(t, a.son_dort),
            sonDortErisim: a.son_dort
              ? t('yapay-zeka:anahtar.sonDortErisim', { sonDort: a.son_dort })
              : t('yapay-zeka:anahtar.sonDortYok'),
            durum,
            durumAdi: anahtarDurumAdi(t, durum),
            etiketDurumu: ANAHTAR_ETIKETI[durum],
            durumCumlesi: a.durum_cumlesi,
            sonHataCumlesi: a.son_hata_cumlesi
              ? t('yapay-zeka:anahtar.sonHata', { cumle: a.son_hata_cumlesi })
              : null,
            etkin: a.etkin,
            /** Frappe'nin kendi ekranındaki anahtar burada değişmez ve silinmez. */
            saltOkunur: a.kaynak === 'frappe-flow',
            /** Açık ama kullanılamayan anahtar yeniden açılabilir. */
            yenidenAcilir: a.etkin && !a.kullanilabilir,
          };
        }),
      };
    });
  }

  const kullanim = kullanimSorgusu.data;
  const gecisler = gecisSorgusu.data;
  const gecisSayfaSayisi = gecisler
    ? Math.max(1, Math.ceil(gecisler.toplam / Math.max(1, gecisler.sayfa_boyutu)))
    : 1;

  return {
    durum: yetkiYok ? ('yasak' as const) : sayfaDurumu(true, sorgu),
    /** Sunucunun cümlesi. Yetki yoksa "Bu ekranı yalnız sistem yöneticisi açabilir." yazar. */
    hataMesaji: hataMesaji(sorgu.error),
    tekrarDene: () => void sorgu.refetch(),
    /** Örnek veri açıksa ekran bunu tek cümleyle söyler. Örnek veri canlı veri gibi sunulmaz. */
    ornekVeri: ORNEK_VERI_ETKIN,
    genel: {
      cumle: veri?.durum_cumlesi ?? '',
      etiket: genelEtiket(t, veri?.durum_kodu ?? null),
      acik: veri?.etkin ?? false,
      kullanilabilir: veri?.kullanilabilir ?? false,
    },
    sinirlar: {
      proje: veri?.gunluk_proje_siniri ?? 0,
      kullanici: veri?.gunluk_kullanici_siniri ?? 0,
      projeCumlesi: sinirCumlesi(t, 'proje', veri?.gunluk_proje_siniri ?? 0),
      kullaniciCumlesi: sinirCumlesi(t, 'kullanici', veri?.gunluk_kullanici_siniri ?? 0),
    },
    saglayicilar: veri ? gorunum(veri) : [],
    eklenebilir: (veri?.eklenebilir_saglayicilar ?? []).map((s) => ({
      kod: s.kod,
      ad: s.ad,
      adresGerekli: s.adres_gerekli,
    })),
    apiTurleri: veri?.api_turleri ?? [],
    kademeler: veri?.kademeler ?? [],
    frappeEslenemeyenler: (veri?.frappe_ekrani.eslenemeyenler ?? []).map((e) => ({
      kod: e.kod ?? '',
      neden: e.neden ?? '',
    })),
    kullanim: {
      durum: okumaDurumu(acildi, kullanimSorgusu),
      gunSayisi,
      gunSayisiDegistir: setGunSayisi,
      tekrarDene: () => void kullanimSorgusu.refetch(),
      cumle: kullanim?.cumle ?? '',
      bos: (kullanim?.kalemler.length ?? 0) === 0,
      /** Sayıların cümleleri. Toplamları sunucu verir, burada toplama yapılmaz. */
      toplamCumleleri:
        kullanim && kullanim.kalemler.length > 0
          ? [
              t('yapay-zeka:kullanim.yanitlanan', { sayi: sayi(kullanim.toplam.yanitlanan ?? 0) }),
              t('yapay-zeka:kullanim.belirtecler', {
                girdi: sayi(kullanim.toplam.girdi_belirtec ?? 0),
                cikti: sayi(kullanim.toplam.cikti_belirtec ?? 0),
              }),
            ]
          : [],
      satirlar: (kullanim?.kalemler ?? []).map((k, yer) => ({
        anahtar: String(yer),
        ozellik: k.ozellik ?? '',
        saglayici: saglayiciAdi(k.saglayici ?? ''),
        model: k.model ?? '',
        sonuc: k.sonuc_cumlesi ?? '',
        istek: sayi(k.istek ?? 0),
        girdi: sayi(k.girdi_belirtec ?? 0),
        cikti: sayi(k.cikti_belirtec ?? 0),
        proje: k.proje ?? t('yapay-zeka:kullanim.projeYok'),
        kullanici: k.kullanici ?? t('yapay-zeka:kullanim.kullaniciYok'),
      })),
    },
    gecisler: {
      durum: okumaDurumu(acildi, gecisSorgusu),
      tekrarDene: () => void gecisSorgusu.refetch(),
      bos: (gecisler?.gecisler.length ?? 0) === 0,
      toplamCumlesi: gecisler ? t('yapay-zeka:gecisler.toplam', { count: gecisler.toplam }) : '',
      sayfa: gecisSayfasi,
      sayfaSayisi: gecisSayfaSayisi,
      oncekiSayfa: () => setGecisSayfasi((s) => Math.max(1, s - 1)),
      sonrakiSayfa: () => setGecisSayfasi((s) => Math.min(gecisSayfaSayisi, s + 1)),
      satirlar: (gecisler?.gecisler ?? []).map((g, yer) => ({
        kod: g.kod ?? String(yer),
        zaman: zamanMetni(t, g.zaman),
        cumle: g.cumle ?? '',
      })),
    },
    bekleyen,
    sonuc,
    onay,

    /** Ana şalter. Kapatmak onay ister. Açmak hemen yazılır. */
    salteriDegistir: (acik: boolean) =>
      acik ? salteriYaz(true) : sor('salter-kapat', '', 'genel'),

    /** Günlük sınırları yazar. Değişmeyen sınır gönderilmez. */
    sinirlariKaydet: (yeni: { proje: number; kullanici: number }): Promise<IslemSonucu> => {
      const degisen: { gunluk_proje_siniri?: number; gunluk_kullanici_siniri?: number } = {};
      if (yeni.proje !== veri?.gunluk_proje_siniri) degisen.gunluk_proje_siniri = yeni.proje;
      if (yeni.kullanici !== veri?.gunluk_kullanici_siniri) {
        degisen.gunluk_kullanici_siniri = yeni.kullanici;
      }
      if (Object.keys(degisen).length === 0) {
        const metin = t('yapay-zeka:sinirlar.degismedi');
        setSonuc({ hedef: 'sinirlar', tur: 'tamam', metin });
        return Promise.resolve({ tamam: true, metin });
      }
      return calistir('sinirlar', 'kaydet', async () => {
        await yzAyarDegistir(istemci, degisen);
        return t('yapay-zeka:sonuc.sinirlarKaydedildi');
      });
    },

    saglayiciTasi,

    /** Sağlayıcıyı açar ya da kapatır. Kapatmak onay ister. */
    saglayiciEtkin: (kod: string, acik: boolean) =>
      acik ? saglayiciEtkinYaz(kod, true) : sor('saglayici-kapat', kod, saglayiciHedefi(kod)),

    saglayiciSilmeyiSor: (kod: string) => sor('saglayici-sil', kod, saglayiciHedefi(kod)),

    saglayiciEkle: (istek: SaglayiciIstegi): Promise<IslemSonucu> =>
      calistir(saglayiciHedefi(istek.kod), 'ekle', async () => {
        const yeni = await yzSaglayiciEkle(istemci, istek);
        const ad = yeni.saglayicilar.find((s) => s.kod === istek.kod)?.ad ?? istek.kod;
        return t('yapay-zeka:sonuc.saglayiciEklendi', { ad });
      }),

    modelleriKaydet: (kod: string, modeller: ModelDegerleri): Promise<IslemSonucu> => {
      const ad = saglayiciAdi(kod);
      return calistir(saglayiciHedefi(kod), 'modeller', async () => {
        await yzSaglayiciDegistir(istemci, kod, { modeller });
        return t('yapay-zeka:sonuc.modellerKaydedildi', { ad });
      });
    },

    /**
     * Anahtar ekler. `deger` anahtarın değeridir. Değer bu kancanın durumuna yazılmaz.
     * Sunucu yalnız etiketi ve son dört harfi döner.
     */
    anahtarEkle: (kod: string, etiket: string, deger: string): Promise<IslemSonucu> =>
      calistir(saglayiciHedefi(kod), 'anahtar-ekle', async () => {
        const eklenen = await yzAnahtarEkle(istemci, kod, etiket, deger);
        return t('yapay-zeka:sonuc.anahtarEklendi', { etiket: eklenen.etiket });
      }),

    /** Anahtarın değerini yeniler. Eski değer gösterilmez. Yeni değer durumda tutulmaz. */
    degeriYenile: (kimlik: string, deger: string): Promise<IslemSonucu> =>
      calistir(anahtarHedefi(kimlik), 'deger', async () => {
        const yenilenen = await yzAnahtarDegeriniYenile(istemci, kimlik, deger);
        return t('yapay-zeka:sonuc.degerYenilendi', { etiket: yenilenen.etiket });
      }),

    /** Anahtarı açar ya da kapatır. Kapatmak onay ister. */
    anahtarEtkin: (kimlik: string, acik: boolean) =>
      acik ? anahtarEtkinYaz(kimlik, true) : sor('anahtar-kapat', kimlik, anahtarHedefi(kimlik)),

    anahtarSilmeyiSor: (kimlik: string) => sor('anahtar-sil', kimlik, anahtarHedefi(kimlik)),

    yenidenAc: (kimlik: string) => {
      void calistir(anahtarHedefi(kimlik), 'yeniden-ac', async () => {
        const acilan = await yzAnahtarDegistir(istemci, kimlik, { yeniden_ac: true });
        return t('yapay-zeka:sonuc.yenidenAcildi', { etiket: acilan.etiket });
      });
    },

    /** Anahtarı canlı dener. Sonuç cümlesini sunucu yazar. Başarısız deneme hata olarak yazılır. */
    dene: (kimlik: string) => {
      if (mesgul.current) return;
      mesgul.current = true;
      const hedef = anahtarHedefi(kimlik);
      setBekleyen({ hedef, is: 'dene' });
      setSonuc(null);
      yzAnahtarDene(istemci, kimlik)
        .then((deneme) =>
          setSonuc({ hedef, tur: deneme.tamam ? 'tamam' : 'hata', metin: deneme.cumle }),
        )
        .catch((h: unknown) => {
          setSonuc({ hedef, tur: 'hata', metin: hataMesaji(h) ?? t('crm:durum.islemHatasi') });
          void yapayZekayiYenile(istemci);
        })
        .finally(() => {
          mesgul.current = false;
          setBekleyen(null);
        });
    },

    onayla,
    vazgec: () => setOnay(null),
  };
}

export type YapayZekaModeli = ReturnType<typeof useYapayZeka>;
export type SaglayiciGorunumu = YapayZekaModeli['saglayicilar'][number];
export type AnahtarGorunumu = SaglayiciGorunumu['anahtarlar'][number];
