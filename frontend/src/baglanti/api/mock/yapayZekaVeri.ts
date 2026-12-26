/**
 * Yapay zekâ ayarlarının örnek verisi.
 *
 * Bütün kayıtlar örnektir. Gerçek bir anahtar yoktur. Kayıtlar anahtarın değerini hiç taşımaz:
 * yalnız etiket ve son dört harf vardır. Gerçek sunucu da değeri hiçbir yanıtta dönmez.
 * Ayar bütün siteye aittir, projeye özel değildir. Kullanım ve geçiş satırları projenin kodunu taşır.
 */
import type { Sema } from './tipler';

export type ApiTuru = Sema<'YzApiTuru'>;
export type KademeKodu = Sema<'YzKademeKodu'>;
export type HataSinifi = NonNullable<Sema<'YzHataSinifi'>>;
export type Modeller = Record<KademeKodu, string | null>;

export const KADEMELER: ReadonlyArray<{ kod: KademeKodu; ad: string }> = [
  { kod: 'hizli', ad: 'Hızlı' },
  { kod: 'dengeli', ad: 'Dengeli' },
  { kod: 'guclu', ad: 'Güçlü' },
];

export const API_TURLERI: readonly ApiTuru[] = [
  'anthropic_messages',
  'responses',
  'gemini',
  'chat_completions',
];

interface BilinenSaglayici {
  ad: string;
  api: ApiTuru;
  taban_adres: string;
  modeller: Partial<Modeller>;
}

/** Sunucunun tanıdığı on sağlayıcı. Adresi boş olan sağlayıcıda adresi yönetici yazar. */
export const BILINEN: Readonly<Record<string, BilinenSaglayici>> = {
  anthropic: {
    ad: 'Claude (Anthropic)',
    api: 'anthropic_messages',
    taban_adres: 'https://api.anthropic.com',
    modeller: { hizli: 'claude-haiku-5-5', dengeli: 'claude-sonnet-5-6', guclu: 'claude-opus-5-6' },
  },
  openai: {
    ad: 'ChatGPT (OpenAI)',
    api: 'responses',
    taban_adres: 'https://api.openai.com/v1',
    modeller: { hizli: 'gpt-6-luna', dengeli: 'gpt-6.2-sol', guclu: 'gpt-6.3-astra' },
  },
  gemini: {
    ad: 'Gemini (Google)',
    api: 'gemini',
    taban_adres: 'https://generativelanguage.googleapis.com/v1beta',
    modeller: { hizli: 'gemini-helium', dengeli: 'gemini-4-neon', guclu: 'gemini-4-carbon' },
  },
  openrouter: {
    ad: 'OpenRouter',
    api: 'chat_completions',
    taban_adres: 'https://openrouter.ai/api/v1',
    modeller: {},
  },
  xai: {
    ad: 'Grok (xAI)',
    api: 'chat_completions',
    taban_adres: 'https://api.grok.com/v1',
    modeller: {},
  },
  groq: {
    ad: 'Groq',
    api: 'chat_completions',
    taban_adres: 'https://api.groq.com/openai/v1',
    modeller: {},
  },
  deepseek: {
    ad: 'DeepSeek',
    api: 'chat_completions',
    taban_adres: 'https://api.deepseek.com',
    modeller: {},
  },
  mistral: {
    ad: 'Mistral',
    api: 'chat_completions',
    taban_adres: 'https://api.mistral.ai/v1',
    modeller: {},
  },
  cerebras: {
    ad: 'Cerebras',
    api: 'chat_completions',
    taban_adres: 'https://api.cerebras.ai/v1',
    modeller: {},
  },
  azure: { ad: 'Azure (Microsoft)', api: 'chat_completions', taban_adres: '', modeller: {} },
};

export function modelleriTamamla(modeller: Partial<Modeller>): Modeller {
  return {
    hizli: modeller.hizli ?? null,
    dengeli: modeller.dengeli ?? null,
    guclu: modeller.guclu ?? null,
  };
}

export interface SaglayiciKaydi {
  kod: string;
  api: ApiTuru;
  taban_adres: string;
  etkin: boolean;
  sira: number;
  modeller: Modeller;
  /** Sağlayıcı Frappe'nin kendi ekranında da bağlıysa doğrudur. */
  frappe: boolean;
}

export interface AnahtarKaydi {
  kimlik: string;
  saglayici: string;
  etiket: string;
  son_dort: string;
  sira: number;
  etkin: boolean;
  kaynak: Sema<'YzKaynak'>;
  izinli_modeller: string[];
  durum: Sema<'YzAnahtar'>['durum'];
  /** Sistemin anahtarı yeniden deneyeceği an: `2026-11-18T14:05`. Belli değilse boştur. */
  bekleme_bitis: string | null;
  son_kullanim: string | null;
  son_hata_sinifi: HataSinifi | null;
}

