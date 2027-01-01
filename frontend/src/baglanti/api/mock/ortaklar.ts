import { http, HttpResponse, type HttpHandler } from 'msw';
import type { MusteriKaydi, Sema } from './tipler';
import {
  aylikOzetler,
  hakedisKayitlari,
  kadrolu,
  kuralSetleri,
  musteriler,
  ortakAyi,
  ortakAylari,
  ortakHaritasi,
  oduller,
  projeOrtaklari,
} from './veri';
import { ayMetni, haftaGunluTarih, kurus, kurussuzTutarMetni } from './bicim';
import { gorunenTalepler, vergiDokumu } from './odemeler';
import { API, BU_AY, HATALAR, personelBaglami, yanit, type Baglam } from './yardimci';

type OrtakMusterisi = Sema<'OrtakAyrintisi'>['musteriler'][number];

/** Hak kazanma kuralında eşik ayarı yoksa kullanılan K1 eşiği. */
const VARSAYILAN_K1_ESIGI = 30000;

// ---------------------------------------------------------------------------
// Dizinler bir kez kurulur. Hakediş dosyası büyüktür.
// ---------------------------------------------------------------------------

const toplamHakedis = new Map<string, number>(
  aylikOzetler.ortak_toplamlari.map((o) => [o.ortak_kodu, kurus(o.nakit_hakedis + (o.prim ?? 0))]),
);

/** `ortak|müşteri` anahtarıyla ortağın o müşteriden kazandığı hakediş. */
const musteriHakedisi = new Map<string, number>();
for (const h of hakedisKayitlari) {
  const anahtar = `${h.ortak_kodu}|${h.musteri_kodu}`;
  musteriHakedisi.set(anahtar, (musteriHakedisi.get(anahtar) ?? 0) + h.hakedis);
}

/** Ortağın tanıştırdığı ya da kapattığı müşteriler. */
const ortakMusterileri = new Map<string, MusteriKaydi[]>();
for (const m of musteriler) {
  for (const kod of new Set([m.tanistiran_kodu, m.kapatan_kodu])) {
    if (!kod) continue;
    const liste = ortakMusterileri.get(kod);
    if (liste) liste.push(m);
    else ortakMusterileri.set(kod, [m]);
  }
}

/** Kadrolu uzmanın kotayı aştığı ay sayısı. */
const kotaAylari = new Map<string, number>();
for (const k of kadrolu) {
  if (k.kota_tamam) kotaAylari.set(k.ortak_kodu, (kotaAylari.get(k.ortak_kodu) ?? 0) + 1);
}

/** Mevcut müşteri ortağının tavsiyeyle kazandığı ücretsiz ay sayısı. */
const ucretsizAylar = new Map<string, number>();
for (const x of oduller) {
  if (x.durum !== 'kazandi') continue;
  ucretsizAylar.set(
    x.ortak_kodu,
    (ucretsizAylar.get(x.ortak_kodu) ?? 0) + x.tavsiye_eden_ucretsiz_ay,
  );
}

// ---------------------------------------------------------------------------
// Hesaplar
// ---------------------------------------------------------------------------

/** Ortağın müşterileri. Kapatış ve tanıştırma ikisi de varsa katkı kapatıştır. */
function ortakMusteriSatirlari(kod: string): OrtakMusterisi[] {
  return (ortakMusterileri.get(kod) ?? [])
    .map((m): OrtakMusterisi => ({
      kod: m.kod,
      ad: m.ad,
      katki: m.kapatan_kodu === kod ? 'kapatir' : 'tanistir',
      satis_tarihi: m.satis_tarihi,
      durum: m.durum,
      toplam_hakedis: kurus(musteriHakedisi.get(`${kod}|${m.kod}`) ?? 0),
    }))
    .sort(
      (a, b) =>
        b.toplam_hakedis - a.toplam_hakedis ||
        a.ad.localeCompare(b.ad, 'tr') ||
        a.kod.localeCompare(b.kod),
    );
}

/** Türün yürürlükteki kural setinden hak kazanma eşiğini okur. */
function k1Esigi(ortak: Sema<'Ortak'>): number {
  const kural = kuralSetleri.find(
    (k) => k.proje === ortak.proje && k.tur === ortak.tur && k.durum === 'yururlukte',
  );
  const esik: unknown = kural?.bloklar.find((b) => b.tur === 'hak-kazanma')?.ayarlar.esik;
  return typeof esik === 'number' ? esik : VARSAYILAN_K1_ESIGI;
}

/** Hakedişi en yüksek ay. Eşitlikte eski ay seçilir. */
function enIyiAy(kod: string): { ay: string; tutar: number } | null {
  let en: { ay: string; tutar: number } | null = null;
  for (const a of ortakAylari.get(kod) ?? []) {
    if (a.toplam_hakedis <= 0) continue;
    if (
      en === null ||
      a.toplam_hakedis > en.tutar ||
      (a.toplam_hakedis === en.tutar && a.ay < en.ay)
    ) {
      en = { ay: a.ay, tutar: a.toplam_hakedis };
    }
  }
  return en;
}

