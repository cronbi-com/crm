/**
 * Kullanıcının CRM'de ne yapabildiğini söyleyen ViewModel kancası.
 *
 * İzinleri sunucu verir. Bu kanca rol adına bakmaz ve izin hesaplamaz.
 * İzin gelene kadar bütün yazma izinleri kapalıdır. Böylece ekran izinsiz düğme göstermez.
 * Sunucu her yazma isteğinde izni yine denetler.
 */
import { useIzinlerSorgusu } from '../sorgular';

export interface IzinModeli {
  /** İzinler sunucudan geldiyse doğrudur. */
  hazir: boolean;
  /** İzinler okunamadıysa doğrudur. Ekran o zaman düğmelerin neden gizli olduğunu söyler. */
  okunamadi: boolean;
  /** İzinler geldi ve kullanıcı kayda yazamıyorsa doğrudur. Ekran salt okur cümlesini yazar. */
  saltOkur: boolean;
  yazabilir: boolean;
  /** Kullanıcı fırsat ve teklif yazabiliyorsa doğrudur. Müşteri desteği yazamaz. */
  firsatYazabilir: boolean;
  /** Kullanıcı satış toplamlarını, huniyi ve satış raporunu görebiliyorsa doğrudur. */
  satisRaporuGorebilir: boolean;
  /** Kullanıcı dosyadan toplu kayıt ekleyebiliyorsa doğrudur. */
  iceAktarabilir: boolean;
  /** Kullanıcı görebildiği her kaydı silebiliyorsa doğrudur. */
  silebilir: boolean;
  /** Kullanıcı kendi notunu, görüşmesini ve açtığı görevi silebiliyorsa doğrudur. */
  kendiKaydiniSilebilir: boolean;
  /** Sitede silme kurulu mu? Sunucu söylemediyse `null`. */
  silmeKurulu: boolean | null;
  /** Kullanıcı "Silinen kayıtlar" sayfasını açabiliyorsa doğrudur. */
  silinenleriGorebilir: boolean;
  birlestirebilir: boolean;
  teklifDurumuDegistirebilir: boolean;
  odemeOnaylayabilir: boolean;
  ayarYonetebilir: boolean;
  hazirYanitYonetebilir: boolean;
  sorumluAtayabilir: boolean;
  /** Kullanıcı ürün kataloğunu değiştirebiliyorsa doğrudur. */
  urunYonetebilir: boolean;
  /** Kullanıcı otomatik kuralları değiştirebiliyorsa doğrudur. */
  kuralYonetebilir: boolean;
}

export function useIzinler(): IzinModeli {
  const sorgu = useIzinlerSorgusu();
  const izin = sorgu.data;
  // Eski sunucuda silme uçları yoktur ve bu alan gelmez. O sunucuda silme düğmesi çizilmez.
  const silmeUcuVar = (izin?.kendi_kaydini_silebilir as boolean | undefined) !== undefined;
  return {
    hazir: izin !== undefined,
    okunamadi: izin === undefined && sorgu.isError,
    saltOkur: izin !== undefined && !izin.kayit_yazabilir,
    yazabilir: izin?.kayit_yazabilir ?? false,
    // Eski sunucu bu iki alanı göndermez. O sunucuda kayda yazan fırsata da yazardı ve raporu her rol görürdü.
    firsatYazabilir: izin?.firsat_yazabilir ?? izin?.kayit_yazabilir ?? false,
    satisRaporuGorebilir: izin?.satis_raporu_gorebilir ?? izin !== undefined,
    iceAktarabilir: izin?.ice_aktarabilir ?? false,
    silebilir: silmeUcuVar && (izin?.kayit_silebilir ?? false),
    kendiKaydiniSilebilir: izin?.kendi_kaydini_silebilir ?? false,
    silmeKurulu: silmeUcuVar ? (izin?.silme_kurulu ?? null) : null,
    silinenleriGorebilir: izin?.silinenleri_gorebilir ?? false,
    birlestirebilir: izin?.kayit_birlestirebilir ?? false,
    teklifDurumuDegistirebilir: izin?.teklif_durumu_degistirebilir ?? false,
    odemeOnaylayabilir: izin?.odeme_onaylayabilir ?? false,
    ayarYonetebilir: izin?.ayar_yonetebilir ?? false,
    hazirYanitYonetebilir: izin?.hazir_yanit_yonetebilir ?? false,
    sorumluAtayabilir: izin?.sorumlu_atayabilir ?? false,
    urunYonetebilir: izin?.urun_yonetebilir ?? false,
    kuralYonetebilir: izin?.kural_yonetebilir ?? false,
  };
}

/**
 * Fırsat ve teklif ekranlarının izinleri. `yazabilir` burada fırsatı ve teklifi yazabilmek demektir.
 * Müşteri desteği kayda not ve görev yazar ama fırsatı ve teklifi yalnız okur.
 */
export function useFirsatIzinleri(): IzinModeli {
  const izin = useIzinler();
  return {
    ...izin,
    yazabilir: izin.firsatYazabilir,
    saltOkur: izin.hazir && !izin.firsatYazabilir,
  };
}
