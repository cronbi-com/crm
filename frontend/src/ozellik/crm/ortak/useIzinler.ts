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
  silebilir: boolean;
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
  return {
    hazir: izin !== undefined,
    okunamadi: izin === undefined && sorgu.isError,
    saltOkur: izin !== undefined && !izin.kayit_yazabilir,
    yazabilir: izin?.kayit_yazabilir ?? false,
    silebilir: izin?.kayit_silebilir ?? false,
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
