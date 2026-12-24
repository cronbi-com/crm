/**
 * Yapay zekâ ayarları: sağlayıcılar, anahtarlar, sıra, deneme, kullanım özeti ve geçişler.
 *
 * Örnek API sunucu gibi davranır:
 * - Ayar uçlarını yalnız sistem yöneticisi çağırır. Başka kullanıcı 403 ve sunucunun cümlesini alır.
 *   İşletme sahibi sistem yöneticisi değildir. Seçim `oturumYoneticiSecimi.ts` dosyasındadır.
 * - `GET durum` ucunu oturumu açık her rol okur.
 * - Anahtarın değeri hiçbir yanıtta dönmez ve örnek depoda da tutulmaz. Yalnız son dört harf kalır.
 * - Frappe ekranındaki anahtar değişmez ve silinmez. Yalnız yeniden açılır.
 * - Bütün cümleleri sunucu yazar. Cümleler backend'deki cümlelerle aynıdır.
 * - Deneme gerçek bir sağlayıcıya gitmez. Sonuç anahtarın örnek durumundan okunur.
 * Ayar bütün siteye aittir. Bu yüzden veri projeye göre ayrılmaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import { ornekSistemYoneticisiMi } from './oturumYoneticiSecimi';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, bosYanit, hata, yanit, type OrnekYanit } from './yardimci';
import {
  API_TURLERI,
  BILINEN,
  depoKur,
  FRAPPE_ONEKI,
  KADEMELER,
  modelleriTamamla,
  type AnahtarKaydi,
  type ApiTuru,
  type GecisKaydi,
  type HataSinifi,
  type KademeKodu,
  type Modeller,
  type SaglayiciKaydi,
  type YapayZekaDeposu,
} from './yapayZekaVeri';

const BUGUN = meta.bugun;
const KOK = `${API}/yapay-zeka`;

const ETIKET_EN_COK = 80;
const ANAHTAR_EN_AZ = 8;
const ANAHTAR_EN_COK = 500;
const MODEL_EN_COK = 120;
const IZINLI_MODEL_EN_COK = 20;
const SINIR_EN_COK = 1_000_000;
const GECIS_SAYFA_BOYUTU = 50;
const KOD_KALIBI = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const FRAPPE_YONETIMI =
  "Bu anahtar Frappe ekranında yönetilir. Değişikliği Frappe'nin sağlayıcı ekranında yapın.";
const DENEME_TAMAM = 'Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.';

const KULLANILAMAZ: Record<NonNullable<Sema<'YzKullanilamamaKodu'>>, string> = {
  kapali: 'Bu sitede yapay zekâ kapalı.',
  'ayar-yok': 'Bu sitede yapay zekâ henüz bağlanmadı.',
  'hepsi-kullanilamaz': 'Yapay zekâ şu anda kullanılamıyor.',
  'gunluk-sinir-proje': 'Projenizin bugünkü yapay zekâ sınırı doldu. Sınır yarın yenilenir.',
  'gunluk-sinir-kullanici': 'Bugünkü yapay zekâ sınırınız doldu. Sınır yarın yenilenir.',
};

const SINIF: Record<HataSinifi, string> = {
  'kisa-sinir': 'Sağlayıcı kısa süreli sınır bildirdi.',
  'kota-bitti': 'Anahtarın kotası ya da bakiyesi bitti.',
  'anahtar-gecersiz': 'Sağlayıcı bu anahtarı kabul etmedi.',
  'izin-ya-da-model': 'Anahtarın bu modeli kullanma izni yok ya da model adı yanlış.',
  'asiri-yuk': 'Sağlayıcı şu anda aşırı yoğun.',
  'sunucu-hatasi': 'Sağlayıcının sunucusu hata verdi.',
  'zaman-asimi': 'Sağlayıcı süresi içinde cevap vermedi.',
  baglanti: 'Sunucu sağlayıcıya bağlanamadı.',
  'baglam-uzun': 'Metin bu model için çok uzun. Lütfen daha kısa bir metinle deneyin.',
  'istek-buyuk': 'İstek çok büyük. Lütfen daha kısa bir metinle deneyin.',
  'icerik-engellendi': 'Sağlayıcı bu içeriği güvenlik kuralı nedeniyle yanıtlamadı.',
  'istek-hatali': 'Sağlayıcı isteği kabul etmedi. Sistem yöneticisi sağlayıcı ayarını denetlemeli.',
  'yanit-bozuk': 'Sağlayıcının cevabı okunamadı.',
};

const GECIS_NEDENI: Partial<Record<HataSinifi, string>> = {
  'kisa-sinir': 'Anahtar kısa süreli sınıra takıldı.',
  'kota-bitti': 'Anahtarın kotası ya da bakiyesi bitti.',
  'anahtar-gecersiz': 'Sağlayıcı anahtarı kabul etmedi.',
  'izin-ya-da-model': 'Anahtarın bu modeli kullanma izni yok.',
  'asiri-yuk': 'Sağlayıcı aşırı yoğundu.',
  'sunucu-hatasi': 'Sağlayıcının sunucusu hata verdi.',
  'zaman-asimi': 'Sağlayıcı süresi içinde cevap vermedi.',
  baglanti: 'Sunucu sağlayıcıya bağlanamadı.',
  'yanit-bozuk': 'Sağlayıcının cevabı okunamadı.',
};

let depo: YapayZekaDeposu = depoKur(BUGUN);

/** Örnek veriyi başa döndürür. Testler her testten sonra çağırır. */
export function yapayZekaSifirla(): void {
  depo = depoKur(BUGUN);
}

