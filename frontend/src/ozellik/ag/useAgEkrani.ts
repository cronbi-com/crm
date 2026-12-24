import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN, type Sema } from '@/baglanti/api';
import { aiEylemManifesti, type AiBaglami } from '@/katalog/ai';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { useAgSorgusu } from './sorgular';

/** Bir sayfada açılan en üst satır sayısı. Yönetim ekibi çok kök görür. */
export const SAYFA_BOYU = 10;

/** Tutarın yeri `{{tutar}}` ile gösterilen cümle. Tutar sunucudan gelir. */
export interface TutarliCumle {
  kalip: string;
  deger: number;
}

/** Ağdaki bir kişinin AI bağlamları. */
export interface AgAiBaglamlari {
  /** Kişinin ağ payı kaydı. Eylemler sunucudan gelir. Ad gizliyse konu da gizlidir. */
  ai: AiBaglami;
  /** Tutar cümlelerinin bağlamı. Açıklama, soru ve rapor sunar. */
  tutarAi: AiBaglami;
  /** Grafik ve tablo gibi çok kayıtlı görünümün bağlamı. Yalnız soru ve rapor sunar. */
  ozetAi: AiBaglami;
}

/**
 * Bir ağ düğümünün AI bağlamlarını kurar. Tutar konuya girmez.
 * `ozetKonu` çok kayıtlı görünümün adıdır. Verilmezse kişinin konusu kullanılır.
 * Sunucunun kapattığı eylem bütün bağlamlarda kapalı kalır.
 */
export function agAiBaglamlari(
  dugum: Pick<Sema<'AgDugumu'>, 'ortak_kodu' | 'eylemler'>,
  konu: string,
  veriZamani: string | undefined,
  ozetKonu: string = konu,
): AgAiBaglamlari {
  const ai: AiBaglami = {
    nesne: { tur: 'ag-payi', kimlik: dugum.ortak_kodu },
    konu,
    uretim: ORNEK_VERI_ETKIN ? 'ornek' : 'kural',
    veriZamani,
    ...aiEylemManifesti(dugum.eylemler),
  };
  const sec = (izin: readonly string[]): AiBaglami => ({
    ...ai,
    eylemler: ai.eylemler?.filter((e) => izin.includes(e)),
    yasakEylemler: ai.yasakEylemler?.filter((y) => izin.includes(y.eylem)),
  });
  return {
    ai,
    tutarAi: sec(['acikla', 'sor', 'rapor']),
    ozetAi: { ...sec(['sor', 'rapor']), konu: ozetKonu },
  };
}

export interface AgSatiri extends AgAiBaglamlari {
  kod: string;
  ad: string;
  turAdi: string;
  /** "Siz", "1. seviye" gibi kısa seviye sözü. */
  seviyeMetni: string;
  kendisi: boolean;
  /** Ayrıntı adresindeki ortak kodu. Bakan kişinin kendi satırında boştur. */
  baglanti: string | null;
  tutarlar: TutarliCumle[];
  musteriMetni: string | null;
  /** Politika bir bilgiyi gizlerse satır başına tek cümle. */
  gizliMetni: string | null;
  altlar: AgSatiri[];
  /** Ağdaki derinlik sayısı. Ortakta 0 bakan kişidir. Yönetimde en üst 1'dir. */
  seviye: number;
  /** Politika adı gizlerse doğrudur. Telefon bu durumda baş harf yerine simge çizer. */
  adGizli: boolean;
  /** Avatarda gösterilen en çok iki baş harf. */
  basHarfler: string;
  /** Bu kişinin kimin altında olduğunu söyleyen cümle. Bakan kişinin kendi satırında boştur. */
  ustMetni: string | null;
  /** Doğrudan altındaki kişi sayısının kısa sözü, örneğin "Altında 3 kişi". */
  altSayisiMetni: string | null;
  /** Doğrudan altındakiler dışında daha derindeki kişiler için cümle. */
  derinMetni: string | null;
}

export interface AgEkrani {
  yukleniyor: boolean;
  hata: boolean;
  tekrarDene: () => void;
  bos: boolean;
  cevap: string | null;
  cevapAciklamasi: string | null;
  politikaAciklamasi: string | null;
  listeBasligi: string;
  satirlar: AgSatiri[];
  dahaFazlaVar: boolean;
  dahaFazlaGoster: () => void;
  /** Yalnız bütün kökler görünmüyorsa dolu olur. */
  gosterilenMetni: string | null;
  /** Son açılan parçanın ilk satırı. Odak buraya taşınır. */
  yeniIlkSira: number | null;
  /** Her seviyede kaç kişi olduğunu söyleyen cümleler. Sayılar listeden sayılır. */
  seviyeCumleleri: string[];
  /**
   * Cevap bölümünün AI bağlamı. Ortakta cevap kendi ağıdır. Yalnız soru ve rapor sunar.
   * Yönetim ekibinde cevap tek bir kayda ait değildir. Bu yüzden bağlam yoktur.
   */
  cevapAi?: AiBaglami;
}

