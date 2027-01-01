#!/usr/bin/env node
/**
 * Örnek veri üretici.
 *
 * 19ekim simülasyonunun çıktısını okur. MSW örnek API'sinin JSON dosyalarını yazar.
 * Kaynak: veri/simulasyon/veri2.json, plan2_hakedis.csv ve ozet2.json.
 * Çıktı: src/baglanti/api/mock/veri/*.json
 *
 * Kurallar:
 * - Rastgelelik yoktur. Sıra sabittir. Aynı girdi her zaman aynı çıktıyı verir.
 * - Hakediş tutarları simülasyondan gelir. Üretici tutarı yeniden hesaplamaz, yalnız denetler.
 * - Tutarlar kuruşa yuvarlanır.
 * - İz cümleleri yalın Türkçedir. Tarih "14 Kasım 2026 Cumartesi" biçimindedir.
 *
 * Çalıştırma: npm run fixtur:uret
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KAYNAK_KLASORU = path.join(KOK, 'veri', 'simulasyon');
export const CIKIS_KLASORU = path.join(KOK, 'src', 'baglanti', 'api', 'mock', 'veri');

/** Simülasyonda kullanılan kural seti sürümü. */
const KURAL_SURUMU = 1;

const TUR_KODU = {
  cozum: 'cozum-ortagi',
  kadrolu: 'kadrolu-uzman',
  musteri: 'mevcut-musteri',
  elci: 'marka-elcisi',
};

/** Yeni planın oranları (KURAL_INCELEMESI.md, "Yeni planın kuralları"). */
const PLAN = {
  kapatir: {
    esikler: [30000, 70000, 120000],
    oranlar: [0.15, 0.2, 0.25, 0.3],
    kidem: [0.1, 0.07, 0.05],
  },
  tanistir: {
    esikler: { istoc: [30000, 60000, 100000], segika: [30000, 70000, 100000] },
    oranlar: [0, 0.07, 0.1, 0.15],
    kidem: [0.05, 0.025],
  },
  gecerlilikAy: 6,
  k1Esigi: 30000,
};

/**
 * Örnek ağ ağacı. Simülasyon verisinde ağ ağacı yoktur.
 * Ağ lideri ekranı denenebilsin diye her projede aynı küçük ağ kurulur.
 * Anahtar alt ortağın kod sonudur, değer üst ortağın kod sonudur.
 */
const ORNEK_AG = {
  'elci-01': 'cozum-03',
  'elci-02': 'cozum-03',
  'musteri-01': 'cozum-03',
  'elci-03': 'elci-01',
  'musteri-02': 'elci-02',
  'musteri-03': 'elci-03',
};

const AY_ADLARI = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];
const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// ---------------------------------------------------------------------------
// Biçim yardımcıları
// ---------------------------------------------------------------------------

export function kurus(sayi) {
  return Math.round((sayi + Number.EPSILON) * 100) / 100;
}

const tutarBicimi2 = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const tutarBicimi0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const yuzdeBicimi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

export function tutarMetni(sayi) {
  const k = kurus(sayi);
  return `${Number.isInteger(k) ? tutarBicimi0.format(k) : tutarBicimi2.format(k)} ₺`;
}

export function yuzdeMetni(oran) {
  return `%${yuzdeBicimi.format(kurus(oran * 100))}`;
}

export function tarihMetni(iso) {
  const [y, a, g] = iso.split('-').map(Number);
  const gun = new Date(Date.UTC(y, a - 1, g)).getUTCDay();
  return `${g} ${AY_ADLARI[a - 1]} ${y} ${GUN_ADLARI[gun]}`;
}

export function ayMetni(ay) {
  const [y, a] = ay.split('-').map(Number);
  return `${AY_ADLARI[a - 1]} ${y}`;
}

function ayEkle(ay, n) {
  const [y, a] = ay.split('-').map(Number);
  const t = y * 12 + (a - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}

function ayinSonGunu(ay) {
  const [y, a] = ay.split('-').map(Number);
  const g = new Date(Date.UTC(y, a, 0)).getUTCDate();
  return `${ay}-${String(g).padStart(2, '0')}`;
}

/** Bir ayın hakedişi sonraki ayın son günü ödenir. */
function odemeTarihi(ay) {
  return ayinSonGunu(ayEkle(ay, 1));
}

function asciiKucuk(metin) {
  return metin
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/[^a-z0-9]/g, '');
}

function seviyeBul(esikler, ciro) {
  let seviye = 0;
  for (const esik of esikler) {
    if (ciro < esik) break;
    seviye += 1;
  }
  return seviye;
}

