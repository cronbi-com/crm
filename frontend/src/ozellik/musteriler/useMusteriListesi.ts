/**
 * Telefondaki müşteri listesinin ViewModel kancası.
 *
 * Süzgeç, arama ve gösterilen müşteri sayısı adreste durur.
 * Böylece ayrıntıdan geri dönünce liste aynı yerde ve aynı süzgeçle açılır.
 * Durum süzgecini sunucu uygular. Ad ve kod araması yalnız gösterim işidir.
 * Tutarlar sunucudan gelir. Burada hesap yapılmaz.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import type { AiBaglami } from '@/katalog/ai';
import { musteriAi } from './ai';
import type { TFunction } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { sayi } from '@/uygulama/bicim';
import { useMusterilerSorgusu, type Musteri, type MusteriDurumu } from './sorgular';
import {
  bosBilgisi,
  durumCoz,
  durumMetni,
  ozetCumleleri,
  SAYFA_BOYU,
  type BosBilgisi,
  type SecimDegeri,
} from './useMusteriler';

export interface MusteriListeSuzgeci {
  durum?: MusteriDurumu;
  ara?: string;
  adet?: number;
}

export interface MusteriKarti {
  kod: string;
  ad: string;
  paket: string;
  durum: MusteriDurumu;
  durumMetni: string;
  /** Kazanç cümlesi. Tutar `{{tutar}}` yerine konur. Tutar yoksa `null`. */
  kazancKalibi: string | null;
  kazanc: number;
  kazancYok: string;
  /** Kimin getirdiğini söyleyen cümle. */
  getiren: string;
  /** Müşterinin AI bağlamı. Konu yalnız müşterinin adıdır. */
  ai: AiBaglami;
}

function metin(deger: unknown): string | undefined {
  if (typeof deger === 'string') return deger.trim() || undefined;
  if (typeof deger === 'number' && Number.isFinite(deger)) return String(deger);
  return undefined;
}

/** Adres sorgusunu okur. Tanınmayan değerler yok sayılır. */
export function musteriSuzgeciOku(arama: Record<string, unknown>): MusteriListeSuzgeci {
  const durum = durumCoz(arama.durum);
  const ara = metin(arama.ara);
  const adetMetni = metin(arama.adet);
  const adet = adetMetni && /^\d+$/.test(adetMetni) ? Number(adetMetni) : undefined;
  return {
    ...(durum ? { durum } : {}),
    ...(ara ? { ara } : {}),
    ...(adet && adet > SAYFA_BOYU ? { adet } : {}),
  };
}

/** Ad ya da kodunda aranan metni taşıyan müşterileri bırakır. */
export function aramayaUyanMusteriler(
  liste: readonly Musteri[],
  ara: string | undefined,
): Musteri[] {
  if (!ara) return [...liste];
  const aranan = ara.toLocaleLowerCase('tr');
  return liste.filter(
    (m) =>
      m.ad.toLocaleLowerCase('tr').includes(aranan) ||
      m.kod.toLocaleLowerCase('tr').includes(aranan),
  );
}

const TUTAR = '{{tutar}}';

function kart(t: TFunction, m: Musteri, personel: boolean, ortakKodu: string | null): MusteriKarti {
  const ben = personel ? null : ortakKodu;
  let getiren: string;
  if (ben !== null && m.kapatan_kodu === ben) getiren = t('musteriler:satir.kapatanSiz');
  else if (ben !== null && m.tanistiran_kodu === ben) getiren = t('musteriler:satir.tanistiranSiz');
  else getiren = t('musteriler:satir.kapatanBaska', { kod: m.kapatan_kodu });
  return {
    kod: m.kod,
    ad: m.ad,
    paket: m.paket,
    durum: m.durum,
    durumMetni: durumMetni(t, m.durum),
    kazancKalibi:
      m.toplam_hakedis > 0
        ? personel
          ? t('musteriler:satir.hakedisProje', { tutar: TUTAR })
          : t('musteriler:satir.hakedisOrtak', { tutar: TUTAR })
        : null,
    kazanc: m.toplam_hakedis,
    kazancYok: personel
      ? t('musteriler:satir.hakedisProjeYok')
      : t('musteriler:satir.hakedisOrtakYok'),
    getiren,
    ai: musteriAi(t, m.kod, m.ad),
  };
}

