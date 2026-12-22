import { http, HttpResponse, type HttpHandler } from 'msw';
import type { MusteriKaydi, Sema } from './tipler';
import { ortaginTakipSuresi, sureEkle } from './baglantilar';
import {
  hakedisKayitlari,
  musteriHaritasi,
  musteriler,
  musteriOdemeleri,
  ortakHaritasi,
  projesi,
} from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';
import { haftaGunluTarih, tutarMetni } from './bicim';

/**
 * Ortak kendi kapattığı ya da tanıştırdığı müşteriyi görür. Personel projenin bütün müşterilerini görür.
 * Rapor ucu da bu kuralı kullanır.
 */
export function musteriGorebilir(b: Baglam, m: MusteriKaydi): boolean {
  if (b.personel) return m.proje === b.proje;
  return m.kapatan_kodu === b.ortakKodu || m.tanistiran_kodu === b.ortakKodu;
}

function hakedisToplamlari(b: Baglam): Map<string, number> {
  const toplam = new Map<string, number>();
  for (const s of hakedisKayitlari) {
    const uygun = b.personel ? projesi(s.ortak_kodu) === b.proje : s.ortak_kodu === b.ortakKodu;
    if (uygun) toplam.set(s.musteri_kodu, (toplam.get(s.musteri_kodu) ?? 0) + s.hakedis);
  }
  return toplam;
}

/** Müşterinin iade edilmemiş ödemelerinin toplamı. Kuruşa yuvarlanır. */
const odemeToplamlari = (() => {
  const toplam = new Map<string, number>();
  for (const o of musteriOdemeleri) {
    if (!o.iade) toplam.set(o.musteri_kodu, (toplam.get(o.musteri_kodu) ?? 0) + o.tutar);
  }
  return toplam;
})();

function kurus(deger: number): number {
  return Math.round(deger * 100) / 100;
}

/** Tanıştırmanın takip süresinin son günü. Süre tanıştıranın türünden gelir. */
function tanistirmaBitisi(m: MusteriKaydi): string | null {
  if (!m.tanistiran_kodu || !m.tanistirma_tarihi) return null;
  return sureEkle(m.tanistirma_tarihi, ortaginTakipSuresi(m.tanistiran_kodu));
}

/** Personel ortağın adını görür. Ortak yalnız kendi adını görür. */
function musteriOrtagi(b: Baglam, kod: string): Sema<'MusteriOrtagi'> {
  const ortak = ortakHaritasi.get(kod);
  const siz = !b.personel && b.ortakKodu === kod;
  const gorur = b.personel || siz;
  return {
    kod,
    ad: gorur ? (ortak?.ad ?? null) : null,
    tur_adi: gorur ? (ortak?.tur_adi ?? null) : null,
    siz,
  };
}

/** Listedeki toplamlarla aynı müşteri kaydı. */
function musteriSatiri(b: Baglam, m: MusteriKaydi): Sema<'Musteri'> {
  const toplamlar = hakedisToplamlari(b);
  return {
    ...m,
    toplam_hakedis: kurus(toplamlar.get(m.kod) ?? 0),
    toplam_odeme: kurus(odemeToplamlari.get(m.kod) ?? 0),
    tanistirma_bitis_tarihi: tanistirmaBitisi(m),
  };
}

const DURUMLAR = new Set(['aktif', 'ayrildi', 'iade']);

const DURUM_CUMLESI: Record<string, string> = {
  aktif: 'Müşteri şu anda aktif.',
  ayrildi: 'Müşteri ayrıldı.',
  iade: 'Müşteri ödemesini iade aldı.',
};

/**
 * "Bu neden böyle?" ucu için müşterinin izi. Cümleler müşteri kaydından kurulur.
 * Tutarlar örnek veri dosyalarından gelir. Görülemeyen müşteri için `null` döner.
 */
