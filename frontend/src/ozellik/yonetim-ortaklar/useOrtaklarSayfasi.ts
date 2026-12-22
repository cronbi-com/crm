/**
 * Ortaklar listesinin ViewModel kancası.
 *
 * Süzgeçler adres sorgusunda durur. Böylece adres paylaşılabilir ve geri düğmesi çalışır.
 * Tür ve durum süzgecini sunucu uygular. Ad ve kod araması yalnız sunucunun
 * döndürdüğü listede yapılır. Bu bir gösterim işidir, iş kuralı değildir.
 */
import { ApiHatasi } from '@/baglanti/api';
import { useOrtaklar, useTurler, type OrtakDurumu, type OrtakListeSatiri } from './sorgular';

/** Seçim kutusunda "bütün" seçeneğinin değeri. Adrese yazılmaz. */
export const HEPSI = 'hepsi';

export interface OrtaklarSuzgeci {
  tur?: string;
  durum?: OrtakDurumu;
  ara?: string;
}

export interface TurSecenegi {
  deger: string;
  ad: string;
}

export type SayfaDurumu = 'yukleniyor' | 'yasak' | 'hata' | 'hazir';

const DURUMLAR: readonly OrtakDurumu[] = ['etkin', 'pasif'];

function metin(deger: unknown): string | undefined {
  if (typeof deger === 'string') return deger.trim() || undefined;
  if (typeof deger === 'number' && Number.isFinite(deger)) return String(deger);
  return undefined;
}

function durumMu(deger: string | undefined): deger is OrtakDurumu {
  return deger !== undefined && (DURUMLAR as readonly string[]).includes(deger);
}

/** Adres sorgusunu okur. Tanınmayan değerler yok sayılır. */
export function suzgeciOku(arama: Record<string, unknown>): OrtaklarSuzgeci {
  const tur = metin(arama.tur);
  const durum = metin(arama.durum);
  const ara = metin(arama.ara);
  return {
    ...(tur && /^[a-z0-9-]+$/.test(tur) ? { tur } : {}),
    ...(durumMu(durum) ? { durum } : {}),
    ...(ara ? { ara } : {}),
  };
}

function kucult(deger: string): string {
  return deger.toLocaleLowerCase('tr');
}

/** Ad ya da kodunda aranan metni taşıyan satırları bırakır. */
export function aramayaUyanlar(
  satirlar: readonly OrtakListeSatiri[],
  ara: string | undefined,
): OrtakListeSatiri[] {
  if (!ara) return [...satirlar];
  const aranan = kucult(ara);
  return satirlar.filter((s) => kucult(s.ad).includes(aranan) || kucult(s.kod).includes(aranan));
}

export function useOrtaklarSayfasi(
  suzgec: OrtaklarSuzgeci,
  suzgeciDegistir: (yeni: OrtaklarSuzgeci) => void,
) {
  const ortaklar = useOrtaklar(suzgec.tur, suzgec.durum);
  const turler = useTurler();

  const hata = ortaklar.error;
  const durum: SayfaDurumu = ortaklar.isPending
    ? 'yukleniyor'
    : hata instanceof ApiHatasi && hata.durum === 403
      ? 'yasak'
      : ortaklar.isError
        ? 'hata'
        : 'hazir';
  const hataMesaji = hata instanceof ApiHatasi ? hata.mesaj : undefined;

  const satirlar = aramayaUyanlar(ortaklar.data?.ortaklar ?? [], suzgec.ara);

  const turSecenekleri: TurSecenegi[] = (turler.data?.turler ?? []).map((t) => ({
    deger: t.kod,
    ad: t.ad,
  }));
  const seciliTurAdi = suzgec.tur
    ? (turSecenekleri.find((s) => s.deger === suzgec.tur)?.ad ??
      ortaklar.data?.ortaklar.find((o) => o.tur === suzgec.tur)?.tur_adi ??
      suzgec.tur)
    : undefined;

  const suzgecVar = Boolean(suzgec.tur ?? suzgec.durum ?? suzgec.ara);

  function degistir(yama: OrtaklarSuzgeci) {
    suzgeciDegistir(suzgeciOku({ ...suzgec, ...yama }));
  }

  return {
    durum,
    hataMesaji,
    tekrarDene: () => void ortaklar.refetch(),
    suzgec,
    satirlar,
    sayi: satirlar.length,
    turSecenekleri,
    seciliTurAdi,
    suzgecVar,
    turSec: (deger: string) => degistir({ tur: deger === HEPSI ? undefined : deger }),
    durumSec: (deger: string) => degistir({ durum: durumMu(deger) ? deger : undefined }),
    aramaYap: (deger: string) => degistir({ ara: deger }),
    suzgecleriTemizle: () => suzgeciDegistir({}),
  };
}

export type OrtaklarSayfasiModeli = ReturnType<typeof useOrtaklarSayfasi>;
