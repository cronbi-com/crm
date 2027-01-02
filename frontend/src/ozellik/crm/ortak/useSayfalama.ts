/**
 * Uzayan listelerin ortak görünüm modeli. Liste önce ilk sayfasını çizer.
 * Kullanıcı "Daha fazla gösterin" düğmesiyle bir sayfa daha açar.
 *
 * Burada iş kuralı yoktur. Süzme, arama ve sıra bu kancadan önce yapılır.
 * Kanca yalnız kaç satırın çizileceğini seçer. Böylece arama bütün kayıtlarda çalışır.
 *
 * Çok uzun listede kayıtlar sunucudan parça parça gelir. O zaman `uzak` verilir.
 * Kanca toplamı sunucudan alır ve gereken parçayı kullanıcı sona gelmeden ister.
 */
import { useSearch } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import { AKIS_SORGUSU } from './adimli/akisSorgusu';

/**
 * Bir sayfadaki satır sayısı. Görünümün satırı ne kadar yer tutuyorsa sayfa o kadar kısadır.
 * Kart listesi iki sütunda 12 sıra eder. Pano sütunu dardır, bu yüzden 10 kartla açılır.
 */
export const SAYFA_BOYUTU = {
  /** Kart listesi. */
  kart: 24,
  /** Tablo satırı. */
  tablo: 50,
  /** "Liste ve ayrıntı" görünümünün liste tarafı. */
  bolunmus: 30,
  /** Pano sütunundaki kart. */
  panoKarti: 10,
  /** Panodaki sütun. */
  panoSutunu: 12,
  /** Haftalık çizelgenin satırı. */
  cizelge: 30,
  /** Kaydın geçmişindeki olay. İlk açılışta yalnız `ILK_OLAY` kadarı çizilir. */
  olay: 20,
} as const;

/** Kayıt sayfası telefonda uzamasın diye geçmişin yalnız bu kadarı baştan görünür. */
export const ILK_OLAY = 5;

/** Sayaç cümlesindeki kaydın türü. Her türün cümlesi çeviri dosyasında açık anahtarla durur. */
export type SayfalamaTuru =
  | 'aday'
  | 'firsat'
  | 'kisi'
  | 'kurum'
  | 'gorev'
  | 'talep'
  | 'sutun'
  | 'kayit'
  | 'bildirim'
  | 'grup'
  | 'olay';

/** Kayıtların geri kalanı sunucudaysa verilir. */
export interface UzakListe {
  /** Süzgeçten ve aramadan geçen bütün kayıtların sayısı. Sayıyı sunucu verir. */
  toplam: number;
  /** Sunucudan sonraki parçayı ister. Kalan yoksa ya da istek sürüyorsa bir şey yapmaz. */
  getir: () => void;
  /** Son istenen parça gelemedi mi? Gelen satırlar ekranda kalır. */
  hata?: boolean;
}

export interface SayfalamaSecenekleri<T> {
  /** Süzülmüş ve sıralanmış satırlar. `uzak` varsa bunlar şimdiye kadar gelen satırlardır. */
  satirlar: readonly T[];
  /** Satırın kodu. Odak ve seçim bu kodla bulunur. */
  kodu: (satir: T) => string;
  boyut: number;
  /** İlk açılıştaki satır sayısı. Verilmezse `boyut` kadardır. */
  ilk?: number;
  tur: SayfalamaTuru;
  /** Süzgeç, arama, sıra ya da görünüm değişince değişen metin. Değişince ilk sayfaya dönülür. */
  anahtar: string;
  /** Seçili kaydın kodu. Kayıt pencerenin dışındaysa pencere o kaydın sayfasına kadar genişler. */
  secili?: string;
  uzak?: UzakListe;
}

export interface Sayfalama<T> {
  /** Çizilecek satırlar. */
  gorunen: readonly T[];
  toplam: number;
  dahaVar: boolean;
  /** Sayaç cümlesi. Liste tek sayfaya sığıyorsa `null` gelir. */
  cumle: string | null;
  /** Sonraki parça gelemediyse doğrudur. Düğme aynı parçayı yeniden ister. */
  parcaHatasi: boolean;
  dahaFazla: () => void;
  /** Düğmeden sonra odağın taşınacağı satırın kodu. Yeni gelen ilk satırdır. */
  odakKodu: string | null;
  /** Odak taşınınca çağrılır. */
  odakTamam: () => void;
}