function karsilastir(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Okuma
// ---------------------------------------------------------------------------

function csvOku(dosya) {
  const satirlar = readFileSync(dosya, 'utf8').trim().split(/\r?\n/);
  const basliklar = satirlar[0].split(',');
  return satirlar.slice(1).map((satir) => {
    const hucreler = satir.split(',');
    return Object.fromEntries(basliklar.map((b, i) => [b, hucreler[i]]));
  });
}

export function kaynaklariOku(klasor = KAYNAK_KLASORU) {
  return {
    veri: JSON.parse(readFileSync(path.join(klasor, 'veri2.json'), 'utf8')),
    ozet: JSON.parse(readFileSync(path.join(klasor, 'ozet2.json'), 'utf8')),
    csv: csvOku(path.join(klasor, 'plan2_hakedis.csv')),
  };
}

// ---------------------------------------------------------------------------
// Şemalar ve kural blokları
// ---------------------------------------------------------------------------

const SEMA_SURUMU = 'https://json-schema.org/draft/2020-12/schema';

const ALAN_SEMALARI = {
  'cozum-ortagi': {
    $schema: SEMA_SURUMU,
    type: 'object',
    title: 'Çözüm ortağı bilgileri',
    required: ['sirket_turu', 'uzmanlik_alani'],
    properties: {
      sirket_turu: {
        type: 'string',
        title: 'Şirket türü',
        description: 'Faturayı kesen şirketin türünü seçin.',
        enum: ['sahis', 'limited', 'anonim'],
        'x-etiketler': {
          sahis: 'Şahıs şirketi',
          limited: 'Limited şirket',
          anonim: 'Anonim şirket',
        },
      },
      uzmanlik_alani: {
        type: 'string',
        title: 'Uzmanlık alanı',
        description: 'En iyi bildiğiniz sektörü yazın.',
        maxLength: 80,
      },
      demo_yapabilir: {
        type: 'boolean',
        title: 'Demo yapabilirim',
        description: 'Satışı kapatan kişi demoyu da yapar.',
        default: true,
      },
    },
  },
  'kadrolu-uzman': {
    $schema: SEMA_SURUMU,
    type: 'object',
    title: 'Kadrolu uzman bilgileri',
    required: ['sgk_sicil_no', 'maas'],
    properties: {
      sgk_sicil_no: {
        type: 'string',
        title: 'SGK sicil numarası',
        description: 'Bordrodaki sicil numaranızı yazın.',
        maxLength: 26,
      },
      maas: {
        type: 'number',
        title: 'Aylık maaş',
        description: 'Maaş 50.000 ₺ ile 60.000 ₺ arasındadır.',
        minimum: 50000,
        maximum: 60000,
      },
      ise_baslama_tarihi: {
        type: 'string',
        format: 'date',
        title: 'İşe başlama tarihi',
      },
    },
  },
  'mevcut-musteri': {
    $schema: SEMA_SURUMU,
    type: 'object',
    title: 'Mevcut müşteri bilgileri',
    required: ['firma_adi'],
    properties: {
      firma_adi: {
        type: 'string',
        title: 'Firma adı',
        description: 'Ücretsiz kullanımın tanımlanacağı firmayı yazın.',
        maxLength: 120,
      },
      yetkili_kisi: {
        type: 'string',
        title: 'Yetkili kişi',
        maxLength: 80,
      },
    },
  },
  'marka-elcisi': {
    $schema: SEMA_SURUMU,
    type: 'object',
    title: 'Marka elçisi bilgileri',
    required: ['sosyal_medya_hesabi'],
    properties: {
      sosyal_medya_hesabi: {
        type: 'string',
        title: 'Sosyal medya hesabı',
        description: 'Bağlantıyı paylaştığınız hesabın adını yazın.',
        pattern: '^@[a-z0-9_.]+$',
      },
      icerik_alani: {
        type: 'string',
        title: 'İçerik alanı',
        enum: ['moda', 'teknoloji', 'is_dunyasi', 'yasam'],
        'x-etiketler': {
          moda: 'Moda',
          teknoloji: 'Teknoloji',
          is_dunyasi: 'İş dünyası',
          yasam: 'Yaşam',
        },
      },
      takipci_sayisi: {
        type: 'integer',
        title: 'Takipçi sayısı',
        minimum: 0,
      },
    },
  },
};

const ESIK_SEMASI = {
  type: 'object',
  required: ['esikler', 'oranlar'],
  properties: {
    esikler: {
      type: 'array',
      title: 'Eşikler',
      description: 'Seviye atlamak için gereken aylık ciro, ₺.',
      items: { type: 'number', minimum: 0 },
    },
    oranlar: {
      type: 'array',
      title: 'Oranlar',
      description: 'Her seviyenin oranı. İlk oran eşik altındaki orandır.',
      items: { type: 'number', minimum: 0, maximum: 1 },
    },
  },
};

const BLOK_KATALOGU = [
  {
    tur: 'takip-suresi',
    ad: 'Takip süresi',
    gorev: 'Bağlantının ve tanıştırmanın ne kadar geçerli olduğunu belirler.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['gecerlilik_ay'],
      properties: {
        gecerlilik_ay: {
          type: 'integer',
          title: 'Geçerlilik süresi (ay)',
          description: 'Tanıştırma bu süre içinde satışa dönerse geçerlidir.',
          minimum: 1,
          maximum: 36,
        },
      },
    },
  },
  {
    tur: 'taban-oran',
    ad: 'Taban oran',
    gorev: 'Katkı türüne göre ilk oranı verir.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      properties: {
        kapatir: { type: 'number', title: 'Satışı kapatanın oranı', minimum: 0, maximum: 1 },
        tanistir: { type: 'number', title: 'Tanıştıranın oranı', minimum: 0, maximum: 1 },
      },
    },
  },
  {
    tur: 'kota',
    ad: 'Kota',
    gorev: 'Aylık ciroya göre seviyeyi ve oranı belirler.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['ciro_tanimi', 'uygulama'],
      properties: {
        ciro_tanimi: {
          type: 'string',
          title: 'Aylık ciro neyi sayar?',
          enum: ['ortagin_tum_tahsilati', 'ay_icinde_kapanan_satislar', 'fatura_tutari'],
          'x-etiketler': {
            ortagin_tum_tahsilati: 'Ortağın o ayki bütün tahsilatı',
            ay_icinde_kapanan_satislar: 'Yalnız o ay kapanan yeni satışlar',
            fatura_tutari: 'Fatura tutarı',
          },
        },
        uygulama: {
          type: 'string',
          title: 'Oran nasıl uygulanır?',
          enum: ['tum_ciroya', 'dilim_bazinda'],
          'x-etiketler': {
            tum_ciroya: 'Ulaşılan oran ayın bütün cirosuna uygulanır',
            dilim_bazinda: 'Her eşiğin oranı yalnız kendi dilimine uygulanır',
          },
        },
        kapatir: { ...ESIK_SEMASI, title: 'Satışı kapatanın eşikleri' },
        tanistir: { ...ESIK_SEMASI, title: 'Tanıştıranın eşikleri' },
      },
    },
  },
  {
    tur: 'kidem',
    ad: 'Kıdem',
    gorev: 'Müşterinin yaşına göre oranı belirler.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      properties: {
        kapatir: {
          type: 'array',
          title: 'Satışı kapatanın oranları',
          description: '2. yıldan başlayarak her yılın oranı.',
          items: { type: 'number', minimum: 0, maximum: 1 },
        },
        tanistir: {
          type: 'array',
          title: 'Tanıştıranın oranları',
          description: '2. yıldan başlayarak her yılın oranı.',
          items: { type: 'number', minimum: 0, maximum: 1 },
        },
      },
    },
  },
  {
    tur: 'hak-kazanma',
    ad: 'Hak kazanma şartı',
    gorev: 'Şart sağlanmazsa payı keser.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['olcum_suresi_ay', 'esik'],
      properties: {
        olcum_suresi_ay: {
          type: 'integer',
          title: 'Ölçüm süresi (ay)',
          description: 'Ortağın işe başladığı ilk aylar.',
          minimum: 1,
        },
        esik: {
          type: 'number',
          title: 'Eşik',
          description: 'Ortak bu sürede en az bir ay bu tahsilatı yapmalı, ₺.',
          minimum: 0,
        },
      },
    },
  },
  {
    tur: 'pay-bolme',
    ad: 'Pay bölme',
    gorev: 'İki kişi varsa payı böler.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['yontem'],
      properties: {
        yontem: {
          type: 'string',
          title: 'Bölme yöntemi',
          enum: ['tanistiran_orani_dusulur', 'esit_bolunur'],
          'x-etiketler': {
            tanistiran_orani_dusulur: 'Tanıştıranın oranı kapatanın oranından düşülür',
            esit_bolunur: 'Pay eşit bölünür',
          },
        },
      },
    },
  },
  {
    tur: 'maas-prim',
    ad: 'Maaş ve prim',
    gorev: 'Kota üstü primi hesaplar.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['kota_carpani', 'prim_orani'],
      properties: {
        maas_alt: { type: 'number', title: 'En düşük maaş', minimum: 0 },
        maas_ust: { type: 'number', title: 'En yüksek maaş', minimum: 0 },
        kota_carpani: {
          type: 'number',
          title: 'Kota çarpanı',
          description: 'Kota, maaşın bu katıdır.',
          minimum: 0,
        },
        prim_orani: {
          type: 'number',
          title: 'Prim oranı',
          description: 'Kotayı aşan cironun bu oranı prim olur.',
          minimum: 0,
          maximum: 1,
        },
      },
    },
  },
  {
    tur: 'ucretsiz-kullanim',
    ad: 'Ücretsiz kullanım',
    gorev: 'Nakit yerine ücretsiz kullanım süresi verir.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['tavsiye_eden_ay', 'yeni_musteri_ay', 'kalma_gun', 'yillik_sinir'],
      properties: {
        tavsiye_eden_ay: { type: 'integer', title: 'Tavsiye edenin ücretsiz ayı', minimum: 0 },
        yeni_musteri_ay: { type: 'integer', title: 'Yeni müşterinin ücretsiz ayı', minimum: 0 },
        kalma_gun: {
          type: 'integer',
          title: 'Kalma süresi (gün)',
          description: 'Yeni müşteri bu kadar gün kalırsa ödül kazanılır.',
          minimum: 0,
        },
        yillik_sinir: { type: 'integer', title: 'Yılda en çok ödül', minimum: 0 },
      },
    },
  },
  {
    tur: 'ag-payi',
    ad: 'Ağ payı',
    gorev: 'Üst ortaklara pay verir.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      properties: {
        seviye_oranlari: {
          type: 'array',
          title: 'Seviye oranları',
          description: 'Bir üst, iki üst ve sonraki ortakların oranları.',
          items: { type: 'number', minimum: 0, maximum: 1 },
        },
      },
    },
  },
  {
    tur: 'geri-alma',
    ad: 'Geri alma',
    gorev: 'İade ve ayrılmada payı düzeltir.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['iade_edilen_odeme'],
      properties: {
        iade_edilen_odeme: {
          type: 'string',
          title: 'İade edilen ödeme',
          enum: ['hakedis_dogmaz', 'ters_kayit'],
          'x-etiketler': {
            hakedis_dogmaz: 'İade edilen ödemeden hakediş doğmaz',
            ters_kayit: 'Ödenen hakediş ters kayıtla geri alınır',
          },
        },
      },
    },
  },
  {
    tur: 'odeme-takvimi',
    ad: 'Ödeme takvimi',
    gorev: 'Hakedişin ne zaman ve ne kadar ödeneceğini yazar.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['olay', 'kosul', 'taksitler'],
      properties: {
        olay: {
          type: 'string',
          title: 'Gün sayımını başlatan olay',
          enum: ['musteri_odemesi', 'ay_kapanisi'],
          'x-etiketler': {
            musteri_odemesi: 'Müşterinin ödemesi',
            ay_kapanisi: 'Ay kapanışı',
          },
          default: 'musteri_odemesi',
        },
        kosul: {
          type: 'string',
          title: 'Koşul',
          enum: ['iade_yoksa'],
          'x-etiketler': { iade_yoksa: 'İade yoksa' },
          default: 'iade_yoksa',
        },
        taksitler: {
          type: 'array',
          title: 'Taksitler',
          description: 'Oranların toplamı %100 olmalı. Günler artmalı.',
          minItems: 1,
          maxItems: 6,
          default: [
            { oran: 0.7, gun: 14 },
            { oran: 0.3, gun: 60 },
          ],
          items: {
            type: 'object',
            required: ['oran', 'gun'],
            properties: {
              oran: { type: 'number', title: 'Oran', exclusiveMinimum: 0, maximum: 1 },
              gun: { type: 'integer', title: 'Kaçıncı gün', minimum: 1, maximum: 365 },
            },
          },
        },
        asgari_tutar: {
          type: ['number', 'null'],
          title: 'Asgari ödeme tutarı',
          description: 'Bu tutarın altındaki ödeme sonraki ödemeye eklenir.',
          minimum: 0,
        },
      },
    },
  },
  {
    tur: 'kosullu-kural',
    ad: 'Koşullu kural',
    gorev: 'Kod yazmadan özel durum tanımlar.',
    ayar_semasi: {
      $schema: SEMA_SURUMU,
      type: 'object',
      required: ['kosul', 'sonuc'],
      properties: {
        kosul: {
          type: 'object',
          title: 'Koşul',
          description: 'JSONLogic biçiminde koşul.',
          additionalProperties: true,
        },
        sonuc: {
          type: 'object',
          title: 'Sonuç',
          description: 'Koşul doğruysa uygulanacak değerler.',
          additionalProperties: true,
        },
      },
    },
  },
];