/** Testler örnek durumu buradan değiştirir. Örneğin bütün sağlayıcıları siler. */
export function yapayZekaDeposu(): YapayZekaDeposu {
  return depo;
}

/** Oturum yoksa 401, kullanıcı sistem yöneticisi değilse 403 döner. Cümle sözleşmedeki cümledir. */
function yoneticiDenetimi(): OrnekYanit | null {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  if (!ornekSistemYoneticisiMi()) {
    return hata(403, 'yetki-yok', 'Bu ekranı yalnız sistem yöneticisi açabilir.');
  }
  return null;
}

const saglayiciAdi = (kod: string): string => BILINEN[kod]?.ad ?? kod;

/** "2026-11-18T14:05" anını "18 Kasım 2026 Çarşamba günü saat 14.05" biçiminde yazar. */
function saatMetni(an: string): string {
  const [gun = '', saat = ''] = an.split('T');
  return `${haftaGunluTarih(gun)} günü saat ${saat.slice(0, 5).replace(':', '.')}`;
}

function durumCumlesi(a: AnahtarKaydi): string {
  if (!a.etkin) return 'Bu anahtar kapalı. Sistem bu anahtarı kullanmaz.';
  if (a.durum === 'gecersiz') {
    return 'Sağlayıcı bu anahtarı kabul etmedi. Anahtarı yenileyin ya da silin.';
  }
  if (a.durum === 'tukendi') {
    return a.bekleme_bitis
      ? `Bu anahtarın kotası bitti. Sistem anahtarı ${haftaGunluTarih(a.bekleme_bitis.slice(0, 10))} günü yeniden dener.`
      : 'Bu anahtarın kotası ya da bakiyesi bitti. Hesabı doldurun, sonra anahtarı yeniden açın.';
  }
  if (a.durum === 'bekliyor' && a.bekleme_bitis) {
    return `Bu anahtar kısa süreli sınıra takıldı. Sistem anahtarı ${saatMetni(a.bekleme_bitis)} yeniden dener.`;
  }
  return 'Bu anahtar kullanıma hazır.';
}

const zaman = (an: string | null): string | null => (an ? `${an}:00`.slice(0, 19) : null);

function anahtarGorunumu(a: AnahtarKaydi): Sema<'YzAnahtar'> {
  return {
    kimlik: a.kimlik,
    etiket: a.etiket,
    son_dort: a.son_dort,
    sira: a.sira,
    etkin: a.etkin,
    kaynak: a.kaynak,
    izinli_modeller: [...a.izinli_modeller],
    durum: a.durum,
    kullanilabilir: a.etkin && a.durum === 'hazir',
    durum_cumlesi: durumCumlesi(a),
    bekleme_bitis: zaman(a.bekleme_bitis),
    son_kullanim: a.son_kullanim,
    son_hata_sinifi: a.son_hata_sinifi,
    son_hata_cumlesi: a.son_hata_sinifi ? SINIF[a.son_hata_sinifi] : null,
  };
}

const siraliSaglayicilar = (): SaglayiciKaydi[] =>
  [...depo.saglayicilar].sort((x, y) => x.sira - y.sira || x.kod.localeCompare(y.kod));

