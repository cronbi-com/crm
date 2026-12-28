/**
 * Ekranın asistan bağlamı (sözleşme C2) ve kapsam çubuğunun verisi.
 *
 * Bağlam tek kaynaktan kurulur. Kapsam çubuğu ve asistan aynı bilgiyi görür.
 * Bilgi dört yerden gelir:
 * 1. Ekran: açık rotanın adres kimliği ve başlığı.
 * 2. Ay: rotadaki `$ay`, yoksa adresteki `ay` süzgeci, o da yoksa kabuğun seçili ayı.
 * 3. Kayıt: rotadaki `$ortakKodu` ya da `$musteriKodu`.
 * 4. Süzgeçler: adresin arama değerleri. Yalnız tanınan anahtarlar alınır.
 *
 * Tutar ya da gizli alan bağlama girmez. Sunucu kapsamı ve yetkiyi yeniden denetler.
 */
import { ASISTAN_ACIK } from '@/baglanti/kip';
import { skipToken, useQuery } from '@tanstack/react-query';
import { useMatches, useRouter, useRouterState } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { ORNEK_VERI_ETKIN, sorguAnahtari } from '@/baglanti/api';
import {
  ekrandakiAiKayitlari as kayitlariOku,
  type AiBaglami,
  type AiNesne,
  type AiUretim,
} from '@/katalog/ai';
import type { KapsamParcasi } from '@/katalog/KapsamCubugu';
import { ADRESLER } from '@/uygulama/adresler';
import { ay as ayMetni, gecerliAyMi } from '@/uygulama/bicim';
import { useAdresBasligi } from './useAdresBasligi';
import { useKapsam } from './useKapsam';

/** Bu kurulumda asistan var mı? Frappe CRM kipinde yoktur. */
export const ASISTAN_VAR = ASISTAN_ACIK;

/**
 * Kapsam çubuğunun tanıdığı adres anahtarları. Başka anahtar çubukta görünmez.
 * Değerin adı `katalog:kapsamCubugu.deger.<anahtar>.<deger>` çevirisinden okunur.
 * Çevirisi olmayan değer olduğu gibi yazılır. `ara` serbest metindir.
 */
const SUZGEC_ANAHTARLARI = ['ay', 'tur', 'durum', 'belge', 'ara', 'ortak'] as const;
type SuzgecAnahtari = (typeof SUZGEC_ANAHTARLARI)[number];

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function anahtarAdi(t: TFunction, anahtar: SuzgecAnahtari): string {
  switch (anahtar) {
    case 'ay':
      return t('katalog:kapsamCubugu.anahtar.ay');
    case 'tur':
      return t('katalog:kapsamCubugu.anahtar.tur');
    case 'durum':
      return t('katalog:kapsamCubugu.anahtar.durum');
    case 'belge':
      return t('katalog:kapsamCubugu.anahtar.belge');
    case 'ara':
      return t('katalog:kapsamCubugu.anahtar.ara');
    case 'ortak':
      return t('katalog:kapsamCubugu.anahtar.ortak');
  }
}

/** Kapsamdaki kayıt parametreleri ve kayıt türleri. */
const KAYIT_PARAMETRELERI = { ortakKodu: 'ortak', musteriKodu: 'musteri' } as const;
type KayitParametresi = keyof typeof KAYIT_PARAMETRELERI;

export interface AsistanBaglamiOzeti {
  /** Açık ekranın adres kimliği. Örneğin `yonetim-odemeler`. */
  ekranKimligi: string;
  /** Ekranın adı. */
  ekranAdi: string;
  /** `2026-11` biçiminde ay. */
  ay: string;
  /** Rotada seçili ortağın kodu. */
  ortakKodu?: string;
  /** Rotada seçili kayıt: ortak ya da müşteri. */
  nesne?: AiNesne;
  /** Seçili kaydın ekranda yazan adı. Ekran kaydı henüz okumadıysa yoktur. */
  nesneAdi?: string;
  /** Adresteki tanınan süzgeç değerleri. */
  suzgec: Record<string, string>;
  /** Kapsam çubuğunun parçaları. */
  parcalar: KapsamParcasi[];
  /** Bir parçayı kaldırır. Yeni adres geçmişe eklenir. Geri düğmesi parçayı geri getirir. */
  parcayiKaldir: (parca: KapsamParcasi) => void;
  /** Ekranda görünen AI kayıtları. Asistan ekranda ne olduğunu buradan bilir. */
  ekrandakiAiKayitlari: () => AiBaglami[];
}

function metin(deger: unknown): string | undefined {
  if (typeof deger === 'string') return deger.trim() || undefined;
  if (typeof deger === 'number' && Number.isFinite(deger)) return String(deger);
  return undefined;
}

