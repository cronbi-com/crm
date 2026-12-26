/**
 * İşleyicilerin ortak yardımcıları: yanıt, hata ve yetki bağlamı.
 *
 * Yetki sunucuda denetlenir. Örnek API de sunucu gibi davranır:
 * ortak yalnız kendi verisini alır, yönetim uçları ortağa 403 döner.
 */
import { HttpResponse, type DefaultBodyType, type JsonBodyType } from 'msw';
import { ORNEK_VERI_BASLIGI } from '../ornekVeri';
import { meta } from './veri';
import { oturumAcikMi, ornekOturum, ornekProje } from './oturumDurumu';
import type { Proje, Rol, Sema } from './tipler';
import { AY_DESENI, ayEkle } from './bicim';

/** Bütün örnek uçların öneki. Yıldız her kökeni eşler. */
export const API = '*/api/v1';

const BASLIKLAR = { [ORNEK_VERI_BASLIGI]: '1' };

/**
 * İşleyicilerin döndürdüğü tek yanıt tipi. Başarılı yanıt ve hata aynı tipte olur.
 * Böylece msw yanıt gövdesini ilk `return` satırından çıkarmaz.
 */
export type OrnekYanit = HttpResponse<DefaultBodyType>;

export function yanit(govde: JsonBodyType, durum = 200): OrnekYanit {
  return HttpResponse.json(govde, { status: durum, headers: BASLIKLAR });
}

export function bosYanit(durum = 204): OrnekYanit {
  return new HttpResponse(null, { status: durum, headers: BASLIKLAR });
}

export function hata(durum: number, kod: string, mesaj: string): OrnekYanit {
  const govde: Sema<'Hata'> = { kod, mesaj };
  return HttpResponse.json(govde, { status: durum, headers: BASLIKLAR });
}

export const HATALAR = {
  oturumYok: () => hata(401, 'oturum-yok', 'Oturumunuz kapalı. Lütfen giriş yapın.'),
  yetkiYok: () => hata(403, 'yetki-yok', 'Bu bilgiyi görme izniniz yok.'),
  kayitYok: () => hata(404, 'kayit-yok', 'Aradığınız kayıt bulunamadı.'),
  ayGecersiz: () => hata(400, 'ay-gecersiz', 'Ayı 2026-11 biçiminde yazın.'),
};

const PERSONEL: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'destek'];
/** Hakediş ve ödeme bilgisini görebilen roller. Listede olmayan rol göremez. */
const HAKEDIS_ROLLERI: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'];

export type Baglam = {
  oturum: Sema<'Oturum'>;
  rol: Rol;
  proje: Proje;
  /** Ortak ya da ağ lideriyse kendi kodu. */
  ortakKodu: string | null;
  /** Sahip, muhasebe, operasyon ya da müşteri desteği ise doğrudur. */
  personel: boolean;
  /** Rol hakediş ve ödeme bilgisini görebiliyorsa doğrudur. */
  hakedisGorur: boolean;
};

/** Oturum yoksa 401 yanıtı döner. */
export function baglamAl(): Baglam | OrnekYanit {
  if (!oturumAcikMi()) return HATALAR.oturumYok();
  const oturum = ornekOturum();
  return {
    oturum,
    rol: oturum.aktif_rol,
    // Oturum yanıtındaki proje kodu serbest metindir. Örnek sunucu kendi projesini alan adından bilir.
    proje: ornekProje(),
    ortakKodu: oturum.ortak_kodu,
    personel: PERSONEL.includes(oturum.aktif_rol),
    hakedisGorur: HAKEDIS_ROLLERI.includes(oturum.aktif_rol),
  };
}

/** Yalnız yönetim ekibi için. Ortak ve ağ lideri 403 alır. */
export function personelBaglami(): Baglam | OrnekYanit {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  if (!b.personel) return HATALAR.yetkiYok();
  return b;
}

export const BU_AY = meta.bu_ay;
export const ONCEKI_AY = ayEkle(meta.bu_ay, -1);

/** Ay sorgusunu okur. Yoksa bu ayı verir. Biçim yanlışsa `null` döner. */
export function aySorgusu(adres: URL): string | null {
  const ay = adres.searchParams.get('ay') ?? BU_AY;
  return AY_DESENI.test(ay) ? ay : null;
}

/** Ortağın kendi kaydı mı, ya da personelin projesinde mi. */
export function gorebilir(b: Baglam, ortakKodu: string): boolean {
  if (b.personel) return ortakKodu.startsWith(`${b.proje}-`);
  return b.ortakKodu === ortakKodu;
}