const saglayicininAnahtarlari = (kod: string): AnahtarKaydi[] =>
  depo.anahtarlar
    .filter((a) => a.saglayici === kod)
    .sort((x, y) => x.sira - y.sira || x.etiket.localeCompare(y.etiket, 'tr'));

/** Sistem şu anda bir anahtarla cevap verebilir mi? İstek gitmez, yalnız durum okunur. */
function kullanilabilirlik(): Sema<'YzDurum'> {
  const kod = ((): Sema<'YzKullanilamamaKodu'> => {
    if (!depo.etkin) return 'kapali';
    const aciklar = siraliSaglayicilar().filter((s) => s.etkin && s.modeller.dengeli);
    const hazir = aciklar.some((s) =>
      saglayicininAnahtarlari(s.kod).some((a) => a.etkin && a.durum === 'hazir'),
    );
    if (hazir) return null;
    return aciklar.some((s) => saglayicininAnahtarlari(s.kod).length > 0)
      ? 'hepsi-kullanilamaz'
      : 'ayar-yok';
  })();
  return {
    kullanilabilir: kod === null,
    kod,
    cumle: kod === null ? 'Yapay zekâ kullanıma hazır.' : KULLANILAMAZ[kod],
  };
}

function ayarGorunumu(): Sema<'YzAyarlar'> {
  const liste = siraliSaglayicilar();
  const birincil = liste.find((s) => s.etkin)?.kod ?? null;
  const durum = kullanilabilirlik();
  const varOlanlar = new Set(liste.map((s) => s.kod));
  return {
    etkin: depo.etkin,
    gunluk_proje_siniri: depo.gunluk_proje_siniri,
    gunluk_kullanici_siniri: depo.gunluk_kullanici_siniri,
    kullanilabilir: durum.kullanilabilir,
    durum_kodu: durum.kod,
    durum_cumlesi: durum.cumle,
    saglayicilar: liste.map((s) => {
      const anahtarlar = saglayicininAnahtarlari(s.kod).map(anahtarGorunumu);
      const kendi = anahtarlar.some((a) => a.kaynak === 'kendi') || !s.frappe;
      return {
        kod: s.kod,
        ad: saglayiciAdi(s.kod),
        api: s.api,
        taban_adres: s.taban_adres,
        etkin: s.etkin,
        sira: s.sira,
        birincil: s.kod === birincil,
        kaynaklar: [
          ...(kendi ? (['kendi'] as const) : []),
          ...(s.frappe ? (['frappe-flow'] as const) : []),
        ],
        modeller: { ...s.modeller },
        hazir_anahtar_sayisi: anahtarlar.filter((a) => a.kullanilabilir).length,
        anahtarlar,
      };
    }),
    eklenebilir_saglayicilar: Object.entries(BILINEN)
      .filter(([kod]) => !varOlanlar.has(kod))
      .map(([kod, tanim]) => ({
        kod,
        ad: tanim.ad,
        api: tanim.api,
        taban_adres: tanim.taban_adres,
        adres_gerekli: tanim.taban_adres === '',
        modeller: modelleriTamamla(tanim.modeller),
      })),
    kademeler: KADEMELER.map((k) => ({ ...k })),
    api_turleri: [...API_TURLERI],
    frappe_ekrani: { var: depo.saglayicilar.some((s) => s.frappe), eslenemeyenler: [] },
  };
}

type Govde = Record<string, unknown>;

/** İstek gövdesini okur. Nesne değilse 400 döner. */
async function govdeOku(istek: Request): Promise<Govde | OrnekYanit> {
  const govde: unknown = await istek.json().catch(() => null);
  if (typeof govde !== 'object' || govde === null || Array.isArray(govde)) {
    return hata(400, 'govde-gecersiz', 'İstek gövdesi bir JSON nesnesi olmalı.');
  }
  return govde as Govde;
}

const ETKIN_GECERSIZ = () =>
  hata(400, 'etkin-gecersiz', 'Açık ya da kapalı değeri `true` ya da `false` olmalı.');
const SAGLAYICI_YOK = () => hata(404, 'saglayici-yok', 'Bu sağlayıcı bulunamadı.');
const ANAHTAR_YOK = () => hata(404, 'anahtar-yok', 'Bu anahtar bulunamadı.');
const DEGISIKLIK_YOK = () => hata(400, 'degisiklik-yok', 'Değiştirilecek bir alan gönderin.');