/** Bütün kayıtlar görünüyorsa "hepsi", değilse "kaç tanesi" cümlesi. Anahtarlar açık yazılır. */
function sayfaCumlesi(t: TFunction, tur: SayfalamaTuru, toplam: number, gorunen: number): string {
  const hepsi = gorunen >= toplam;
  const d = { toplam: sayi(toplam), gorunen: sayi(gorunen) };
  switch (tur) {
    case 'aday':
      return hepsi ? t('crm:sayfalama.hepsi.aday', d) : t('crm:sayfalama.kismi.aday', d);
    case 'firsat':
      return hepsi ? t('crm:sayfalama.hepsi.firsat', d) : t('crm:sayfalama.kismi.firsat', d);
    case 'kisi':
      return hepsi ? t('crm:sayfalama.hepsi.kisi', d) : t('crm:sayfalama.kismi.kisi', d);
    case 'kurum':
      return hepsi ? t('crm:sayfalama.hepsi.kurum', d) : t('crm:sayfalama.kismi.kurum', d);
    case 'gorev':
      return hepsi ? t('crm:sayfalama.hepsi.gorev', d) : t('crm:sayfalama.kismi.gorev', d);
    case 'talep':
      return hepsi ? t('crm:sayfalama.hepsi.talep', d) : t('crm:sayfalama.kismi.talep', d);
    case 'sutun':
      return hepsi ? t('crm:sayfalama.hepsi.sutun', d) : t('crm:sayfalama.kismi.sutun', d);
    case 'kayit':
      return hepsi ? t('crm:sayfalama.hepsi.kayit', d) : t('crm:sayfalama.kismi.kayit', d);
    case 'bildirim':
      return hepsi ? t('crm:sayfalama.hepsi.bildirim', d) : t('crm:sayfalama.kismi.bildirim', d);
    case 'grup':
      return hepsi ? t('crm:sayfalama.hepsi.grup', d) : t('crm:sayfalama.kismi.grup', d);
    case 'olay':
      return hepsi ? t('crm:sayfalama.hepsi.olay', d) : t('crm:sayfalama.kismi.olay', d);
  }
}

interface Durum {
  anahtar: string;
  sayfa: number;
  odak: string | null;
}

export function useSayfalama<T>({
  satirlar,
  kodu,
  boyut,
  ilk = boyut,
  tur,
  anahtar,
  secili,
  uzak,
}: SayfalamaSecenekleri<T>): Sayfalama<T> {
  const { t } = useTranslation();
  const [kayitli, setKayitli] = useState<Durum>({ anahtar, sayfa: 1, odak: null });

  // Durum çizim sırasında düzeltilir. Böylece süzgeç değişince eski pencere bir an bile çizilmez.
  let durum = kayitli;
  if (durum.anahtar !== anahtar) durum = { anahtar, sayfa: 1, odak: null };
  /** `sayfa` kadar açılınca çizilen satır sayısı. */
  const pencere = (sayfa: number) => ilk + (sayfa - 1) * boyut;
  const seciliSira = secili ? satirlar.findIndex((satir) => kodu(satir) === secili) : -1;
  const gerekli = seciliSira >= ilk ? Math.floor((seciliSira - ilk) / boyut) + 2 : 1;
  if (gerekli > durum.sayfa) durum = { ...durum, sayfa: gerekli };
  if (durum !== kayitli) setKayitli(durum);

  const toplam = Math.max(satirlar.length, uzak?.toplam ?? 0);
  const gorunenSayisi = Math.min(satirlar.length, pencere(durum.sayfa));
  const dahaVar = gorunenSayisi < toplam;
  const simdiki = durum;

  return {
    gorunen: gorunenSayisi < satirlar.length ? satirlar.slice(0, gorunenSayisi) : satirlar,
    toplam,
    dahaVar,
    cumle: toplam > ilk ? sayfaCumlesi(t, tur, toplam, gorunenSayisi) : null,
    parcaHatasi: dahaVar && uzak?.hata === true,
    dahaFazla: () => {
      if (!dahaVar) return;
      // Sonraki parça, kullanıcı gelen satırların sonuna varmadan istenir. Böylece beklemez.
      if (satirlar.length < toplam && satirlar.length < pencere(simdiki.sayfa + 2)) uzak?.getir();
      const ilkYeni = satirlar[gorunenSayisi];
      if (ilkYeni !== undefined) {
        setKayitli({ anahtar, sayfa: simdiki.sayfa + 1, odak: kodu(ilkYeni) });
      } else if (satirlar.length >= pencere(simdiki.sayfa)) {
        // Satırlar daha gelmedi. Pencere bir kez büyür ve satırlar gelince dolar. Odak düğmede kalır.
        setKayitli({ anahtar, sayfa: simdiki.sayfa + 1, odak: null });
      }
    },
    odakKodu: durum.odak,
    odakTamam: () =>
      setKayitli((onceki) => (onceki.odak === null ? onceki : { ...onceki, odak: null })),
  };
}

/**
 * Adres sorgusundan pencere anahtarı kurar. Süzgeç, arama, hafta ve görünüm adreste durur.
 * Bunlardan biri değişince anahtar değişir. Seçili kayıt ve onun adımı anahtara girmez:
 * ikisi de listeyi başa almaz.
 */
export function adresAnahtari(arama: Record<string, unknown>): string {
  return JSON.stringify(
    Object.entries(arama)
      .filter(([ad]) => ad !== 'secili' && ad !== AKIS_SORGUSU)
      .sort(([x], [y]) => x.localeCompare(y)),
  );
}

export function useAdresAnahtari(): string {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  return adresAnahtari(arama);
}