function blok(sira, tur, aciklama, ayarlar) {
  const tanim = BLOK_KATALOGU.find((b) => b.tur === tur);
  if (!tanim) throw new Error(`Bilinmeyen blok: ${tur}`);
  return { sira, tur, ad: tanim.ad, aciklama, ayar_semasi: tanim.ayar_semasi, ayarlar };
}

function kotaAyarlari(proje) {
  return {
    ciro_tanimi: 'ortagin_tum_tahsilati',
    uygulama: 'tum_ciroya',
    kapatir: { esikler: PLAN.kapatir.esikler, oranlar: PLAN.kapatir.oranlar },
    tanistir: { esikler: PLAN.tanistir.esikler[proje], oranlar: PLAN.tanistir.oranlar },
  };
}

function kuralSetleri(proje) {
  const ust = (tur) => ({ proje, tur });
  const takip = (s) =>
    blok(s, 'takip-suresi', 'Tanıştırma 6 ay içinde satışa dönerse geçerlidir.', {
      gecerlilik_ay: PLAN.gecerlilikAy,
    });
  const k1 = (s) =>
    blok(
      s,
      'hak-kazanma',
      'Ortak ilk 12 ayında en az bir ay 30.000 ₺ tahsilat yapmazsa 2. yıldan sonra pay almaz.',
      { olcum_suresi_ay: 12, esik: PLAN.k1Esigi },
    );
  const geriAlma = (s) =>
    blok(s, 'geri-alma', 'İade edilen ödemeden hakediş doğmaz.', {
      iade_edilen_odeme: 'hakedis_dogmaz',
    });
  const tanistirEsikMetni = PLAN.tanistir.esikler[proje].map(tutarMetni).join(', ');
  const yururluk = '2024-05-01';
  const ortakBloklar = [
    takip(1),
    blok(2, 'taban-oran', 'Satışı kapatan %15, tanıştıran %0 ile başlar.', {
      kapatir: 0.15,
      tanistir: 0,
    }),
    blok(
      3,
      'kota',
      `Satışı kapatanın eşikleri 30.000 ₺, 70.000 ₺ ve 120.000 ₺. Tanıştıranın eşikleri ${tanistirEsikMetni}.`,
      kotaAyarlari(proje),
    ),
    blok(
      4,
      'kidem',
      '2. yıldan sonra satışı kapatan %10, %7 ve %5 alır. Tanıştıran %5 ve %2,5 alır.',
      {
        kapatir: PLAN.kapatir.kidem,
        tanistir: PLAN.tanistir.kidem,
      },
    ),
    blok(5, 'pay-bolme', 'İki kişi varsa tanıştıranın oranı kapatanın oranından düşülür.', {
      yontem: 'tanistiran_orani_dusulur',
    }),
    k1(6),
    geriAlma(7),
  ];
  const elciBloklar = [
    takip(1),
    blok(2, 'taban-oran', 'Tanıştıran %0 ile başlar.', { tanistir: 0 }),
    blok(3, 'kota', `Tanıştıranın eşikleri ${tanistirEsikMetni}.`, kotaAyarlari(proje)),
    blok(4, 'kidem', '2. yıldan sonra tanıştıran %5 ve %2,5 alır.', {
      tanistir: PLAN.tanistir.kidem,
    }),
    k1(5),
    geriAlma(6),
  ];
  const kadroluPrim = { istoc: 0.05, segika: 0.1 }[proje];
  return [
    {
      ...ust('cozum-ortagi'),
      surum: 1,
      durum: 'yururlukte',
      yururluk_tarihi: yururluk,
      aciklama: '16 ve 17 Kasım 2026 kazanç planı. Örnek veride bütün aylar bu sürümle hesaplandı.',
      degisiklikler: ['İlk sürüm.'],
      bloklar: ortakBloklar,
    },
    {
      ...ust('cozum-ortagi'),
      surum: 2,
      durum: 'taslak',
      yururluk_tarihi: '2027-01-01',
      aciklama: 'Ödeme takvimi eklenen taslak. Karar bekliyor.',
      degisiklikler: [
        'Hakedişin %70 kısmı 14. gün ödenir.',
        'Kalan %30 kısmı 60. gün ödenir.',
        'Asgari ödeme tutarı henüz belirlenmedi.',
      ],
      bloklar: [
        ...ortakBloklar,
        blok(
          8,
          'odeme-takvimi',
          'Müşterinin ödemesinden sonraki 14. gün hakedişin %70 kısmı ödenir. 60. gün %30 kısmı ödenir. Tutar ay kapanınca kesinleşir. Vade erken gelirse taksit, tutar kesinleşince ödenir. İade olursa taksit azalır ya da iptal olur.',
          {
            olay: 'musteri_odemesi',
            kosul: 'iade_yoksa',
            taksitler: [
              { oran: 0.7, gun: 14 },
              { oran: 0.3, gun: 60 },
            ],
            asgari_tutar: null,
          },
        ),
      ],
    },
    {
      ...ust('kadrolu-uzman'),
      surum: 1,
      durum: 'yururlukte',
      yururluk_tarihi: yururluk,
      aciklama: 'Kadrolu uzman maaş alır. Kotayı aşan cironun %15 kısmı prim olur.',
      degisiklikler: ['İlk sürüm.'],
      bloklar: [
        blok(1, 'maas-prim', 'Maaş 50.000 ₺ ile 60.000 ₺ arasıdır. Kota maaşın 2,5 katıdır.', {
          maas_alt: 50000,
          maas_ust: 60000,
          kota_carpani: 2.5,
          prim_orani: 0.15,
        }),
      ],
    },
    {
      ...ust('kadrolu-uzman'),
      surum: 2,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: '3 Kasım 2026 rehberindeki prim oranını deneyen taslak.',
      degisiklikler: [`Prim oranı %15 yerine ${yuzdeMetni(kadroluPrim)} olur.`],
      bloklar: [
        blok(1, 'maas-prim', `Kotayı aşan cironun ${yuzdeMetni(kadroluPrim)} kısmı prim olur.`, {
          maas_alt: 50000,
          maas_ust: 60000,
          kota_carpani: 2.5,
          prim_orani: kadroluPrim,
        }),
      ],
    },
    {
      ...ust('mevcut-musteri'),
      surum: 1,
      durum: 'yururlukte',
      yururluk_tarihi: yururluk,
      aciklama: 'Mevcut müşteri nakit almaz. Tavsiye ödülü ücretsiz kullanımdır.',
      degisiklikler: ['İlk sürüm.'],
      bloklar: [
        takip(1),
        blok(
          2,
          'ucretsiz-kullanim',
          'Yeni müşteri 60 gün kalırsa tavsiye eden 2 ay ücretsiz kullanır. Yılda en çok 3 tavsiye ödüllenir.',
          { tavsiye_eden_ay: 2, yeni_musteri_ay: 1, kalma_gun: 60, yillik_sinir: 3 },
        ),
      ],
    },
    {
      ...ust('marka-elcisi'),
      surum: 1,
      durum: 'yururlukte',
      yururluk_tarihi: yururluk,
      aciklama: 'Marka elçisi tanıştırır. K1 eşiğinin altında oranı %0 olur.',
      degisiklikler: ['İlk sürüm.'],
      bloklar: elciBloklar,
    },
    {
      ...ust('marka-elcisi'),
      surum: 2,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: 'Bağlantıya 120 gün içinde tıklayan müşteriyi geçerli sayan taslak.',
      degisiklikler: ['Müşteri bağlantıya 120 gün içinde tıkladıysa tanıştırma geçerlidir.'],
      bloklar: [
        ...elciBloklar,
        blok(
          7,
          'kosullu-kural',
          'Müşteri bağlantıya 120 gün içinde tıkladıysa tanıştırma geçerlidir.',
          {
            kosul: {
              and: [
                { '==': [{ var: 'ortak_turu' }, 'marka-elcisi'] },
                { '<=': [{ var: 'tiklamadan_satisa_gun' }, 120] },
              ],
            },
            sonuc: { tanistirma_gecerli: true },
          },
        ),
      ],
    },
  ];
}