function modelOku(deger: unknown): string | null | OrnekYanit {
  if (deger === null || deger === undefined || deger === '') return null;
  if (typeof deger !== 'string' || deger.trim().length > MODEL_EN_COK || /\s/.test(deger.trim())) {
    return hata(
      400,
      'model-gecersiz',
      `Model adı boşluksuz ve en çok ${MODEL_EN_COK} harf olmalı.`,
    );
  }
  return deger.trim();
}

function modelleriOku(deger: unknown): Partial<Modeller> | OrnekYanit {
  const kodlar = new Set<string>(KADEMELER.map((k) => k.kod));
  if (typeof deger !== 'object' || deger === null || Array.isArray(deger)) {
    return hata(
      400,
      'model-gecersiz',
      'Modeller `hizli`, `dengeli` ve `guclu` kademeleriyle yazılmalı.',
    );
  }
  const sonuc: Partial<Modeller> = {};
  for (const [kademe, model] of Object.entries(deger)) {
    if (!kodlar.has(kademe)) {
      return hata(
        400,
        'model-gecersiz',
        'Modeller `hizli`, `dengeli` ve `guclu` kademeleriyle yazılmalı.',
      );
    }
    const okunan = modelOku(model);
    if (okunan instanceof HttpResponse) return okunan;
    sonuc[kademe as KademeKodu] = okunan;
  }
  return sonuc;
}

function adresHatasi(adres: string): string | null {
  let parca: URL;
  try {
    parca = new URL(adres);
  } catch {
    return 'Sağlayıcının adresi `https://` ile başlamalı.';
  }
  if (parca.protocol !== 'https:' || !parca.hostname) {
    return 'Sağlayıcının adresi `https://` ile başlamalı.';
  }
  if (parca.username || parca.password) {
    return 'Sağlayıcının adresinde kullanıcı adı ve parola olamaz.';
  }
  if (parca.search || parca.hash) {
    return 'Sağlayıcının adresinde soru işareti ve kare işareti olamaz.';
  }
  return null;
}

const apiTuruMu = (deger: unknown): deger is ApiTuru => API_TURLERI.some((tur) => tur === deger);

function etiketOku(deger: unknown): string | OrnekYanit {
  if (typeof deger !== 'string' || !deger.trim() || deger.trim().length > ETIKET_EN_COK) {
    return hata(
      400,
      'etiket-gecersiz',
      `Etiket boş olamaz ve en çok ${ETIKET_EN_COK} harf olabilir.`,
    );
  }
  return deger.trim();
}

/**
 * Anahtarın değerini denetler ve yalnız son dört harfini döner.
 * Değer bu işlevden dışarı çıkmaz. Örnek depo değeri tutmaz.
 */
function sonDortOku(deger: unknown): string | OrnekYanit {
  const gecerli =
    typeof deger === 'string' &&
    deger.trim().length >= ANAHTAR_EN_AZ &&
    deger.trim().length <= ANAHTAR_EN_COK &&
    !/\s/.test(deger.trim());
  if (!gecerli) {
    return hata(
      400,
      'anahtar-gecersiz',
      `Anahtar boşluksuz olmalı ve ${ANAHTAR_EN_AZ} ile ${ANAHTAR_EN_COK} harf arasında olmalı.`,
    );
  }
  return deger.trim().slice(-4);
}

function izinliModelleriOku(deger: unknown): string[] | OrnekYanit {
  if (deger === null || deger === undefined) return [];
  if (!Array.isArray(deger) || deger.length > IZINLI_MODEL_EN_COK) {
    return hata(
      400,
      'model-gecersiz',
      `İzinli modeller en çok ${IZINLI_MODEL_EN_COK} adlık bir liste olmalı.`,
    );
  }
  const modeller: string[] = [];
  for (const oge of deger) {
    const okunan = modelOku(oge);
    if (okunan instanceof HttpResponse) return okunan;
    if (okunan) modeller.push(okunan);
  }
  return modeller;
}

function sonrakiSira(liste: ReadonlyArray<{ sira: number }>): number {
  return liste.reduce((enBuyuk, oge) => Math.max(enBuyuk, oge.sira), 0) + 1;
}

/** Bilinen sağlayıcıyı varsayılan değerleriyle açar. */
function bilineniAc(kod: string): SaglayiciKaydi | null {
  const tanim = BILINEN[kod];
  if (!tanim || adresHatasi(tanim.taban_adres)) return null;
  const kayit: SaglayiciKaydi = {
    kod,
    api: tanim.api,
    taban_adres: tanim.taban_adres,
    etkin: true,
    sira: sonrakiSira(depo.saglayicilar),
    modeller: modelleriTamamla(tanim.modeller),
    frappe: false,
  };
  depo.saglayicilar.push(kayit);
  return kayit;
}

