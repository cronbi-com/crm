/**
 * Otomatik kuralların proje ayarı.
 *
 * Örnek API backend ile aynı kuralları listeler (`sales_partner_core/crm/otomatik_kurallar.py`).
 * Testi iki listeyi karşılaştırır. Örnek API sabah işini çalıştırmaz ve bunu ekrana söyler.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, denetimYaz, izinliBaglam, SURUM_ESKI, type KuralAyari } from './crm';
import type { Sema } from './tipler';
import { API, hata, yanit, type Baglam } from './yardimci';

type Kural = Sema<'CrmOtomatikKural'>;

const GUN_EN_AZ = 1;
const GUN_EN_COK = 30;

const kural = (kod: string, cumle: string, aciklama: string | null, gun: number | null): Kural => ({
  kod,
  cumle,
  aciklama,
  acik: true,
  gun,
});
const KURALLAR: readonly Kural[] = [
  kural(
    'gorev-gunu',
    'Görevin günü gelince CRM sorumluya hatırlatır.',
    'Bu kural hafta sonu da çalışır.',
    null,
  ),
  kural('gorev-gecikti', 'Görev {gun} gün gecikirse CRM yöneticiye haber verir.', null, 3),
  kural(
    'aday-aranmadi',
    'Yeni aday {gun} iş günü aranmazsa CRM sorumluya haber verir.',
    'Adayın açık görevi varsa yalnız görev hatırlatılır.',
    1,
  ),
  kural(
    'sorumlu-yok',
    'Adayın ya da destek talebinin sorumlusu yoksa CRM yöneticiye haber verir.',
    'Hesabı kapalı olan kişi de sorumlu sayılmaz. Destek talebinde müşteri desteği ekibi de haber alır.',
    null,
  ),
  kural(
    'teklif-karari',
    'Müşteri teklife {gun} gün içinde karar vermezse CRM sorumluya arama görevi açar.',
    null,
    3,
  ),
  kural(
    'talep-bekliyor',
    'Destek talebi {gun} iş günü yanıt beklerse CRM sorumluya haber verir.',
    'Talebin sorumlusu yoksa CRM yöneticiye ve müşteri desteği ekibine haber verir.',
    1,
  ),
  kural(
    'eposta-gitmedi',
    'E-posta gönderilemezse CRM sorumluya haber verir.',
    'Bu haber sabahı beklemez.',
    null,
  ),
];

function guncel(b: Baglam): Kural[] {
  const kayit = crmDeposu().kuralAyarlari.get(b.proje);
  return KURALLAR.map((k) => ({ ...k, ...kayit?.ayar.get(k.kod) }));
}

function kuralYaniti(b: Baglam) {
  return yanit({
    kurallar: guncel(b),
    gun_en_az: GUN_EN_AZ,
    gun_en_cok: GUN_EN_COK,
    son_calisma: {
      calisti: false,
      sorunlu: false,
      cumle: "Kurallar henüz hiç çalışmadı. İlk çalışma sabah saat 09.00'da başlar.",
    },
    surum: String(crmDeposu().kuralAyarlari.get(b.proje)?.surum ?? 0),
  } satisfies Sema<'CrmOtomatikKurallar'>);
}

/** İstekteki kurallar: `kod -> ayar`. Bozuk istekte hata yanıtı döner. */
function gelenKurallar(satirlar: unknown): Map<string, KuralAyari> | ReturnType<typeof hata> {
  const gecersiz = () => hata(400, 'kural-gecersiz', 'Kuralları eksiksiz gönderin.');
  if (!Array.isArray(satirlar) || satirlar.length === 0) return gecersiz();
  const sonuc = new Map<string, KuralAyari>();
  for (const satir of satirlar as (Partial<Kural> | null)[]) {
    const tanim = KURALLAR.find((k) => k.kod === satir?.kod);
    const acik = satir?.acik;
    const gun = satir?.gun ?? null;
    if (!tanim || sonuc.has(tanim.kod) || typeof acik !== 'boolean') return gecersiz();
    if (tanim.gun === null) {
      if (gun !== null) return gecersiz();
    } else if (!Number.isInteger(gun) || Number(gun) < GUN_EN_AZ || Number(gun) > GUN_EN_COK) {
      return hata(
        400,
        'gun-gecersiz',
        `Gün sayısı ${GUN_EN_AZ} ile ${GUN_EN_COK} arasında olmalı.`,
      );
    }
    sonuc.set(tanim.kod, { acik, gun });
  }
  return sonuc;
}

function degisiklikCumlesi(eski: Kural, yeni: KuralAyari): string {
  const cumle = eski.cumle.replace('{gun}', String(yeni.gun));
  if (yeni.acik !== eski.acik) {
    return `bir otomatik kuralı ${yeni.acik ? 'açtı' : 'kapattı'}. Kural: ${cumle}`;
  }
  return `bir otomatik kuralın gün sayısını ${eski.gun} iken ${yeni.gun} yaptı. Kural: ${cumle}`;
}

export const crmKuralIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/otomatik-kurallar`, () => {
    const b = izinliBaglam('kural_yonetebilir');
    return b instanceof HttpResponse ? b : kuralYaniti(b);
  }),
  http.put(`${API}/crm/otomatik-kurallar`, async ({ request }) => {
    const b = izinliBaglam('kural_yonetebilir');
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => null)) as {
      kurallar?: unknown;
      surum?: unknown;
    } | null;
    const gelen = gelenKurallar(govde?.kurallar);
    if (gelen instanceof HttpResponse) return gelen;
    const ayarlar = crmDeposu().kuralAyarlari;
    const kayit = ayarlar.get(b.proje) ?? { surum: 0, ayar: new Map<string, KuralAyari>() };
    if (govde?.surum !== String(kayit.surum)) return SURUM_ESKI();
    const degisen = guncel(b).filter((k) => {
      const yeni = gelen.get(k.kod);
      return yeni !== undefined && (yeni.acik !== k.acik || yeni.gun !== k.gun);
    });
    for (const eski of degisen) {
      const yeni = gelen.get(eski.kod);
      if (!yeni) continue;
      kayit.ayar.set(eski.kod, yeni);
      denetimYaz(b, 'ayar', degisiklikCumlesi(eski, yeni));
    }
    if (degisen.length > 0) kayit.surum += 1;
    ayarlar.set(b.proje, kayit);
    return kuralYaniti(b);
  }),
];