function turler() {
  const ozet = (tur) => ({ tur, surum: 1, durum: 'yururlukte', yururluk_tarihi: '2024-05-01' });
  const agPolitikasi = {
    alt_seviye_sayisi: 2,
    ad_gorunur: true,
    toplam_gorunur: true,
    musteri_adi_gorunur: false,
    aciklama:
      'Ortak kendi bütün kayıtlarını görür. 2 seviye altındaki kişilerin adını ve toplam hakedişini görür. Müşteri adlarını görmez.',
  };
  const yalnizKendi = {
    alt_seviye_sayisi: 0,
    ad_gorunur: false,
    toplam_gorunur: false,
    musteri_adi_gorunur: false,
    aciklama: 'Ortak yalnız kendi kayıtlarını görür.',
  };
  return [
    {
      kod: 'cozum-ortagi',
      ad: 'Çözüm ortağı',
      aciklama: 'Satışı kapatır, demoyu ve kurulumu yapar. Müşteri de tanıştırabilir.',
      katkilar: ['kapatir', 'tanistir'],
      odeme_bicimi: 'nakit',
      alan_semasi: ALAN_SEMALARI['cozum-ortagi'],
      gecerli_kural_seti: {
        ...ozet('cozum-ortagi'),
        aciklama: '16 ve 17 Kasım 2026 kazanç planı.',
      },
      vergi_profili: 'fatura',
      gorunurluk_politikasi: agPolitikasi,
    },
    {
      kod: 'kadrolu-uzman',
      ad: 'Kadrolu uzman',
      aciklama: 'Şirketin çalışanıdır. Maaş alır. Kotayı aşarsa prim alır.',
      katkilar: ['kapatir'],
      odeme_bicimi: 'bordro',
      alan_semasi: ALAN_SEMALARI['kadrolu-uzman'],
      gecerli_kural_seti: { ...ozet('kadrolu-uzman'), aciklama: 'Maaş, kota ve kota üstü prim.' },
      vergi_profili: 'bordro',
      gorunurluk_politikasi: yalnizKendi,
    },
    {
      kod: 'mevcut-musteri',
      ad: 'Mevcut müşteri',
      aciklama: 'Yeni müşteri tavsiye eder. Nakit yerine ücretsiz kullanım kazanır.',
      katkilar: ['tanistir'],
      odeme_bicimi: 'ucretsiz_kullanim',
      alan_semasi: ALAN_SEMALARI['mevcut-musteri'],
      gecerli_kural_seti: {
        ...ozet('mevcut-musteri'),
        aciklama: 'Tavsiye ödülü ücretsiz kullanımdır.',
      },
      vergi_profili: 'ucretsiz-kullanim',
      gorunurluk_politikasi: yalnizKendi,
    },
    {
      kod: 'marka-elcisi',
      ad: 'Marka elçisi',
      aciklama: 'Bağlantı paylaşır ve müşteri tanıştırır. Satışı başkası kapatır.',
      katkilar: ['tanistir'],
      odeme_bicimi: 'nakit',
      alan_semasi: ALAN_SEMALARI['marka-elcisi'],
      gecerli_kural_seti: { ...ozet('marka-elcisi'), aciklama: 'Tanıştırma oranları ve K1 şartı.' },
      vergi_profili: 'gider-pusulasi',
      gorunurluk_politikasi: agPolitikasi,
    },
  ];
}