const frappeAnahtariMi = (kimlik: string): boolean => kimlik.startsWith(FRAPPE_ONEKI);

function durumuSifirla(a: AnahtarKaydi): void {
  a.durum = 'hazir';
  a.bekleme_bitis = null;
  a.son_hata_sinifi = null;
}

function gecisCumlesi(g: GecisKaydi): string {
  const neden = GECIS_NEDENI[g.neden] ?? 'Anahtar yanıt veremedi.';
  const onceki = `“${g.onceki.anahtar}” (${saglayiciAdi(g.onceki.saglayici)})`;
  if (!g.sonraki) return `${neden} ${onceki} anahtarından sonra hazır anahtar kalmadı.`;
  return `${neden} İstek ${onceki} anahtarından “${g.sonraki.anahtar}” (${saglayiciAdi(g.sonraki.saglayici)}) anahtarına geçti.`;
}

/** Günden `n` gün önceki günü verir. */
function gunCikar(gun: string, n: number): string {
  const [yil = 0, ay = 1, g = 1] = gun.split('-').map(Number);
  return new Date(Date.UTC(yil, ay - 1, g - n)).toISOString().slice(0, 10);
}

function yolParcasi(deger: string | readonly string[] | undefined): string {
  const metin = Array.isArray(deger) ? deger[0] : deger;
  return typeof metin === 'string' ? decodeURIComponent(metin) : '';
}