export function musteriIzi(
  b: Baglam,
  kod: string,
): { musteri: MusteriKaydi; cumleler: string[] } | null {
  const m = musteriHaritasi.get(kod);
  if (!m || !musteriGorebilir(b, m)) return null;
  const satir = musteriSatiri(b, m);
  const kapatan = musteriOrtagi(b, m.kapatan_kodu);
  const cumleler = [`${m.ad} ${haftaGunluTarih(m.satis_tarihi)} günü müşteri oldu.`];
  cumleler.push(
    kapatan.siz
      ? 'Satışı siz kapattınız.'
      : kapatan.ad
        ? `Satışı ${kapatan.ad} kapattı.`
        : 'Satışı başka bir çözüm ortağı kapattı.',
  );
  if (m.tanistiran_kodu) {
    const tanistiran = musteriOrtagi(b, m.tanistiran_kodu);
    cumleler.push(
      tanistiran.siz
        ? 'Müşteriyi siz tanıştırdınız.'
        : tanistiran.ad
          ? `Müşteriyi ${tanistiran.ad} tanıştırdı.`
          : 'Müşteriyi başka bir çözüm ortağı tanıştırdı.',
    );
    if (satir.tanistirma_bitis_tarihi) {
      cumleler.push(
        `Tanıştırmanın takip süresi ${haftaGunluTarih(satir.tanistirma_bitis_tarihi)} günü biter.`,
      );
    }
  }
  cumleler.push(`Müşteri bugüne kadar ${tutarMetni(satir.toplam_odeme)} ödedi.`);
  cumleler.push(
    b.personel
      ? `Bu müşteriden toplam ${tutarMetni(satir.toplam_hakedis)} hakediş doğdu.`
      : `Bu müşteriden toplam ${tutarMetni(satir.toplam_hakedis)} hakediş kazandınız.`,
  );
  const durum = DURUM_CUMLESI[m.durum];
  if (durum) cumleler.push(durum);
  return { musteri: m, cumleler };
}

export const musterilerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/musteriler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const durum = new URL(request.url).searchParams.get('durum');
    if (durum !== null && !DURUMLAR.has(durum)) {
      return hata(400, 'durum-gecersiz', 'Durum aktif, ayrildi ya da iade olmalı.');
    }
    const toplamlar = hakedisToplamlari(b);
    const liste = musteriler
      .filter((m) => musteriGorebilir(b, m) && (durum === null || m.durum === durum))
      .map((m) => ({
        ...m,
        toplam_hakedis: kurus(toplamlar.get(m.kod) ?? 0),
        toplam_odeme: kurus(odemeToplamlari.get(m.kod) ?? 0),
        tanistirma_bitis_tarihi: tanistirmaBitisi(m),
      }));
    return yanit({ musteriler: liste } satisfies Sema<'MusteriListesi'>);
  }),

  http.get(`${API}/musteriler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const musteri = musteriHaritasi.get(String(params.kod));
    if (!musteri || !musteriGorebilir(b, musteri)) return HATALAR.kayitYok();
    return yanit({
      musteri: musteriSatiri(b, musteri),
      kapatan: musteriOrtagi(b, musteri.kapatan_kodu),
      tanistiran: musteri.tanistiran_kodu ? musteriOrtagi(b, musteri.tanistiran_kodu) : null,
    } satisfies Sema<'MusteriAyrintisi'>);
  }),

  http.get(`${API}/musteriler/:kod/odemeler`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const musteri = musteriHaritasi.get(String(params.kod));
    if (!musteri || !musteriGorebilir(b, musteri)) return HATALAR.kayitYok();
    const odemeler = musteriOdemeleri
      .filter((o) => o.musteri_kodu === musteri.kod)
      .map((o) => ({ ...o, ay: o.tarih.slice(0, 7) }))
      .sort((x, y) => x.tarih.localeCompare(y.tarih));
    return yanit({ odemeler } satisfies Sema<'MusteriOdemeListesi'>);
  }),
];