/** Sunucunun yazdığı yalın performans cümleleri. Sıra ve metin sabittir. */
function performansCumleleri(
  ortak: Sema<'Ortak'>,
  toplam: number,
  buAy: number,
  musteriSatirlari: OrtakMusterisi[],
): string[] {
  const kadroluMu = ortak.tur === 'kadrolu-uzman';
  const kazanc = kadroluMu ? 'prim' : 'hakediş';
  const cumleler = [`${ortak.ad} ${haftaGunluTarih(ortak.baslangic_tarihi)} günü başladı.`];

  cumleler.push(
    toplam > 0
      ? `Şimdiye kadar toplam ${kurussuzTutarMetni(toplam)} ${kazanc} kazandı.`
      : `Şimdiye kadar ${kazanc} kazanmadı.`,
  );
  cumleler.push(
    buAy > 0
      ? `Bu ay ${kurussuzTutarMetni(buAy)} ${kazanc} kazandı.`
      : `Bu ay henüz ${kazanc} kazanmadı.`,
  );

  const enIyi = enIyiAy(ortak.kod);
  if (enIyi) {
    cumleler.push(`En iyi ayı ${ayMetni(enIyi.ay)} oldu.`);
    cumleler.push(`O ay ${kurussuzTutarMetni(enIyi.tutar)} kazandı.`);
  }

  if (musteriSatirlari.length === 0) {
    cumleler.push('Henüz müşterisi yok.');
  } else {
    const aktif = musteriSatirlari.filter((m) => m.durum === 'aktif').length;
    cumleler.push(`${musteriSatirlari.length} müşteriyle çalıştı.`);
    cumleler.push(
      aktif > 0
        ? `Bu müşterilerden ${aktif} tanesi hâlâ aktif.`
        : 'Bu müşterilerin hiçbiri şu anda aktif değil.',
    );
  }

  if (ortak.k1_ilk_12_ay !== null) {
    const esik = kurussuzTutarMetni(k1Esigi(ortak));
    if (ortak.k1_ilk_12_ay) {
      cumleler.push(`İlk 12 ayında en az bir ay ${esik} tahsilat eşiğini geçti.`);
    } else {
      cumleler.push(`İlk 12 ayında ${esik} tahsilat eşiğini geçmedi.`);
      cumleler.push('Bu yüzden 2. yıldan sonra pay almaz.');
    }
  }

  if (kadroluMu) {
    const ay = kotaAylari.get(ortak.kod) ?? 0;
    cumleler.push(ay > 0 ? `Kotasını ${ay} ayda aştı.` : 'Kotasını hiç aşmadı.');
  }

  if (ortak.tur === 'mevcut-musteri') {
    const ay = ucretsizAylar.get(ortak.kod) ?? 0;
    cumleler.push(
      ay > 0
        ? `Tavsiyeleriyle ${ay} ay ücretsiz kullanım kazandı.`
        : 'Henüz ücretsiz kullanım kazanmadı.',
    );
  }

  if (ortak.durum === 'pasif') cumleler.push('Ortak şu anda pasif.');
  return cumleler;
}

/**
 * "Bu neden böyle?" ucu için ortağın izi. Cümleler ortak ayrıntısındaki performans cümleleridir.
 * Tutarlar örnek veri dosyalarından gelir. Görülemeyen ortak için `null` döner.
 */
export function ortakIzi(
  b: Baglam,
  kod: string,
): { ortak: Sema<'Ortak'>; cumleler: string[] } | null {
  const ortak = ortakHaritasi.get(kod);
  if (!ortak || ortak.proje !== b.proje) return null;
  const toplam = toplamHakedis.get(ortak.kod) ?? 0;
  const buAy = ortakAyi(ortak.kod, BU_AY)?.toplam_hakedis ?? 0;
  return {
    ortak,
    cumleler: performansCumleleri(ortak, toplam, buAy, ortakMusteriSatirlari(ortak.kod)),
  };
}

export const ortaklarIsleyicileri: HttpHandler[] = [
  http.get(`${API}/ortaklar`, ({ request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const tur = sorgu.get('tur');
    const durum = sorgu.get('durum');
    const liste = projeOrtaklari(b.proje)
      .filter((o) => (tur === null || o.tur === tur) && (durum === null || o.durum === durum))
      .map((o) => ({
        ...o,
        toplam_hakedis: toplamHakedis.get(o.kod) ?? 0,
        bu_ay_hakedis: ortakAyi(o.kod, BU_AY)?.toplam_hakedis ?? 0,
      }));
    return yanit({ ortaklar: liste } satisfies Sema<'OrtakListesi'>);
  }),

  http.get(`${API}/ortaklar/:kod`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const ortak = ortakHaritasi.get(String(params.kod));
    if (!ortak || ortak.proje !== b.proje) return HATALAR.kayitYok();
    const toplam = toplamHakedis.get(ortak.kod) ?? 0;
    // Kadrolu uzmanın aylık kaydında toplam hakediş o ayın primidir.
    const buAy = ortakAyi(ortak.kod, BU_AY)?.toplam_hakedis ?? 0;
    const musteriSatirlari = ortakMusteriSatirlari(ortak.kod);
    return yanit({
      ortak,
      toplam_hakedis: toplam,
      bu_ay_hakedis: buAy,
      performans: performansCumleleri(ortak, toplam, buAy, musteriSatirlari),
      musteriler: musteriSatirlari,
      aylar: (ortakAylari.get(ortak.kod) ?? [])
        .map((a) => ({ ay: a.ay, hakedis: a.toplam_hakedis }))
        .sort((x, y) => y.ay.localeCompare(x.ay)),
    } satisfies Sema<'OrtakAyrintisi'>);
  }),

  http.get(`${API}/ortaklar/:kod/odemeler`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const ortak = ortakHaritasi.get(String(params.kod));
    if (!ortak || ortak.proje !== b.proje) return HATALAR.kayitYok();
    const talepler = gorunenTalepler(b)
      .filter((t) => t.ortak_kodu === ortak.kod)
      .map((t) => ({ ...t, dokum: vergiDokumu(t) }));
    return yanit({
      odeme_talepleri: talepler,
      devreden_bakiye: 0,
    } satisfies Sema<'OdemeTalebiListesi'>);
  }),
];
