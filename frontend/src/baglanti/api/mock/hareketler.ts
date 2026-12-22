import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayinSonGunu } from './bicim';
import type { MusteriKaydi, Sema } from './tipler';
import {
  aylikOzetler,
  meta,
  musteriHaritasi,
  musteriler,
  musteriOdemeleri,
  odemeTalepleri,
  ortakHaritasi,
} from './veri';
import { izinVar } from './yetkiler';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Hareket = Sema<'Hareket'>;

const VARSAYILAN_SINIR = 8;
const EN_COK = 20;

/**
 * Müşteri olayının ortağı. Ortak kendi kapattığı ya da tanıştırdığı müşteriyi görür.
 * Personel projenin bütün müşterilerini görür. Görünmüyorsa `null` döner.
 */
function musteriOrtagi(b: Baglam, m: MusteriKaydi): string | null {
  if (b.personel) return m.proje === b.proje ? (m.kapatan_kodu ?? m.tanistiran_kodu) : null;
  if (m.kapatan_kodu === b.ortakKodu || m.tanistiran_kodu === b.ortakKodu) return b.ortakKodu;
  return null;
}

/** Ortağın adı yalnız yönetim ekibine gider. Ortak kendi adını görmez. */
function ortakAdi(b: Baglam, kod: string | null): string | null {
  if (!b.personel || kod === null) return null;
  return ortakHaritasi.get(kod)?.ad ?? null;
}

function yeniMusteriOlaylari(b: Baglam): Hareket[] {
  const olaylar: Hareket[] = [];
  for (const m of musteriler) {
    const ortak = musteriOrtagi(b, m);
    if (ortak === null) continue;
    const tarih = m.kapatan_kodu === ortak ? m.satis_tarihi : m.tanistirma_tarihi;
    if (!tarih) continue;
    olaylar.push({
      kimlik: `yeni-musteri-${m.kod}`,
      tur: 'yeni_musteri',
      tarih,
      ortak_adi: ortakAdi(b, ortak),
      musteri_adi: m.ad,
      kayit: { nesne: 'musteri', kimlik: m.kod },
    });
  }
  return olaylar;
}

function tahsilatOlaylari(b: Baglam): Hareket[] {
  const olaylar: Hareket[] = [];
  for (const o of musteriOdemeleri) {
    if (o.iade) continue;
    const m = musteriHaritasi.get(o.musteri_kodu);
    const ortak = m ? musteriOrtagi(b, m) : null;
    if (!m || ortak === null) continue;
    olaylar.push({
      kimlik: `tahsilat-${o.id}`,
      tur: 'tahsilat',
      tarih: o.tarih,
      ortak_adi: ortakAdi(b, ortak),
      musteri_adi: m.ad,
      tutar: o.tutar,
      kayit: { nesne: 'musteri', kimlik: m.kod },
    });
  }
  return olaylar;
}

/** Seviye bir önceki kayda göre yükseldiyse olay olur. Tarih ayın son günüdür. */
function seviyeOlaylari(b: Baglam): Hareket[] {
  const olaylar: Hareket[] = [];
  const onceki = new Map<string, number>();
  const kayitlar = aylikOzetler.ortaklar
    .filter((k) => gorebilir(b, k.ortak_kodu) && k.kota_seviyesi !== null)
    .sort((x, y) => x.ay.localeCompare(y.ay));
  for (const k of kayitlar) {
    const seviye = k.kota_seviyesi ?? 0;
    const eski = onceki.get(k.ortak_kodu);
    onceki.set(k.ortak_kodu, seviye);
    if (eski === undefined || seviye <= eski) continue;
    olaylar.push({
      kimlik: `seviye-${k.ortak_kodu}-${k.ay}`,
      tur: 'seviye',
      tarih: ayinSonGunu(k.ay),
      ortak_adi: ortakAdi(b, k.ortak_kodu),
      ay: k.ay,
      seviye,
      oran: k.oran,
      // Seviyenin kimliği `ORTAK-AY` biçimindedir. Açıklama ucu ortağı görme iznini denetler.
      kayit: { nesne: 'seviye', kimlik: `${k.ortak_kodu}-${k.ay}` },
    });
  }
  return olaylar;
}

function odemeOlaylari(b: Baglam): Hareket[] {
  return odemeTalepleri
    .filter((t) => t.durum === 'odendi' && gorebilir(b, t.ortak_kodu))
    .map((t) => ({
      kimlik: `odeme-${t.no}`,
      tur: 'odeme' as const,
      tarih: t.odeme_tarihi,
      ortak_adi: ortakAdi(b, t.ortak_kodu),
      ay: t.ay,
      tutar: t.tutar,
      kayit: { nesne: 'odeme' as const, kimlik: t.no },
    }));
}

/**
 * Kullanıcının son olayları. Bugünden sonraki olay dönmez. Yeni olay öncedir.
 * Aynı gündeki olaylar kimliğe göre sıralanır. Böylece sıra her seferinde aynıdır.
 */
export function sonHareketler(b: Baglam, sinir: number): Hareket[] {
  return [
    ...yeniMusteriOlaylari(b),
    ...tahsilatOlaylari(b),
    ...seviyeOlaylari(b),
    ...odemeOlaylari(b),
  ]
    .filter((h) => h.tarih <= meta.bugun)
    .sort((x, y) =>
      x.tarih === y.tarih ? x.kimlik.localeCompare(y.kimlik) : y.tarih.localeCompare(x.tarih),
    )
    .slice(0, sinir);
}

export const hareketlerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/hareketler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    // Son olayları görme izni olmayan rol veriyi hiç almaz.
    if (!izinVar(b.rol, 'bugun.olaylar.liste')) return HATALAR.yetkiYok();
    const deger = new URL(request.url).searchParams.get('sinir');
    const sinir = deger === null ? VARSAYILAN_SINIR : Number(deger);
    if (!Number.isInteger(sinir) || sinir < 1 || sinir > EN_COK) {
      return hata(400, 'sinir-gecersiz', 'Sınır 1 ile 20 arasında bir tam sayı olmalı.');
    }
    return yanit({ hareketler: sonHareketler(b, sinir) } satisfies Sema<'HareketListesi'>);
  }),
];