const VERGI_PROFILLERI = [
  {
    kod: 'fatura',
    ad: 'Şirket faturası',
    belge_turu: 'fatura',
    stopaj_orani: null,
    aciklama: 'Ortak her ay hakediş için fatura keser.',
  },
  {
    kod: 'serbest-meslek',
    ad: 'Serbest meslek makbuzu',
    belge_turu: 'serbest_meslek_makbuzu',
    stopaj_orani: null,
    aciklama: 'Ortak serbest meslek makbuzu keser. Stopaj oranını muhasebe belirleyecek.',
  },
  {
    kod: 'gider-pusulasi',
    ad: 'Gider pusulası',
    belge_turu: 'gider_pusulasi',
    stopaj_orani: null,
    aciklama: 'Şirket ortak adına gider pusulası düzenler. Stopaj oranını muhasebe belirleyecek.',
  },
  {
    kod: 'bordro',
    ad: 'Bordro',
    belge_turu: 'bordro',
    stopaj_orani: null,
    aciklama: 'Prim maaşla birlikte bordroya eklenir. Ortak belge kesmez.',
  },
  {
    kod: 'ucretsiz-kullanim',
    ad: 'Ücretsiz kullanım',
    belge_turu: 'yok',
    stopaj_orani: null,
    aciklama: 'Ödül ücretsiz kullanım olarak verilir. Belge gerekmez.',
  },
];

// ---------------------------------------------------------------------------
// Üretim
// ---------------------------------------------------------------------------

const UZMANLIK = ['Tekstil', 'Gıda', 'Lojistik', 'Perakende', 'Üretim', 'Hizmet'];
const ICERIK = ['moda', 'teknoloji', 'is_dunyasi', 'yasam'];

function ortakAlanlari(o, sira) {
  const tur = TUR_KODU[o.rol];
  if (tur === 'cozum-ortagi') {
    return {
      sirket_turu: ['sahis', 'limited', 'anonim'][sira % 3],
      uzmanlik_alani: UZMANLIK[sira % UZMANLIK.length],
      demo_yapabilir: true,
    };
  }
  if (tur === 'kadrolu-uzman') {
    return {
      sgk_sicil_no: `ORNEK-${String(sira + 1).padStart(4, '0')}`,
      maas: o.maas,
      ise_baslama_tarihi: o.baslangic_tarihi,
    };
  }
  if (tur === 'mevcut-musteri') {
    const soyad = o.ad.split(' ').slice(-1)[0];
    return { firma_adi: `${soyad} Ticaret`, yetkili_kisi: o.ad };
  }
  return {
    sosyal_medya_hesabi: `@${asciiKucuk(o.ad)}`,
    icerik_alani: ICERIK[sira % ICERIK.length],
    takipci_sayisi: 1000 * ((sira % 9) + 1),
  };
}

function vergiProfiliKodu(o, sira) {
  const tur = TUR_KODU[o.rol];
  if (tur === 'cozum-ortagi') return sira % 2 === 0 ? 'fatura' : 'serbest-meslek';
  if (tur === 'kadrolu-uzman') return 'bordro';
  if (tur === 'mevcut-musteri') return 'ucretsiz-kullanim';
  return 'gider-pusulasi';
}

function ustOrtakKodu(kod) {
  const [proje, ...kalan] = kod.split('-');
  const ust = ORNEK_AG[kalan.join('-')];
  return ust ? `${proje}-${ust}` : null;
}

function izUret(satir, musteri, ortak, ortaklar, proje) {
  const tutar = Number(satir.odeme_tutari);
  const oran = Number(satir.oran);
  const hakedis = Number(satir.hakedis);
  const ciro = Number(satir.kisi_aylik_ciro);
  const katki = satir.katki;
  // Dosya küçük kalsın diye `sira` ve `kural_surumu` yazılmaz. Örnek API bunları ekler:
  // sira dizideki yerdir, kural_surumu olay adımında boş, diğerlerinde satırın sürümüdür.
  const adimlar = [];
  const ekle = (blokTuru, girdi, sonuc, aciklama) =>
    adimlar.push({ blok: blokTuru, girdi, sonuc, aciklama });

  ekle(
    'olay',
    { odeme_kimligi: satir.odeme, tarih: satir.tarih, tutar },
    { tutar },
    `${musteri.ad} ${tarihMetni(satir.tarih)} günü ${tutarMetni(tutar)} ödedi.`,
  );

  if (katki === 'tanistir') {
    ekle(
      'takip-suresi',
      {
        katki,
        tanistirma_tarihi: musteri.tanistirma_tarihi,
        satis_tarihi: musteri.satis_tarihi,
        gecerlilik_ay: PLAN.gecerlilikAy,
      },
      { gecerli: true },
      'Bu müşteriyi siz getirdiniz. Müşteri 6 ay içinde satın aldı. Bu yüzden tanıştırmanız geçerli.',
    );
  } else {
    ekle('takip-suresi', { katki }, { katki }, 'Bu satışı siz kapattınız.');
  }

  let taban;
  if (satir.donem === 'ilk_12_ay') {
    const esikler = katki === 'kapatir' ? PLAN.kapatir.esikler : PLAN.tanistir.esikler[proje];
    const oranlar = katki === 'kapatir' ? PLAN.kapatir.oranlar : PLAN.tanistir.oranlar;
    const seviye = Number(satir.kota);
    if (seviye !== seviyeBul(esikler, ciro)) {
      throw new Error(`Seviye tutmuyor: ${satir.odeme} ${satir.ortak}`);
    }
    taban = oranlar[seviye];
    ekle(
      'kota',
      { ay: satir.ay, kisi_aylik_ciro: ciro, esikler },
      { kota_seviyesi: seviye, oran: taban },
      `${ayMetni(satir.ay)} ayında toplam ${tutarMetni(ciro)} tahsilat yaptınız. Bu yüzden oranınız ${yuzdeMetni(taban)} oldu.`,
    );
  } else {
    const yil = Number(satir.donem.split('_')[0]);
    taban = PLAN[katki].kidem[Math.min(yil - 2, PLAN[katki].kidem.length - 1)];
    ekle(
      'kidem',
      { donem: satir.donem, musteri_yili: yil },
      { oran: taban },
      `Bu müşteri ${yil}. yılında. Bu yüzden oranınız ${yuzdeMetni(taban)} oldu.`,
    );
    ekle(
      'hak-kazanma',
      { olcum_suresi_ay: 12, esik: PLAN.k1Esigi },
      { k1_ilk_12_ay: true },
      `İlk 12 ayınızda en az bir ay ${tutarMetni(PLAN.k1Esigi)} tahsilat yaptınız. Bu yüzden pay almaya devam ediyorsunuz.`,
    );
  }

  const fark = kurus((taban - oran) * 10000) / 10000;
  if (Math.abs(fark) > 1e-9) {
    const tanistiran = musteri.tanistiran ? ortaklar.get(musteri.tanistiran) : null;
    if (
      katki !== 'kapatir' ||
      !tanistiran ||
      tanistiran.rol !== 'elci' ||
      !musteri.tanistirma_gecerli
    ) {
      throw new Error(`Açıklanamayan oran farkı: ${satir.odeme} ${satir.ortak}`);
    }
    ekle(
      'pay-bolme',
      { tanistiran_kodu: tanistiran.id, taban_oran: taban, tanistiran_orani: fark },
      { oran },
      `Bu müşteriyi ${tanistiran.ad} tanıştırdı. Bu yüzden oranınızdan ${yuzdeMetni(fark)} düşüldü. Oranınız ${yuzdeMetni(oran)} oldu.`,
    );
  }

  if (Math.abs(kurus(tutar * oran) - hakedis) > 0.011) {
    throw new Error(`Simülasyon tutarı tutmuyor: ${satir.odeme} ${satir.ortak}`);
  }
  ekle(
    'sonuc',
    { odeme_tutari: tutar, oran },
    { hakedis },
    `${tutarMetni(tutar)} × ${yuzdeMetni(oran)} = ${tutarMetni(hakedis)} hakediş kazandınız.`,
  );
  if (!ortak) throw new Error(`Ortak yok: ${satir.ortak}`);
  return adimlar;
}