type Dugum = Sema<'AgDugumu'>;

/** Adın ilk iki kelimesinin baş harfleri. Yalnız görünüm içindir. */
export function basHarfleri(ad: string): string {
  return ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kelime) => kelime.charAt(0).toLocaleUpperCase('tr'))
    .join('');
}

function kisiSayisi(dugum: Dugum): number {
  return dugum.alt_ortaklar.reduce((toplam, alt) => toplam + 1 + kisiSayisi(alt), 0);
}

export function useAgEkrani(): AgEkrani {
  const { t } = useTranslation();
  const sorgu = useAgSorgusu();
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const [acik, setAcik] = useState(SAYFA_BOYU);
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const kendiKodu = oturum?.ortakKodu ?? null;
  const veriZamani =
    sorgu.dataUpdatedAt > 0 ? new Date(sorgu.dataUpdatedAt).toISOString() : undefined;

  const hazir = useMemo(() => {
    const veri = sorgu.data;
    if (!veri) return null;

    const adlarGorunur = veri.politika.ad_gorunur;

    function ustCumlesi(ust: Dugum | null, ustKendisi: boolean, ustAdGizli: boolean): string {
      if (!ust) return t('ag:agac.enUstte');
      if (ustKendisi) return t('ag:agac.sizinAltinizda');
      if (ustAdGizli) return t('ag:agac.gizliAltinda');
      return t('ag:agac.altinda', { ad: ust.ad });
    }

    function satir(dugum: Dugum, ust: Dugum | null = null): AgSatiri {
      const kendisi = !personel && dugum.ortak_kodu === kendiKodu;
      const ustKendisi = Boolean(ust && !personel && ust.ortak_kodu === kendiKodu);
      const adGizli = !kendisi && !adlarGorunur;
      const tutarlar: TutarliCumle[] = [];
      const yer = { tutar: '{{tutar}}' };
      if (dugum.bu_ay_hakedis !== null) {
        tutarlar.push({
          kalip: kendisi ? t('ag:liste.buAySiz', yer) : t('ag:liste.buAy', yer),
          deger: dugum.bu_ay_hakedis,
        });
      }
      if (dugum.toplam_hakedis !== null) {
        tutarlar.push({
          kalip: kendisi ? t('ag:liste.toplamSiz', yer) : t('ag:liste.toplam', yer),
          deger: dugum.toplam_hakedis,
        });
      }
      let musteriMetni: string | null = null;
      if (dugum.musteri_sayisi !== null) {
        const adet = { sayi: sayi(dugum.musteri_sayisi) };
        if (dugum.musteri_sayisi === 0) {
          musteriMetni = kendisi ? t('ag:liste.musteriYokSiz') : t('ag:liste.musteriYok');
        } else {
          musteriMetni = kendisi ? t('ag:liste.musteriSiz', adet) : t('ag:liste.musteri', adet);
        }
      }
      const hakedisGizli = dugum.bu_ay_hakedis === null || dugum.toplam_hakedis === null;
      const musteriGizli = dugum.musteri_sayisi === null;
      let gizliMetni: string | null = null;
      if (hakedisGizli && musteriGizli) gizliMetni = t('ag:liste.gizliIkisi');
      else if (hakedisGizli) gizliMetni = t('ag:liste.gizliHakedis');
      else if (musteriGizli) gizliMetni = t('ag:liste.gizliMusteri');

      // Yönetim ekibinde en üst ortaklar 1. seviyedir. Ortakta 0 seviyesi bakan kişidir.
      const gorunenSeviye = personel ? dugum.seviye + 1 : dugum.seviye;
      return {
        ...agAiBaglamlari(
          dugum,
          kendisi ? t('ag:ai.konuSiz') : t('ag:ai.konu', { ad: dugum.ad }),
          veriZamani,
        ),
        kod: dugum.ortak_kodu,
        ad: dugum.ad,
        turAdi: dugum.tur_adi,
        seviyeMetni: kendisi ? t('ag:liste.siz') : t('ag:liste.seviye', { seviye: gorunenSeviye }),
        kendisi,
        baglanti: kendisi ? null : dugum.ortak_kodu,
        tutarlar,
        musteriMetni,
        gizliMetni,
        altlar: dugum.alt_ortaklar.map((alt) => satir(alt, dugum)),
        seviye: gorunenSeviye,
        adGizli,
        basHarfler: adGizli ? '' : basHarfleri(dugum.ad),
        ustMetni: kendisi ? null : ustCumlesi(ust, ustKendisi, !ustKendisi && !adlarGorunur),
        altSayisiMetni:
          dugum.alt_ortaklar.length > 0
            ? t('ag:agac.altSayisi', { sayi: sayi(dugum.alt_ortaklar.length) })
            : null,
        derinMetni:
          kisiSayisi(dugum) > dugum.alt_ortaklar.length
            ? t('ag:agac.derin', { sayi: sayi(kisiSayisi(dugum) - dugum.alt_ortaklar.length) })
            : null,
      };
    }

    // Alt ağı olan kökler önce gelir. Sıra kendi içinde korunur.
    const kokler = [...veri.dugumler].sort(
      (a, b) => Number(b.alt_ortaklar.length > 0) - Number(a.alt_ortaklar.length > 0),
    );
    const altSayisi = veri.dugumler.reduce((toplam, d) => toplam + kisiSayisi(d), 0);
    let cevap: string;
    let cevapAciklamasi: string | null = null;
    if (personel) {
      const ortakSayisi = veri.dugumler.length + altSayisi;
      cevap =
        ortakSayisi === 0 ? t('ag:cevap.agdaYok') : t('ag:cevap.agda', { sayi: sayi(ortakSayisi) });
      if (ortakSayisi > 0) cevapAciklamasi = t('ag:cevap.personelSeviyeAciklamasi');
    } else {
      cevap =
        altSayisi === 0
          ? t('ag:cevap.altinizdaYok')
          : t('ag:cevap.altinizda', { sayi: sayi(altSayisi) });
      if (altSayisi > 0) cevapAciklamasi = t('ag:cevap.seviyeAciklamasi');
    }
    // Her seviyedeki kişiler sayılır. Bakan ortağın kendi satırı sayılmaz.
    const seviyeler = new Map<number, number>();
    function say(dugum: Dugum) {
      const kendisi = !personel && dugum.ortak_kodu === kendiKodu;
      if (!kendisi) {
        const seviye = personel ? dugum.seviye + 1 : dugum.seviye;
        seviyeler.set(seviye, (seviyeler.get(seviye) ?? 0) + 1);
      }
      dugum.alt_ortaklar.forEach(say);
    }
    veri.dugumler.forEach(say);
    const seviyeCumleleri = [...seviyeler.entries()]
      .sort(([a], [b]) => a - b)
      .map(([seviye, adet]) => t('ag:agac.seviyede', { seviye, sayi: sayi(adet) }));
    const kendiDugumu = personel
      ? undefined
      : veri.dugumler.find((d) => d.ortak_kodu === kendiKodu);
    const cevapAi = kendiDugumu
      ? agAiBaglamlari(kendiDugumu, t('ag:ai.agKonusu'), veriZamani).ozetAi
      : undefined;
    return {
      kokler,
      satir,
      cevap,
      cevapAi,
      cevapAciklamasi,
      politika: veri.politika.aciklama,
      seviyeCumleleri,
    };
  }, [sorgu.data, personel, kendiKodu, t, veriZamani]);

  const kokler = hazir?.kokler ?? [];
  const gorunenSayisi = Math.min(kokler.length, acik);
  const satirlar = useMemo(
    () => (hazir ? hazir.kokler.slice(0, acik).map((kok) => hazir.satir(kok)) : []),
    [hazir, acik],
  );
  const dahaFazlaVar = kokler.length > acik;

  return {
    yukleniyor: sorgu.isPending || oturumYukleniyor,
    hata: sorgu.isError,
    tekrarDene: () => void sorgu.refetch(),
    bos: hazir !== null && kokler.length === 0,
    cevap: hazir?.cevap ?? null,
    cevapAi: hazir?.cevapAi,
    cevapAciklamasi: hazir?.cevapAciklamasi ?? null,
    politikaAciklamasi: hazir?.politika ?? null,
    listeBasligi: personel ? t('ag:liste.personelBaslik') : t('ag:liste.baslik'),
    satirlar,
    dahaFazlaVar,
    dahaFazlaGoster: () => setAcik((n) => n + SAYFA_BOYU),
    gosterilenMetni: dahaFazlaVar
      ? t('ag:liste.gosterilen', { toplam: sayi(kokler.length), gorunen: sayi(gorunenSayisi) })
      : null,
    yeniIlkSira: acik > SAYFA_BOYU ? acik - SAYFA_BOYU : null,
    seviyeCumleleri: hazir?.seviyeCumleleri ?? [],
  };
}

/** Özet yalnız veri hazırken yazılır. Yüklenirken ve hatada başlığın yanında soru durur. */
export function agOzetiVar(ekran: AgEkrani): boolean {
  return !ekran.yukleniyor && !ekran.hata && !ekran.bos && Boolean(ekran.cevap);
}