/**
 * `hedef` süzgecin yazılacağı adrestir. Telefon listeye döner.
 * Masaüstü seçili müşterinin adresinde kalır. `korunan` adresteki ek sorgu değerleridir.
 */
export function useMusteriListesi(hedef = '/musteriler', korunan: Record<string, string> = {}) {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const suzgec = musteriSuzgeciOku(arama);
  const { oturum, yukleniyor: oturumYukleniyor } = useOturum();
  const personel = oturum ? yonetimRoluMu(oturum.aktifRol) : false;
  const ortakKodu = oturum?.ortakKodu ?? null;

  const sorgu = useMusterilerSorgusu(suzgec.durum ?? null, oturum !== null);
  const butun = useMemo(() => sorgu.data ?? [], [sorgu.data]);
  const uyanlar = useMemo(() => aramayaUyanMusteriler(butun, suzgec.ara), [butun, suzgec.ara]);
  const adet = suzgec.adet ?? SAYFA_BOYU;
  const gosterilen = Math.min(adet, uyanlar.length);
  const kalan = uyanlar.length - gosterilen;

  const kartlar = useMemo(
    () => uyanlar.slice(0, gosterilen).map((m) => kart(t, m, personel, ortakKodu)),
    [uyanlar, gosterilen, t, personel, ortakKodu],
  );

  /** Süzgeç değişince geçmişe adım eklenir. Gösterilen sayı değişince eklenmez. */
  function yaz(yeni: MusteriListeSuzgeci, replace: boolean) {
    void gezin({ to: hedef, search: { ...korunan, ...musteriSuzgeciOku({ ...yeni }) }, replace });
  }

  const hata = sorgu.error;
  const yetkiYok = hata instanceof ApiHatasi && hata.durum === 403;
  const yukleniyor = oturumYukleniyor || (oturum !== null && sorgu.isPending);
  const yuklendi = !yukleniyor && sorgu.isSuccess;
  const bos: BosBilgisi | null =
    yuklendi && butun.length === 0 ? bosBilgisi(t, suzgec.durum ?? null, personel) : null;

  return {
    yukleniyor,
    hata: hata !== null && !yetkiYok,
    yetkiYok,
    hataMesaji: hata instanceof ApiHatasi ? hata.mesaj : undefined,
    tekrarDene: () => void sorgu.refetch(),
    personel,
    suzgec,
    ozetBasligi: personel ? t('musteriler:ozet.projeBaslik') : t('musteriler:ozet.baslik'),
    ozet:
      yuklendi && butun.length > 0 ? ozetCumleleri(t, butun, suzgec.durum ?? null, personel) : [],
    bos,
    aramaSonucu:
      yuklendi && suzgec.ara
        ? t('musteriler:telefon.aramaSonucu', { ara: suzgec.ara, sayi: sayi(uyanlar.length) })
        : null,
    aramadaYok: yuklendi && butun.length > 0 && uyanlar.length === 0,
    kartlar,
    dahaFazlaVar: kalan > 0,
    sayfaMetni:
      kalan > 0
        ? t('musteriler:liste.sayfa', { gosterilen: sayi(gosterilen), kalan: sayi(kalan) })
        : null,
    gosterilen,
    dahaFazlaGoster: () => yaz({ ...suzgec, adet: adet + SAYFA_BOYU }, true),
    secimDegeri: (suzgec.durum ?? 'hepsi') as SecimDegeri,
    durumSec: (deger: SecimDegeri) =>
      yaz(
        { ara: suzgec.ara, durum: deger === 'hepsi' ? undefined : (durumCoz(deger) ?? undefined) },
        false,
      ),
    aramaYap: (ara: string) => yaz({ durum: suzgec.durum, ara }, false),
    /** Düz cümleli süzgecin sonucu. Bütün süzgeç yenisiyle değişir ve geçmişe adım eklenir. */
    suzgecUygula: (arama: Record<string, string>) => {
      const yeni = musteriSuzgeciOku(arama);
      yaz({ durum: yeni.durum, ara: yeni.ara }, false);
    },
    temizle: () => yaz({}, false),
  };
}

export type MusteriListesiModeli = ReturnType<typeof useMusteriListesi>;