/**
 * Bütün örnek veri dosyalarını üretir. Dosya yazmaz.
 * @returns {Record<string, unknown>} dosya adı → içerik
 */
export function uret(kaynak = kaynaklariOku()) {
  const { veri, ozet, csv } = kaynak;
  const bugun = veri.bugun;
  const buAy = bugun.slice(0, 7);
  const oncekiAy = ayEkle(buAy, -1);
  const ortakHaritasi = new Map(veri.ortaklar.map((o) => [o.id, o]));
  const musteriHaritasi = new Map(veri.musteriler.map((m) => [m.id, m]));
  const iadeli = new Set(veri.iadeler.map((i) => i.odeme));

  // Ortaklar
  const turSayaci = new Map();
  const ortaklar = veri.ortaklar.map((o) => {
    const anahtar = `${o.proje}-${o.rol}`;
    const sira = turSayaci.get(anahtar) ?? 0;
    turSayaci.set(anahtar, sira + 1);
    const tur = TUR_KODU[o.rol];
    const toplam = ozet.ortak[o.id];
    return {
      kod: o.id,
      ad: o.ad,
      eposta: o.eposta,
      tur,
      tur_adi: o.rol_adi,
      proje: o.proje,
      durum: o.performans === 'pasif' ? 'pasif' : 'etkin',
      baslangic_tarihi: o.baslangic_tarihi,
      ust_ortak_kodu: ustOrtakKodu(o.id),
      alanlar: ortakAlanlari(o, sira),
      vergi_profili_kodu: vergiProfiliKodu(o, sira),
      k1_ilk_12_ay: toplam?.k1_ilk12 ?? null,
    };
  });

  // Müşteriler
  const musteriler = veri.musteriler.map((m) => ({
    kod: m.id,
    ad: m.ad,
    proje: m.proje,
    paket: m.paket,
    calisan_sayisi: m.calisan,
    aylik_fiyat: kurus(m.aylik_fiyat),
    odeme_tipi: m.odeme_tipi,
    tanistiran_kodu: m.tanistiran,
    tanistirma_tarihi: m.tanistirma_tarihi,
    tanistirma_gecerli: m.tanistirma_gecerli,
    kapatan_kodu: m.kapatan,
    satis_tarihi: m.satis_tarihi,
    durum: m.iade ? 'iade' : m.ayrilma_tarihi && m.ayrilma_tarihi < bugun ? 'ayrildi' : 'aktif',
    ayrilma_tarihi: m.ayrilma_tarihi,
  }));

  // Müşteri ödemeleri
  const odemeler = veri.odemeler.map((p) => ({
    id: p.id,
    musteri_kodu: p.musteri,
    tarih: p.tarih,
    tutar: kurus(p.tutar),
    iade: iadeli.has(p.id),
  }));

  // Hakediş satırları
  const hakedisSatirlari = csv.map((satir, i) => {
    const musteri = musteriHaritasi.get(satir.musteri);
    const ortak = ortakHaritasi.get(satir.ortak);
    if (!musteri || !ortak) throw new Error(`Eksik kayıt: ${satir.odeme}`);
    // Dosya küçük kalsın diye ortak adı, müşteri adı, proje ve kural sürümü yazılmaz.
    // Örnek API bunları ortaklar.json ve musteriler.json dosyalarından ekler.
    return {
      id: `HS-${String(i + 1).padStart(6, '0')}`,
      ortak_kodu: satir.ortak,
      ay: satir.ay,
      tarih: satir.tarih,
      musteri_kodu: satir.musteri,
      odeme_kimligi: satir.odeme,
      katki: satir.katki,
      donem: satir.donem,
      kota_seviyesi: satir.kota === '' ? null : Number(satir.kota),
      kisi_aylik_ciro: kurus(Number(satir.kisi_aylik_ciro)),
      odeme_tutari: kurus(Number(satir.odeme_tutari)),
      oran: Number(satir.oran),
      hakedis: kurus(Number(satir.hakedis)),
      iz: izUret(satir, musteri, ortak, ortakHaritasi, satir.proje),
    };
  });

  // Kadrolu
  const kadrolu = veri.kadrolu.map((k) => ({
    ortak_kodu: k.ortak,
    ay: k.ay,
    maas: kurus(k.maas),
    kota: kurus(k.kota),
    ciro: kurus(k.ciro),
    kota_tamam: k.kota_tamam,
    prim: kurus(k.prim),
  }));

  // Ödüller
  const oduller = veri.odul.map((x) => ({
    ortak_kodu: x.ortak,
    musteri_kodu: x.musteri,
    musteri_adi: musteriHaritasi.get(x.musteri)?.ad ?? x.musteri,
    tarih: x.tarih,
    durum: x.durum,
    tavsiye_eden_ucretsiz_ay: x.tavsiye_eden_ucretsiz_ay,
    yeni_musteri_ucretsiz_ay: x.yeni_musteri_ucretsiz_ay,
    deger: kurus(x.deger_tl),
  }));

  // Ortakların aylık özetleri
  const ortakAy = new Map();
  for (const s of hakedisSatirlari) {
    const anahtar = `${s.ortak_kodu}|${s.ay}`;
    const kayit = ortakAy.get(anahtar) ?? {
      ortak_kodu: s.ortak_kodu,
      ay: s.ay,
      toplam: 0,
      satir_sayisi: 0,
      tahsilat: s.kisi_aylik_ciro,
      katki: s.katki,
    };
    kayit.toplam += s.hakedis;
    kayit.satir_sayisi += 1;
    ortakAy.set(anahtar, kayit);
  }
  for (const k of kadrolu) {
    ortakAy.set(`${k.ortak_kodu}|${k.ay}`, {
      ortak_kodu: k.ortak_kodu,
      ay: k.ay,
      toplam: k.prim,
      satir_sayisi: 0,
      tahsilat: k.ciro,
      katki: null,
    });
  }
  const ortakAylari = [...ortakAy.values()]
    .sort((a, b) => karsilastir(a.ortak_kodu, b.ortak_kodu) || karsilastir(a.ay, b.ay))
    .map((k) => {
      const proje = k.ortak_kodu.split('-')[0];
      let seviye = null;
      let oran = null;
      let sonrakiKalan = null;
      let sonrakiOran = null;
      if (k.katki) {
        const esikler = k.katki === 'kapatir' ? PLAN.kapatir.esikler : PLAN.tanistir.esikler[proje];
        const oranlar = k.katki === 'kapatir' ? PLAN.kapatir.oranlar : PLAN.tanistir.oranlar;
        seviye = seviyeBul(esikler, k.tahsilat);
        oran = oranlar[seviye];
        if (seviye < esikler.length) {
          sonrakiKalan = kurus(esikler[seviye] - k.tahsilat);
          sonrakiOran = oranlar[seviye + 1];
        }
      }
      return {
        ortak_kodu: k.ortak_kodu,
        ay: k.ay,
        toplam_hakedis: kurus(k.toplam),
        satir_sayisi: k.satir_sayisi,
        tahsilat: kurus(k.tahsilat),
        katki: k.katki,
        kota_seviyesi: seviye,
        oran,
        sonraki_seviye_kalan: sonrakiKalan,
        sonraki_oran: sonrakiOran,
        odeme_tarihi: odemeTarihi(k.ay),
      };
    });

  // Projelerin aylık özetleri
  const projeAy = new Map();
  const projeKaydi = (proje, ay) => {
    const anahtar = `${proje}|${ay}`;
    if (!projeAy.has(anahtar)) {
      projeAy.set(anahtar, {
        proje,
        ay,
        tahsilat: 0,
        nakit_hakedis: 0,
        kadrolu_maas: 0,
        kadrolu_prim: 0,
      });
    }
    return projeAy.get(anahtar);
  };
  for (const p of veri.odemeler) {
    if (!iadeli.has(p.id)) projeKaydi(p.proje, p.ay).tahsilat += p.tutar;
  }
  for (const s of hakedisSatirlari) {
    projeKaydi(s.ortak_kodu.split('-')[0], s.ay).nakit_hakedis += s.hakedis;
  }
  for (const k of kadrolu) {
    const kayit = projeKaydi(k.ortak_kodu.split('-')[0], k.ay);
    kayit.kadrolu_maas += k.maas;
    kayit.kadrolu_prim += k.prim;
  }
  const projeAylari = [...projeAy.values()]
    .sort((a, b) => karsilastir(a.proje, b.proje) || karsilastir(a.ay, b.ay))
    .map((k) => {
      const odenecek = kurus(k.nakit_hakedis + k.kadrolu_prim);
      return {
        proje: k.proje,
        ay: k.ay,
        tahsilat: kurus(k.tahsilat),
        nakit_hakedis: kurus(k.nakit_hakedis),
        kadrolu_maas: kurus(k.kadrolu_maas),
        kadrolu_prim: kurus(k.kadrolu_prim),
        ortaklara_odenecek: odenecek,
        sirkete_kalan: kurus(k.tahsilat - odenecek - k.kadrolu_maas),
      };
    });

  const aylikOzetler = {
    ortaklar: ortakAylari,
    projeler: projeAylari,
    proje_toplamlari: Object.entries(ozet.proje).map(([proje, p]) => ({
      proje,
      musteri_sayisi: p.musteri,
      odeme_sayisi: p.odeme,
      iade_sayisi: p.iade,
      ciro: kurus(p.ciro),
      gecersiz_tanistirma: p.gecersiz_tanistirma,
      nakit_hakedis: kurus(p.nakit_hakedis),
      cozum_ortagi_hakedis: kurus(p.rol['Çözüm ortağı']),
      marka_elcisi_hakedis: kurus(p.rol['Marka elçisi']),
      kadrolu_maas: kurus(p.rol['Kadrolu uzman'].maas),
      kadrolu_prim: kurus(p.rol['Kadrolu uzman'].prim),
      ucretsiz_ay: p.rol['Mevcut müşteri'].ucretsiz_ay,
      ucretsiz_kullanim_degeri: kurus(p.rol['Mevcut müşteri'].ucretsiz_kullanim_degeri),
    })),
    ortak_toplamlari: Object.entries(ozet.ortak).map(([kod, o]) => ({
      ortak_kodu: kod,
      nakit_hakedis: kurus(o.nakit_hakedis),
      k1_ilk_12_ay: o.k1_ilk12,
      prim: o.prim === null ? null : kurus(o.prim),
      ucretsiz_ay: o.ucretsiz_ay,
    })),
  };

  // Ödeme talepleri: bu aydan önceki her ay için. Önceki ay bekliyor, daha eskiler ödendi.
  const odemeTalepleri = [];
  const aySayaci = new Map();
  for (const k of [...ortakAylari].sort(
    (a, b) => karsilastir(a.ay, b.ay) || karsilastir(a.ortak_kodu, b.ortak_kodu),
  )) {
    if (k.ay >= buAy || k.toplam_hakedis <= 0) continue;
    const ortak = ortakHaritasi.get(k.ortak_kodu);
    const no = (aySayaci.get(k.ay) ?? 0) + 1;
    aySayaci.set(k.ay, no);
    const bordro = ortak.rol === 'kadrolu';
    const bekliyor = k.ay === oncekiAy;
    odemeTalepleri.push({
      no: `OT-${k.ay}-${String(no).padStart(4, '0')}`,
      ortak_kodu: k.ortak_kodu,
      ortak_adi: ortak.ad,
      ay: k.ay,
      tutar: k.toplam_hakedis,
      odeme_bicimi: bordro ? 'bordro' : 'nakit',
      durum: bekliyor ? 'bekliyor' : 'odendi',
      odeme_tarihi: k.odeme_tarihi,
      belge_durumu: bordro ? 'gerekmiyor' : bekliyor && no % 3 !== 0 ? 'bekleniyor' : 'geldi',
    });
  }

  // Bağlantılar
  const baglantilar = veri.ortaklar
    .filter((o) => o.rol !== 'kadrolu')
    .map((o) => {
      const tanistirdiklari = veri.musteriler.filter((m) => m.tanistiran === o.id);
      return {
        kod: `B-${o.id}`,
        ortak_kodu: o.id,
        adres: `https://${o.proje}.ornek.test/r/${o.id}`,
        olusturma_tarihi: o.baslangic_tarihi,
        tiklama_sayisi: null,
        tanistirma_sayisi: tanistirdiklari.length,
        satis_sayisi: tanistirdiklari.filter((m) => m.tanistirma_gecerli).length,
      };
    });

  // Senaryolar: kadrolu uzman primi. Yeni plan %15, eski rehber iStoc %5, Segika %10.
  const senaryolar = ['istoc', 'segika'].map((proje, i) => {
    const eskiOran = 0.15;
    const yeniOran = { istoc: 0.05, segika: 0.1 }[proje];
    const kadrolular = veri.ortaklar.filter((o) => o.proje === proje && o.rol === 'kadrolu');
    const satirlar = kadrolular.map((o) => {
      const aylar = veri.kadrolu.filter((k) => k.ortak === o.id);
      const eski = kurus(aylar.reduce((t, k) => t + k.prim, 0));
      const yeni = kurus(
        aylar.reduce((t, k) => t + kurus(Math.max(0, k.ciro - k.kota) * yeniOran), 0),
      );
      return { etiket: o.ad, eski_tutar: eski, yeni_tutar: yeni, fark: kurus(yeni - eski) };
    });
    const eski = kurus(satirlar.reduce((t, s) => t + s.eski_tutar, 0));
    const yeni = kurus(satirlar.reduce((t, s) => t + s.yeni_tutar, 0));
    const fark = kurus(yeni - eski);
    const ilkAy = veri.kadrolu
      .filter((k) => k.proje === proje)
      .map((k) => k.ay)
      .sort()[0];
    return {
      no: `S-${String(i + 1).padStart(4, '0')}`,
      proje,
      baslik: 'Kadrolu uzman prim oranı',
      aciklama:
        'Yeni plan kotayı aşan cironun %15 kısmını prim sayar. 3 Kasım 2026 rehberi daha düşük oran verir. Bu senaryo iki oranı geçmiş veriyle karşılaştırır.',
      durum: 'tamamlandi',
      tur: 'kadrolu-uzman',
      eski_kural: `Sürüm 1: kota üstü cironun ${yuzdeMetni(eskiOran)} kısmı prim olur.`,
      yeni_kural: `Sürüm 2 taslağı: kota üstü cironun ${yuzdeMetni(yeniOran)} kısmı prim olur.`,
      donem_baslangic: ilkAy,
      donem_bitis: buAy,
      satirlar,
      toplam: { etiket: 'Toplam', eski_tutar: eski, yeni_tutar: yeni, fark },
      ozet_cumlesi: `Bu taslakla ${ayMetni(ilkAy)} ile ${ayMetni(buAy)} arasında kadrolu uzmanlara ${tutarMetni(Math.abs(fark))} ${fark < 0 ? 'daha az' : 'daha fazla'} prim ödenirdi.`,
    };
  });

  // Karlılık: müşteri, getiren ortağın türüne yazılır. Getiren tanıştıran, yoksa kapatandır.
  const karlilik = ['istoc', 'segika'].flatMap((proje) =>
    turler().map((tur) => {
      const turOrtaklari = new Set(
        veri.ortaklar
          .filter((o) => o.proje === proje && TUR_KODU[o.rol] === tur.kod)
          .map((o) => o.id),
      );
      const getirdikleri = new Set(
        veri.musteriler
          .filter((m) => m.proje === proje && turOrtaklari.has(m.tanistiran ?? m.kapatan))
          .map((m) => m.id),
      );
      const ciro = kurus(
        veri.odemeler
          .filter((p) => getirdikleri.has(p.musteri) && !iadeli.has(p.id))
          .reduce((t, p) => t + p.tutar, 0),
      );
      const nakit = hakedisSatirlari
        .filter((s) => turOrtaklari.has(s.ortak_kodu))
        .reduce((t, s) => t + s.hakedis, 0);
      const kadroluMaliyet = kadrolu
        .filter((k) => turOrtaklari.has(k.ortak_kodu))
        .reduce((t, k) => t + k.maas + k.prim, 0);
      const odulDegeri = oduller
        .filter((x) => turOrtaklari.has(x.ortak_kodu))
        .reduce((t, x) => t + x.deger, 0);
      const maliyet = kurus(nakit + kadroluMaliyet + odulDegeri);
      return {
        proje,
        tur: tur.kod,
        tur_adi: tur.ad,
        musteri_sayisi: getirdikleri.size,
        ciro,
        ortak_maliyeti: maliyet,
        sirkete_kalan: kurus(ciro - maliyet),
      };
    }),
  );

  // Kararlar
  const kararlar = ['istoc', 'segika'].flatMap((proje) => {
    const bekleyen = odemeTalepleri.filter(
      (t) => t.ay === oncekiAy && t.ortak_kodu.startsWith(`${proje}-`),
    );
    const bekleyenToplam = kurus(bekleyen.reduce((t, x) => t + x.tutar, 0));
    const senaryo = senaryolar.find((s) => s.proje === proje);
    return [
      {
        proje,
        no: 'K-0001',
        tur: 'odeme_talebi',
        baslik: `${ayMetni(oncekiAy)} ödemelerini onaylayın`,
        aciklama: `${ayMetni(oncekiAy)} için ${bekleyen.length} ortağa toplam ${tutarMetni(bekleyenToplam)} ödenecek. Talepleri inceleyin ve onaylayın.`,
        durum: 'bekliyor',
        olusturma_tarihi: `${buAy}-01`,
        son_tarih: odemeTarihi(oncekiAy),
        etki_tutari: bekleyenToplam,
        adres: `/yonetim/odemeler?ay=${oncekiAy}`,
      },
      {
        proje,
        no: 'K-0002',
        tur: 'kural_seti',
        baslik: 'Kadrolu uzman prim oranını belirleyin',
        aciklama: senaryo.ozet_cumlesi,
        durum: 'bekliyor',
        olusturma_tarihi: '2026-11-17',
        son_tarih: null,
        etki_tutari: senaryo.toplam.fark,
        adres: `/yonetim/senaryolar/${senaryo.no}`,
      },
      {
        proje,
        no: 'K-0003',
        tur: 'kural_seti',
        baslik: 'Çözüm ortağı ödeme takvimini inceleyin',
        aciklama:
          'Taslak hakedişin %70 kısmını 14. gün, kalanını 60. gün öder. Asgari tutar henüz belirlenmedi.',
        durum: 'bekliyor',
        olusturma_tarihi: '2026-11-17',
        son_tarih: '2026-12-31',
        etki_tutari: null,
        adres: '/yonetim/turler/cozum-ortagi/kurallar/2',
      },
      {
        proje,
        no: 'K-0004',
        tur: 'politika',
        baslik: 'Mevcut müşteri ödülünü onaylayın',
        aciklama:
          'Yeni plan nakit ödül der. Eski rehber 2 ay ücretsiz kullanım der. Örnek veri ücretsiz kullanımla hesaplandı.',
        durum: 'bekliyor',
        olusturma_tarihi: '2026-11-18',
        son_tarih: null,
        etki_tutari: null,
        adres: '/yonetim/turler/mevcut-musteri',
      },
    ];
  });

  // Ay kapanışları: önceki aylar ödeme talebi aşamasında, bu ay açık.
  const ayKapanislari = projeAylari.map((k) => {
    const ayinOrtaklari = ortakAylari.filter(
      (o) => o.ay === k.ay && o.ortak_kodu.startsWith(`${k.proje}-`) && o.toplam_hakedis > 0,
    );
    const acik = k.ay >= buAy;
    return {
      proje: k.proje,
      ay: k.ay,
      durum: acik ? 'acik' : 'odeme_talebi_acildi',
      ortak_sayisi: ayinOrtaklari.length,
      toplam_hakedis: k.ortaklara_odenecek,
      duzeltme_toplami: 0,
      kapatilabilir: false,
      engeller: acik
        ? [`${ayMetni(k.ay)} ayı henüz bitmedi. Ay ${tarihMetni(ayinSonGunu(k.ay))} günü biter.`]
        : [],
      baslatan: acik ? null : 'Murat Bey',
      baslatma_tarihi: acik ? null : `${ayEkle(k.ay, 1)}-01`,
    };
  });

  return {
    'meta.json': {
      kaynak: veri.kaynak,
      bugun,
      bu_ay: buAy,
      kural_surumu: KURAL_SURUMU,
    },
    'ortaklar.json': ortaklar,
    'turler.json': turler(),
    'kural-setleri.json': ['istoc', 'segika'].flatMap(kuralSetleri),
    'kural-bloklari.json': BLOK_KATALOGU,
    'musteriler.json': musteriler,
    'odemeler.json': odemeler,
    'hakedis-satirlari.json': hakedisSatirlari,
    'kadrolu.json': kadrolu,
    'oduller.json': oduller,
    'aylik-ozetler.json': aylikOzetler,
    'kararlar.json': kararlar,
    'odeme-talepleri.json': odemeTalepleri,
    'vergi-profilleri.json': VERGI_PROFILLERI,
    'baglantilar.json': baglantilar,
    'senaryolar.json': senaryolar,
    'karlilik.json': karlilik,
    'ay-kapanislari.json': ayKapanislari,
  };
}