export interface KullanimKaydi {
  /** Satırın günü. Özet bu güne göre süzülür. Yanıtta gün yoktur. */
  gun: string;
  proje: string | null;
  kullanici: string | null;
  ozellik: string;
  saglayici: string;
  model: string;
  sonuc: 'tamam' | HataSinifi;
  istek: number;
  girdi_belirtec: number;
  cikti_belirtec: number;
}

export interface GecisKaydi {
  kod: string;
  /** Sunucu geçiş anını boşlukla yazar: `2026-11-18 13:55:02`. */
  zaman: string;
  kullanici: string | null;
  proje: string | null;
  ozellik: string;
  onceki: { saglayici: string; anahtar: string };
  sonraki: { saglayici: string; anahtar: string } | null;
  neden: HataSinifi;
  bekleme_bitis: string | null;
}

export interface YapayZekaDeposu {
  etkin: boolean;
  gunluk_proje_siniri: number;
  gunluk_kullanici_siniri: number;
  saglayicilar: SaglayiciKaydi[];
  anahtarlar: AnahtarKaydi[];
  kullanim: KullanimKaydi[];
  gecisler: GecisKaydi[];
  /** Yeni anahtarın kimliği bu sayaçtan üretilir. */
  sonAnahtarNo: number;
}

/** Frappe'nin kendi ekranındaki anahtarın kimlik öneki ve etiketi. Sunucudaki değerlerle aynıdır. */
export const FRAPPE_ONEKI = 'flow:';
export const FRAPPE_ETIKETI = 'Sistem yönetimi ekranındaki anahtar';

const anahtar = (
  kayit: Pick<AnahtarKaydi, 'kimlik' | 'saglayici' | 'etiket' | 'son_dort' | 'sira'> &
    Partial<AnahtarKaydi>,
): AnahtarKaydi => ({
  etkin: true,
  kaynak: 'kendi',
  izinli_modeller: [],
  durum: 'hazir',
  bekleme_bitis: null,
  son_kullanim: null,
  son_hata_sinifi: null,
  ...kayit,
});

/**
 * Örnek durum: üç sağlayıcı ve her durumda birer anahtar.
 * `bugun` örnek dünyanın bugünüdür: `2026-11-18`. Süreli durumlar bu güne göre yazılır.
 */