/** Adres kalıbını düzenli ifadeye çevirir. `$ad` tek bir yol parçasıdır. */
const ROTA_KALIPLARI = ADRESLER.map(
  (a) => new RegExp(`^${a.yol.replace(/\$[A-Za-z]+/g, '[^/]+')}/?$`),
);

/**
 * Kayıt parametresi kaldırılınca gidilecek yol.
 * Örnek: `/yonetim/ortaklar/OR-12` → `/yonetim/ortaklar`.
 * Kesilen yol bir rota değilse sondan bir parça daha atılır.
 */
export function ustYol(yol: string, deger: string): string {
  const parcalar = yol.split('/');
  const sira = parcalar.lastIndexOf(encodeURIComponent(deger));
  const yedek = parcalar.lastIndexOf(deger);
  const kesim = sira > 0 ? sira : yedek;
  if (kesim <= 0) return yol;
  let kalan = parcalar.slice(0, kesim);
  while (kalan.length > 1) {
    const aday = kalan.join('/') || '/';
    if (ROTA_KALIPLARI.some((k) => k.test(aday))) return aday;
    kalan = kalan.slice(0, -1);
  }
  return '/';
}

/** Kayıt adını önbellekteki ayrıntı yanıtından okur. Yeni istek atılmaz. */
function useKayitAdi(nesne: AiNesne | undefined): string | undefined {
  const anahtar =
    nesne?.tur === 'ortak'
      ? sorguAnahtari.ortak(nesne.kimlik)
      : nesne?.tur === 'musteri'
        ? sorguAnahtari.musteri(nesne.kimlik)
        : null;
  const sorgu = useQuery<unknown>({
    queryKey: anahtar ?? ['kapsam', 'kayit-yok'],
    queryFn: skipToken,
  });
  const veri = sorgu.data;
  if (!nesne || typeof veri !== 'object' || veri === null) return undefined;
  const kayit = (veri as Record<string, unknown>)[nesne.tur];
  if (typeof kayit !== 'object' || kayit === null) return undefined;
  return metin((kayit as Record<string, unknown>).ad);
}

/**
 * Ekranın asistan bağlamını ve kapsam çubuğunun parçalarını verir.
 * Yalnız yönlendirici içinde çağrılır.
 * Ekran adreste yazmayan bir ayı gösteriyorsa `ay` ile verir. Örneğin sunucunun seçtiği ay.
 */