/** Diziyi her kayıt bir satırda olacak biçimde yazar. Fark okunur, dosya küçük kalır. */
export function jsonMetni(icerik) {
  if (Array.isArray(icerik)) {
    return `[\n${icerik.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`;
  }
  const govde = Object.entries(icerik)
    .map(([anahtar, deger]) => {
      const metin = Array.isArray(deger)
        ? `[\n${deger.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`
        : JSON.stringify(deger);
      return `  ${JSON.stringify(anahtar)}: ${metin}`;
    })
    .join(',\n');
  return `{\n${govde}\n}\n`;
}

export function yaz(cikis = CIKIS_KLASORU, kaynak = kaynaklariOku()) {
  mkdirSync(cikis, { recursive: true });
  const dosyalar = uret(kaynak);
  const ozet = [];
  for (const [ad, icerik] of Object.entries(dosyalar)) {
    const metin = jsonMetni(icerik);
    writeFileSync(path.join(cikis, ad), metin);
    ozet.push(`${ad}: ${(Buffer.byteLength(metin) / 1024).toFixed(0)} KB`);
  }
  return ozet;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ozet = yaz();
  console.log(`Örnek veri yazıldı: ${path.relative(KOK, CIKIS_KLASORU)}`);
  for (const satir of ozet) console.log(`  ${satir}`);
}