export function depoKur(bugun: string): YapayZekaDeposu {
  const [yil = 0, ay = 1] = bugun.split('-').map(Number);
  const sonrakiAy = new Date(Date.UTC(yil, ay, 1)).toISOString().slice(0, 10);
  const dun = new Date(Date.UTC(yil, ay - 1, Number(bugun.slice(8)) - 1))
    .toISOString()
    .slice(0, 10);
  return {
    etkin: true,
    gunluk_proje_siniri: 500,
    gunluk_kullanici_siniri: 0,
    saglayicilar: [
      {
        kod: 'anthropic',
        api: 'anthropic_messages',
        taban_adres: BILINEN.anthropic.taban_adres,
        etkin: true,
        sira: 1,
        modeller: modelleriTamamla(BILINEN.anthropic.modeller),
        frappe: true,
      },
      {
        kod: 'openai',
        api: 'responses',
        taban_adres: BILINEN.openai.taban_adres,
        etkin: true,
        sira: 2,
        modeller: modelleriTamamla(BILINEN.openai.modeller),
        frappe: false,
      },
      {
        kod: 'gemini',
        api: 'gemini',
        taban_adres: BILINEN.gemini.taban_adres,
        etkin: true,
        sira: 3,
        modeller: modelleriTamamla(BILINEN.gemini.modeller),
        frappe: false,
      },
    ],
    anahtarlar: [
      anahtar({
        kimlik: `${FRAPPE_ONEKI}anthropic`,
        saglayici: 'anthropic',
        etiket: FRAPPE_ETIKETI,
        son_dort: '7c3e',
        sira: -1,
        kaynak: 'frappe-flow',
        son_kullanim: `${bugun}T13:58:11`,
      }),
      anahtar({
        kimlik: 'yz-0a1b2c3d4e5f',
        saglayici: 'anthropic',
        etiket: 'Ana anahtar',
        son_dort: '1111',
        sira: 1,
        son_kullanim: `${bugun}T13:57:40`,
      }),
      anahtar({
        kimlik: 'yz-1b2c3d4e5f6a',
        saglayici: 'anthropic',
        etiket: 'Yedek anahtar',
        son_dort: '2222',
        sira: 2,
        durum: 'bekliyor',
        bekleme_bitis: `${bugun}T14:05`,
        son_kullanim: `${bugun}T13:55:02`,
        son_hata_sinifi: 'kisa-sinir',
      }),
      anahtar({
        kimlik: 'yz-2c3d4e5f6a7b',
        saglayici: 'openai',
        etiket: 'Ekip anahtarı',
        son_dort: '3333',
        sira: 1,
        durum: 'tukendi',
        bekleme_bitis: `${sonrakiAy}T00:00`,
        son_kullanim: `${dun}T16:20:45`,
        son_hata_sinifi: 'kota-bitti',
      }),
      anahtar({
        kimlik: 'yz-3d4e5f6a7b8c',
        saglayici: 'openai',
        etiket: 'Eski anahtar',
        son_dort: '4444',
        sira: 2,
        durum: 'gecersiz',
        son_kullanim: `${dun}T16:20:47`,
        son_hata_sinifi: 'anahtar-gecersiz',
      }),
      anahtar({
        kimlik: 'yz-4e5f6a7b8c9d',
        saglayici: 'gemini',
        etiket: 'Deneme anahtarı',
        son_dort: '5555',
        sira: 1,
        etkin: false,
      }),
      anahtar({
        kimlik: 'yz-5f6a7b8c9d0e',
        saglayici: 'gemini',
        etiket: 'Ön ödemeli anahtar',
        son_dort: '6666',
        sira: 2,
        durum: 'tukendi',
        son_hata_sinifi: 'kota-bitti',
      }),
    ],
    kullanim: [
      {
        gun: bugun,
        proje: 'istoc',
        kullanici: 'operasyon@ornek.test',
        ozellik: 'asistan',
        saglayici: 'anthropic',
        model: 'claude-sonnet-5-6',
        sonuc: 'tamam',
        istek: 42,
        girdi_belirtec: 61800,
        cikti_belirtec: 14200,
      },
      {
        gun: bugun,
        proje: 'istoc',
        kullanici: 'operasyon@ornek.test',
        ozellik: 'asistan',
        saglayici: 'anthropic',
        model: 'claude-sonnet-5-6',
        sonuc: 'kisa-sinir',
        istek: 2,
        girdi_belirtec: 0,
        cikti_belirtec: 0,
      },
      {
        gun: dun,
        proje: 'segika',
        kullanici: 'muhasebe@ornek.test',
        ozellik: 'asistan',
        saglayici: 'openai',
        model: 'gpt-6.2-sol',
        sonuc: 'tamam',
        istek: 17,
        girdi_belirtec: 22400,
        cikti_belirtec: 6100,
      },
      {
        gun: dun,
        proje: 'segika',
        kullanici: 'muhasebe@ornek.test',
        ozellik: 'asistan',
        saglayici: 'openai',
        model: 'gpt-6.2-sol',
        sonuc: 'kota-bitti',
        istek: 1,
        girdi_belirtec: 0,
        cikti_belirtec: 0,
      },
      {
        gun: dun,
        proje: null,
        kullanici: null,
        ozellik: 'anahtar-denemesi',
        saglayici: 'openai',
        model: 'gpt-6-luna',
        sonuc: 'anahtar-gecersiz',
        istek: 1,
        girdi_belirtec: 0,
        cikti_belirtec: 0,
      },
    ],
    gecisler: [
      {
        kod: 'YZG-0003',
        zaman: `${bugun} 13:55:02`,
        kullanici: 'operasyon@ornek.test',
        proje: 'istoc',
        ozellik: 'asistan',
        onceki: { saglayici: 'anthropic', anahtar: 'Yedek anahtar' },
        sonraki: { saglayici: 'anthropic', anahtar: 'Ana anahtar' },
        neden: 'kisa-sinir',
        bekleme_bitis: `${bugun} 14:05:00`,
      },
      {
        kod: 'YZG-0002',
        zaman: `${dun} 16:20:47`,
        kullanici: 'muhasebe@ornek.test',
        proje: 'segika',
        ozellik: 'asistan',
        onceki: { saglayici: 'openai', anahtar: 'Eski anahtar' },
        sonraki: null,
        neden: 'anahtar-gecersiz',
        bekleme_bitis: null,
      },
      {
        kod: 'YZG-0001',
        zaman: `${dun} 16:20:45`,
        kullanici: 'muhasebe@ornek.test',
        proje: 'segika',
        ozellik: 'asistan',
        onceki: { saglayici: 'openai', anahtar: 'Ekip anahtarı' },
        sonraki: { saglayici: 'openai', anahtar: 'Eski anahtar' },
        neden: 'kota-bitti',
        bekleme_bitis: `${sonrakiAy} 00:00:00`,
      },
    ],
    sonAnahtarNo: 6,
  };
}