export function useAsistanBaglami(secenek: { ay?: string } = {}): AsistanBaglamiOzeti {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const kabuk = useKapsam();
  const yaprak = useMatches({
    select: (eslesmeler) => {
      const son = [...eslesmeler].reverse().find((e) => e.staticData.adresKimligi);
      return {
        kimlik: son?.staticData.adresKimligi ?? '',
        params: (son?.params ?? {}) as Record<string, string>,
      };
    },
    structuralSharing: true,
  });
  const yol = useRouterState({ select: (d) => d.location.pathname });
  const arama = useRouterState({
    select: (d) => d.location.search as Record<string, unknown>,
  });
  const konum = useMemo(() => ({ yol, arama }), [yol, arama]);
  const { baslik: ekranAdi } = useAdresBasligi(yaprak.kimlik || null);

  const suzgec = useMemo(() => {
    const sonuc: Record<string, string> = {};
    const arama = konum.arama as Record<string, unknown>;
    for (const anahtar of SUZGEC_ANAHTARLARI) {
      const deger = metin(arama[anahtar]);
      if (deger) sonuc[anahtar] = deger;
    }
    return sonuc;
  }, [konum.arama]);

  const rotaAyi = metin(yaprak.params.ay);
  const ay =
    rotaAyi && gecerliAyMi(rotaAyi)
      ? rotaAyi
      : suzgec.ay && gecerliAyMi(suzgec.ay)
        ? suzgec.ay
        : secenek.ay && gecerliAyMi(secenek.ay)
          ? secenek.ay
          : kabuk.ay;

  const kayitParametresi = (Object.keys(KAYIT_PARAMETRELERI) as KayitParametresi[]).find((p) =>
    metin(yaprak.params[p]),
  );
  const kayitKimligi = kayitParametresi ? metin(yaprak.params[kayitParametresi]) : undefined;
  const nesne = useMemo<AiNesne | undefined>(
    () =>
      kayitParametresi && kayitKimligi
        ? { tur: KAYIT_PARAMETRELERI[kayitParametresi], kimlik: kayitKimligi }
        : undefined,
    [kayitParametresi, kayitKimligi],
  );
  const kayitAdi = useKayitAdi(nesne);

  const degerAdi = useCallback(
    (anahtar: SuzgecAnahtari, deger: string): string => {
      if (anahtar === 'ay' && gecerliAyMi(deger)) return ayMetni(deger);
      if (anahtar === 'ara') return t('katalog:kapsamCubugu.aranan', { metin: deger });
      const cevirisi = `katalog:kapsamCubugu.deger.${anahtar}.${deger}`;
      return i18n.exists(cevirisi) ? t(cevirisi) : deger;
    },
    [i18n, t],
  );

  const parcalar = useMemo(() => {
    const liste: KapsamParcasi[] = [];
    if (yaprak.kimlik) {
      liste.push({
        anahtar: 'ekran',
        tur: 'ekran',
        etiket: t('katalog:kapsamCubugu.ekran', { ad: ekranAdi }),
      });
    }
    // Ay süzgeci adresteyse süzgeç olarak yazılır. Rota ve kabuk ayı kaldırılamaz.
    if (!suzgec.ay || rotaAyi) {
      liste.push({
        anahtar: 'kabuk-ay',
        tur: 'ay',
        etiket: t('katalog:kapsamCubugu.ay', { ay: ayMetni(ay) }),
      });
    }
    if (nesne && kayitParametresi) {
      liste.push({
        anahtar: kayitParametresi,
        tur: 'kayit',
        etiket:
          nesne.tur === 'ortak'
            ? t('katalog:kapsamCubugu.kayit.ortak', { ad: kayitAdi ?? nesne.kimlik })
            : t('katalog:kapsamCubugu.kayit.musteri', { ad: kayitAdi ?? nesne.kimlik }),
        kaldirilabilir: true,
      });
    }
    for (const anahtar of SUZGEC_ANAHTARLARI) {
      const deger = suzgec[anahtar];
      if (!deger) continue;
      if (anahtar === 'ay' && rotaAyi) continue;
      liste.push({
        anahtar,
        tur: 'suzgec',
        etiket: t('katalog:kapsamCubugu.suzgec', {
          ad: anahtarAdi(t, anahtar),
          deger: degerAdi(anahtar, deger),
        }),
        kaldirilabilir: true,
      });
    }
    return liste;
  }, [
    ay,
    degerAdi,
    ekranAdi,
    kayitAdi,
    kayitParametresi,
    nesne,
    rotaAyi,
    suzgec,
    t,
    yaprak.kimlik,
  ]);

  const parcayiKaldir = useCallback(
    (parca: KapsamParcasi) => {
      if (!parca.kaldirilabilir) return;
      const arama = Object.fromEntries(
        Object.entries(konum.arama).filter(([a]) => parca.tur === 'kayit' || a !== parca.anahtar),
      );
      if (parca.tur === 'kayit') {
        const deger = metin(yaprak.params[parca.anahtar]);
        if (!deger) return;
        void router.navigate({ to: ustYol(konum.yol, deger), search: arama });
        return;
      }
      void router.navigate({ to: konum.yol, search: arama });
    },
    [konum.arama, konum.yol, router, yaprak.params],
  );

  const ekrandakiAiKayitlari = useCallback(() => kayitlariOku(document), []);

  return {
    ekranKimligi: yaprak.kimlik,
    ekranAdi,
    ay,
    ...(nesne?.tur === 'ortak' ? { ortakKodu: nesne.kimlik } : {}),
    ...(nesne ? { nesne } : {}),
    ...(kayitAdi ? { nesneAdi: kayitAdi } : {}),
    suzgec,
    parcalar,
    parcayiKaldir,
    ekrandakiAiKayitlari,
  };
}

/** Verinin üretimi. Örnek sunucu açıksa "ornek", değilse "kural" olur. */
export const VERI_URETIMI: AiUretim = ORNEK_VERI_ETKIN ? 'ornek' : 'kural';

/**
 * Bir kaydın AI bağlamını kurar. Ekranlar kayıtlarını katalog parçasına bununla verir.
 * Konu yalnız kaydın yalın adıdır. Tutar ya da gizli alan konuya yazılmaz.
 */
export function kayitAi(
  tur: string,
  kimlik: string,
  konu: string,
  ek: Pick<AiBaglami, 'veriZamani' | 'eylemler' | 'uretim'> = {},
): AiBaglami {
  return { nesne: { tur, kimlik }, konu, uretim: VERI_URETIMI, ...ek };
}

const iki = (sayi: number) => String(sayi).padStart(2, '0');

/**
 * Sorgunun yanıt zamanını yerel saatle ISO biçimine çevirir: `2026-11-19T02:10:00`.
 * Örnek: `veriZamani(sorgu.dataUpdatedAt)`. Zaman yoksa `undefined` döner.
 */
export function veriZamani(milisaniye: number | undefined): string | undefined {
  if (!milisaniye) return undefined;
  const d = new Date(milisaniye);
  return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}T${iki(d.getHours())}:${iki(d.getMinutes())}:${iki(d.getSeconds())}`;
}