export const yapayZekaIsleyicileri: HttpHandler[] = [
  http.get(`${KOK}/durum`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(kullanilabilirlik());
  }),

  http.get(`${KOK}/ayarlar`, () => yoneticiDenetimi() ?? yanit(ayarGorunumu())),

  http.patch(`${KOK}/ayarlar`, async ({ request }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    let degisti = false;
    if ('etkin' in govde) {
      if (typeof govde.etkin !== 'boolean') return ETKIN_GECERSIZ();
      degisti = true;
    }
    for (const alan of ['gunluk_proje_siniri', 'gunluk_kullanici_siniri'] as const) {
      if (!(alan in govde)) continue;
      const deger = govde[alan];
      if (
        typeof deger !== 'number' ||
        !Number.isInteger(deger) ||
        deger < 0 ||
        deger > SINIR_EN_COK
      ) {
        return hata(
          400,
          'sinir-gecersiz',
          `Günlük sınır 0 ile ${SINIR_EN_COK} arasında bir tam sayı olmalı. 0 sınırı kaldırır.`,
        );
      }
      degisti = true;
    }
    if (!degisti) return DEGISIKLIK_YOK();
    if (typeof govde.etkin === 'boolean') depo.etkin = govde.etkin;
    if (typeof govde.gunluk_proje_siniri === 'number') {
      depo.gunluk_proje_siniri = govde.gunluk_proje_siniri;
    }
    if (typeof govde.gunluk_kullanici_siniri === 'number') {
      depo.gunluk_kullanici_siniri = govde.gunluk_kullanici_siniri;
    }
    return yanit(ayarGorunumu());
  }),

  http.post(`${KOK}/saglayicilar`, async ({ request }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    const kod = govde.kod;
    if (typeof kod !== 'string' || !KOD_KALIBI.test(kod)) {
      return hata(
        400,
        'kod-gecersiz',
        'Sağlayıcı kodu küçük harf, rakam, tire ve alt çizgiden oluşmalı.',
      );
    }
    if (depo.saglayicilar.some((s) => s.kod === kod)) {
      return hata(409, 'saglayici-var', 'Bu sağlayıcı zaten ekli.');
    }
    const tanim = BILINEN[kod];
    const modeller = modelleriOku(govde.modeller ?? {});
    if (modeller instanceof HttpResponse) return modeller;
    const api = govde.api || tanim?.api || '';
    if (!apiTuruMu(api)) {
      return hata(
        400,
        'saglayici-gecersiz',
        'Sağlayıcının konuşma biçimi listedeki dört biçimden biri olmalı.',
      );
    }
    const adres =
      (typeof govde.taban_adres === 'string' && govde.taban_adres) || tanim?.taban_adres || '';
    const adresSorunu = adresHatasi(adres);
    if (adresSorunu) return hata(400, 'saglayici-gecersiz', adresSorunu);
    const yazilan = Object.fromEntries(Object.entries(modeller).filter(([, m]) => m));
    depo.saglayicilar.push({
      kod,
      api,
      taban_adres: adres,
      etkin: true,
      sira: sonrakiSira(depo.saglayicilar),
      modeller: modelleriTamamla({ ...tanim?.modeller, ...yazilan }),
      frappe: false,
    });
    return yanit(ayarGorunumu(), 201);
  }),

  http.put(`${KOK}/saglayicilar/sira`, async ({ request }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    const sira = govde.sira;
    const kodlar = depo.saglayicilar.map((s) => s.kod).sort();
    const gecerli =
      Array.isArray(sira) &&
      sira.every((kod): kod is string => typeof kod === 'string') &&
      new Set(sira).size === sira.length &&
      [...sira].sort().join('\n') === kodlar.join('\n');
    if (!gecerli) {
      return hata(400, 'sira-gecersiz', 'Sıra listesi bütün sağlayıcıları birer kez taşımalı.');
    }
    sira.forEach((kod, yer) => {
      const kayit = depo.saglayicilar.find((s) => s.kod === kod);
      if (kayit) kayit.sira = yer + 1;
    });
    return yanit(ayarGorunumu());
  }),

  http.patch(`${KOK}/saglayicilar/:kod`, async ({ request, params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    const kayit = depo.saglayicilar.find((s) => s.kod === yolParcasi(params.kod));
    if (!kayit) return SAGLAYICI_YOK();
    const degisen: Partial<SaglayiciKaydi> = {};
    if ('etkin' in govde) {
      if (typeof govde.etkin !== 'boolean') return ETKIN_GECERSIZ();
      degisen.etkin = govde.etkin;
    }
    if ('taban_adres' in govde) {
      const adres = typeof govde.taban_adres === 'string' ? govde.taban_adres : '';
      const adresSorunu = adresHatasi(adres);
      if (adresSorunu) return hata(400, 'saglayici-gecersiz', adresSorunu);
      degisen.taban_adres = adres;
    }
    if ('api' in govde) {
      if (kayit.kod in BILINEN) {
        return hata(409, 'api-degismez', 'Bilinen sağlayıcının konuşma biçimi değişmez.');
      }
      if (!apiTuruMu(govde.api)) {
        return hata(
          400,
          'saglayici-gecersiz',
          'Sağlayıcının konuşma biçimi listedeki dört biçimden biri olmalı.',
        );
      }
      degisen.api = govde.api;
    }
    if ('modeller' in govde) {
      const modeller = modelleriOku(govde.modeller);
      if (modeller instanceof HttpResponse) return modeller;
      degisen.modeller = { ...kayit.modeller, ...modeller };
    }
    if (Object.keys(degisen).length === 0) return DEGISIKLIK_YOK();
    Object.assign(kayit, degisen);
    return yanit(ayarGorunumu());
  }),

  http.delete(`${KOK}/saglayicilar/:kod`, ({ params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const kod = yolParcasi(params.kod);
    if (!depo.saglayicilar.some((s) => s.kod === kod)) return SAGLAYICI_YOK();
    if (depo.anahtarlar.some((a) => a.saglayici === kod && a.kaynak === 'kendi')) {
      return hata(409, 'anahtar-var', 'Bu sağlayıcının anahtarları var. Önce anahtarları silin.');
    }
    depo.saglayicilar = depo.saglayicilar.filter((s) => s.kod !== kod);
    depo.anahtarlar = depo.anahtarlar.filter((a) => a.saglayici !== kod);
    return bosYanit();
  }),

  http.post(`${KOK}/saglayicilar/:kod/anahtarlar`, async ({ request, params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    const etiket = etiketOku(govde.etiket);
    if (etiket instanceof HttpResponse) return etiket;
    const sonDort = sonDortOku(govde.api_key);
    if (sonDort instanceof HttpResponse) return sonDort;
    const izinli = izinliModelleriOku(govde.izinli_modeller);
    if (izinli instanceof HttpResponse) return izinli;
    const kod = yolParcasi(params.kod);
    // Bilinen sağlayıcıya ilk anahtar eklenirken sağlayıcı varsayılanlarla açılır.
    if (!depo.saglayicilar.some((s) => s.kod === kod) && !bilineniAc(kod)) {
      return hata(404, 'saglayici-yok', 'Bu sağlayıcı bulunamadı. Önce sağlayıcıyı ekleyin.');
    }
    const mevcut = saglayicininAnahtarlari(kod);
    if (mevcut.some((a) => a.etiket === etiket)) {
      return hata(409, 'etiket-var', 'Bu sağlayıcıda aynı etiketle başka bir anahtar var.');
    }
    depo.sonAnahtarNo += 1;
    const kayit: AnahtarKaydi = {
      kimlik: `yz-ornek${String(depo.sonAnahtarNo).padStart(4, '0')}`,
      saglayici: kod,
      etiket,
      son_dort: sonDort,
      sira: sonrakiSira(mevcut.filter((a) => a.kaynak === 'kendi')),
      etkin: true,
      kaynak: 'kendi',
      izinli_modeller: izinli,
      durum: 'hazir',
      bekleme_bitis: null,
      son_kullanim: null,
      son_hata_sinifi: null,
    };
    depo.anahtarlar.push(kayit);
    return yanit(anahtarGorunumu(kayit), 201);
  }),

  http.patch(`${KOK}/anahtarlar/:kimlik`, async ({ request, params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const govde = await govdeOku(request);
    if (govde instanceof HttpResponse) return govde;
    const kimlik = yolParcasi(params.kimlik);
    const kayit = depo.anahtarlar.find((a) => a.kimlik === kimlik);
    if (frappeAnahtariMi(kimlik)) {
      // Frappe ekranındaki anahtarda yalnız durum sıfırlanabilir.
      const yalnizYenidenAc =
        Object.keys(govde).join() === 'yeniden_ac' && govde.yeniden_ac === true;
      if (!yalnizYenidenAc) return hata(409, 'frappe-anahtari', FRAPPE_YONETIMI);
      if (!kayit) return ANAHTAR_YOK();
      durumuSifirla(kayit);
      return yanit(anahtarGorunumu(kayit));
    }
    if (!kayit) return ANAHTAR_YOK();
    const degisen: Partial<AnahtarKaydi> = {};
    if ('etiket' in govde) {
      const etiket = etiketOku(govde.etiket);
      if (etiket instanceof HttpResponse) return etiket;
      const ayni = depo.anahtarlar.some(
        (a) => a.saglayici === kayit.saglayici && a.kimlik !== kimlik && a.etiket === etiket,
      );
      if (ayni) {
        return hata(409, 'etiket-var', 'Bu sağlayıcıda aynı etiketle başka bir anahtar var.');
      }
      degisen.etiket = etiket;
    }
    if ('etkin' in govde) {
      if (typeof govde.etkin !== 'boolean') return ETKIN_GECERSIZ();
      degisen.etkin = govde.etkin;
    }
    if ('sira' in govde) {
      const sira = govde.sira;
      if (typeof sira !== 'number' || !Number.isInteger(sira) || sira < 0 || sira > 10_000) {
        return hata(400, 'sira-gecersiz', 'Sıra 0 ile 10000 arasında bir tam sayı olmalı.');
      }
      degisen.sira = sira;
    }
    if ('izinli_modeller' in govde) {
      const izinli = izinliModelleriOku(govde.izinli_modeller);
      if (izinli instanceof HttpResponse) return izinli;
      degisen.izinli_modeller = izinli;
    }
    const yeniDeger = 'api_key' in govde;
    const yenidenAc = govde.yeniden_ac === true;
    if (Object.keys(degisen).length === 0 && !yeniDeger && !yenidenAc) return DEGISIKLIK_YOK();
    if (yeniDeger) {
      const sonDort = sonDortOku(govde.api_key);
      if (sonDort instanceof HttpResponse) return sonDort;
      degisen.son_dort = sonDort;
    }
    Object.assign(kayit, degisen);
    // Yeni değer ve yeniden açma durumu sıfırlar.
    if (yeniDeger || yenidenAc) durumuSifirla(kayit);
    return yanit(anahtarGorunumu(kayit));
  }),

  http.delete(`${KOK}/anahtarlar/:kimlik`, ({ params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const kimlik = yolParcasi(params.kimlik);
    if (frappeAnahtariMi(kimlik)) return hata(409, 'frappe-anahtari', FRAPPE_YONETIMI);
    if (!depo.anahtarlar.some((a) => a.kimlik === kimlik)) return ANAHTAR_YOK();
    depo.anahtarlar = depo.anahtarlar.filter((a) => a.kimlik !== kimlik);
    return bosYanit();
  }),

  http.post(`${KOK}/anahtarlar/:kimlik/dene`, ({ params }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const kayit = depo.anahtarlar.find((a) => a.kimlik === yolParcasi(params.kimlik));
    if (!kayit) return ANAHTAR_YOK();
    const saglayici = depo.saglayicilar.find((s) => s.kod === kayit.saglayici);
    // Gerçek sunucu sağlayıcıya küçük bir istek gönderir. Örnek API sonucu anahtarın durumundan okur.
    const sinif: HataSinifi | null =
      kayit.durum === 'gecersiz'
        ? 'anahtar-gecersiz'
        : kayit.durum === 'tukendi'
          ? 'kota-bitti'
          : kayit.durum === 'bekliyor'
            ? 'kisa-sinir'
            : null;
    kayit.son_kullanim = `${BUGUN}T14:00:00`;
    kayit.son_hata_sinifi = sinif;
    const model =
      saglayici?.modeller.hizli ?? saglayici?.modeller.dengeli ?? saglayici?.modeller.guclu ?? null;
    return yanit({
      tamam: sinif === null,
      sinif,
      cumle: sinif === null ? DENEME_TAMAM : SINIF[sinif],
      saglayici: kayit.saglayici,
      model,
      sure_ms: sinif === null ? 412 : 187,
      istek_kimligi: sinif === null ? 'ornek-istek-0001' : null,
      anahtar: anahtarGorunumu(kayit),
    } satisfies Sema<'YzDeneme'>);
  }),

  http.get(`${KOK}/kullanim`, ({ request }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const istenen = new URL(request.url).searchParams.get('gun_sayisi') ?? '';
    const gun = Math.min(Math.max(/^\d+$/.test(istenen) ? Number(istenen) : 7, 1), 90);
    const baslangic = gunCikar(BUGUN, gun - 1);
    const kalemler = depo.kullanim
      .filter((k) => k.gun >= baslangic)
      .map((k) => ({
        proje: k.proje,
        kullanici: k.kullanici,
        ozellik: k.ozellik,
        saglayici: k.saglayici,
        model: k.model,
        sonuc: k.sonuc,
        sonuc_cumlesi: k.sonuc === 'tamam' ? 'İstek yanıtlandı.' : SINIF[k.sonuc],
        istek: k.istek,
        girdi_belirtec: k.girdi_belirtec,
        cikti_belirtec: k.cikti_belirtec,
      }));
    const topla = (alan: 'istek' | 'girdi_belirtec' | 'cikti_belirtec') =>
      kalemler.reduce((toplam, k) => toplam + k[alan], 0);
    return yanit({
      gun_sayisi: gun,
      baslangic,
      toplam: {
        istek: topla('istek'),
        yanitlanan: kalemler
          .filter((k) => k.sonuc === 'tamam')
          .reduce((toplam, k) => toplam + k.istek, 0),
        girdi_belirtec: topla('girdi_belirtec'),
        cikti_belirtec: topla('cikti_belirtec'),
      },
      kalemler,
      cumle:
        kalemler.length === 0
          ? 'Bu günlerde yapay zekâ isteği yok.'
          : `Son ${gun} günde ${topla('istek')} deneme yapıldı.`,
    } satisfies Sema<'YzKullanim'>);
  }),

  http.get(`${KOK}/gecisler`, ({ request }) => {
    const ret = yoneticiDenetimi();
    if (ret) return ret;
    const istenen = new URL(request.url).searchParams.get('sayfa') ?? '';
    const sayfa = /^\d+$/.test(istenen) && Number(istenen) > 0 ? Number(istenen) : 1;
    const baslangic = (sayfa - 1) * GECIS_SAYFA_BOYUTU;
    return yanit({
      toplam: depo.gecisler.length,
      sayfa,
      sayfa_boyutu: GECIS_SAYFA_BOYUTU,
      gecisler: depo.gecisler.slice(baslangic, baslangic + GECIS_SAYFA_BOYUTU).map((g) => ({
        kod: g.kod,
        zaman: g.zaman,
        kullanici: g.kullanici,
        proje: g.proje,
        ozellik: g.ozellik,
        onceki: { ...g.onceki },
        sonraki: g.sonraki ? { ...g.sonraki } : null,
        neden: g.neden,
        neden_cumlesi: GECIS_NEDENI[g.neden] ?? g.neden,
        bekleme_bitis: g.bekleme_bitis,
        cumle: gecisCumlesi(g),
      })),
    } satisfies Sema<'YzGecisler'>);
  }),
];
