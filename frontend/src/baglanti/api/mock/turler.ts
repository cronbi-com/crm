import { http, HttpResponse, type HttpHandler } from 'msw';
import type { operations } from '../tipler';
import type { OrtakTuruKaydi, Proje, Rol, Sema } from './tipler';
import { projeOrtaklari, vergiProfilleri } from './veri';
import { API, hata, HATALAR, personelBaglami, yanit, type OrnekYanit } from './yardimci';
import { govdeOku, kuralDurumu, nesneMi, sahipBaglami, turunKurallari } from './kurallar';

export { turunKurallari };

type TurIstegi = operations['turEkle']['requestBody']['content']['application/json'];
type Gorunurluk = TurIstegi['gorunurluk'];

function turTamamla(proje: Proje, tur: OrtakTuruKaydi): Sema<'OrtakTuru'> {
  const surumler = turunKurallari(proje, tur.kod);
  // Yürürlükte sürüm yoksa en yeni sürüm gösterilir.
  const gecerli = surumler.find((k) => k.durum === 'yururlukte') ?? surumler[0];
  return {
    ...structuredClone(tur),
    gecerli_kural_seti: gecerli ?? tur.gecerli_kural_seti,
    ortak_sayisi: projeOrtaklari(proje).filter((o) => o.tur === tur.kod).length,
  };
}

function ayrinti(proje: Proje, rol: Rol, tur: OrtakTuruKaydi): Sema<'OrtakTuruAyrintisi'> {
  return {
    duzenleyebilir: rol === 'sahip',
    tur: turTamamla(proje, tur),
    kural_setleri: turunKurallari(proje, tur.kod),
  };
}

const HARFLER: Record<string, string> = {
  ç: 'c',
  ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  ş: 's',
  ü: 'u',
  Ç: 'c',
  Ğ: 'g',
  Ö: 'o',
  Ş: 's',
  Ü: 'u',
};

/** Türün adından ASCII kısa ad üretir, örneğin "Çözüm ortağı" için `cozum-ortagi`. */
export function kisaAdUret(ad: string): string {
  return ad
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (h) => HARFLER[h] ?? h)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Görünürlük politikasını tohum verideki gibi anlatır. */
export function gorunurlukAciklamasi(g: Gorunurluk): string {
  if (g.alt_seviye_sayisi === 0) return 'Ortak yalnız kendi kayıtlarını görür.';
  const parcalar = [
    { gorunur: g.ad_gorunur, metin: 'adını' },
    { gorunur: g.toplam_gorunur, metin: 'toplam hakedişini' },
    { gorunur: g.musteri_adi_gorunur, metin: 'müşteri adlarını' },
  ];
  const liste = (p: string[]) =>
    p.length < 2 ? p.join('') : `${p.slice(0, -1).join(', ')} ve ${p.at(-1) ?? ''}`;
  const acik = parcalar.filter((p) => p.gorunur).map((p) => p.metin);
  const kapali = parcalar.filter((p) => !p.gorunur).map((p) => p.metin);
  const kisiler = `${g.alt_seviye_sayisi} seviye altındaki kişilerin`;
  const cumleler = ['Ortak kendi bütün kayıtlarını görür.'];
  if (acik.length > 0) cumleler.push(`${kisiler} ${liste(acik)} görür.`);
  if (kapali.length > 0) {
    const metin = liste(kapali);
    cumleler.push(
      acik.length > 0
        ? `${metin.charAt(0).toLocaleUpperCase('tr')}${metin.slice(1)} görmez.`
        : `${kisiler} ${metin} görmez.`,
    );
  }
  return cumleler.join(' ');
}

const KATKILAR: readonly Sema<'Katki'>[] = ['tanistir', 'kapatir'];
const ODEME_BICIMLERI: readonly Sema<'OdemeBicimi'>[] = ['nakit', 'ucretsiz_kullanim', 'bordro'];

function gecersiz(mesaj: string): OrnekYanit {
  return hata(400, 'istek-gecersiz', mesaj);
}

function turIsteginiDenetle(govde: unknown): TurIstegi | OrnekYanit {
  if (!nesneMi(govde)) return gecersiz('Türün bilgilerini gönderin.');
  const ad = typeof govde.ad === 'string' ? govde.ad.trim() : '';
  if (ad.length < 2 || ad.length > 60) {
    return gecersiz('Türün adı 2 ile 60 karakter arasında olmalı.');
  }
  if (typeof govde.aciklama !== 'string' || govde.aciklama.length > 300) {
    return gecersiz('Türün açıklaması en çok 300 karakter olmalı.');
  }
  const katkilar: unknown = govde.katkilar;
  if (!Array.isArray(katkilar) || katkilar.length === 0) {
    return gecersiz('En az bir katkı seçin.');
  }
  if (!katkilar.every((k) => KATKILAR.includes(k as Sema<'Katki'>))) {
    return gecersiz('Katkı yalnız tanıştırma ya da satışı kapatma olabilir.');
  }
  if (new Set(katkilar).size !== katkilar.length) return gecersiz('Her katkıyı bir kez seçin.');
  if (!ODEME_BICIMLERI.includes(govde.odeme_bicimi as Sema<'OdemeBicimi'>)) {
    return gecersiz('Ödeme biçimi nakit, ücretsiz kullanım ya da bordro olmalı.');
  }
  if (!vergiProfilleri.some((v) => v.kod === govde.vergi_profili)) {
    return gecersiz('Seçilen vergi profili bulunamadı.');
  }
  const g = govde.gorunurluk;
  if (!nesneMi(g)) return gecersiz('Görünürlük ayarlarını gönderin.');
  const seviye = g.alt_seviye_sayisi;
  if (typeof seviye !== 'number' || !Number.isInteger(seviye) || seviye < 0 || seviye > 5) {
    return gecersiz('Görünür alt seviye sayısı 0 ile 5 arasında bir tam sayı olmalı.');
  }
  const secimler = [g.ad_gorunur, g.toplam_gorunur, g.musteri_adi_gorunur];
  if (!secimler.every((s) => typeof s === 'boolean')) {
    return gecersiz('Görünürlük seçimlerini evet ya da hayır olarak gönderin.');
  }
  const sema = govde.alan_semasi;
  if (!nesneMi(sema) || sema.type !== 'object' || !nesneMi(sema.properties)) {
    return gecersiz('Alan şeması bir nesne şeması olmalı.');
  }
  return {
    ad,
    aciklama: govde.aciklama,
    katkilar: katkilar as Sema<'Katki'>[],
    odeme_bicimi: govde.odeme_bicimi as Sema<'OdemeBicimi'>,
    vergi_profili: String(govde.vergi_profili),
    gorunurluk: {
      alt_seviye_sayisi: seviye,
      ad_gorunur: g.ad_gorunur as boolean,
      toplam_gorunur: g.toplam_gorunur as boolean,
      musteri_adi_gorunur: g.musteri_adi_gorunur as boolean,
    },
    alan_semasi: structuredClone(sema),
  };
}

export const turlerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/turler`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit({
      duzenleyebilir: b.rol === 'sahip',
      turler: kuralDurumu().turler.map((t) => turTamamla(b.proje, t)),
    } satisfies Sema<'OrtakTuruListesi'>);
  }),

  http.post(`${API}/turler`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const istek = turIsteginiDenetle(await govdeOku(request));
    if (istek instanceof HttpResponse) return istek;
    const kod = kisaAdUret(istek.ad);
    if (!kod) return gecersiz('Türün adında en az bir harf ya da rakam olmalı.');
    const d = kuralDurumu();
    // Ad denetimi projenin gördüğü türlerle yapılır: dört hazır tür ve projenin kendi türleri.
    if (d.turler.some((t) => t.kod === kod)) {
      return hata(409, 'tur-var', 'Bu adla bir tür zaten var. Başka bir ad yazın.');
    }
    const ilkSurum = {
      tur: kod,
      surum: 1,
      durum: 'taslak',
      yururluk_tarihi: null,
      aciklama: 'Yeni türün ilk taslağı.',
    } satisfies Sema<'KuralSetiOzeti'>;
    // Tür yalnız ekleyen projeye yazılır. Öteki proje bu türü görmez.
    d.eklenenTurler[b.proje].push({
      kod,
      ad: istek.ad,
      aciklama: istek.aciklama,
      katkilar: [...istek.katkilar],
      odeme_bicimi: istek.odeme_bicimi,
      alan_semasi: istek.alan_semasi,
      gecerli_kural_seti: ilkSurum,
      vergi_profili: istek.vergi_profili,
      gorunurluk_politikasi: {
        ...istek.gorunurluk,
        aciklama: gorunurlukAciklamasi(istek.gorunurluk),
      },
    });
    // İlk taslak yalnız ekleyen projede açılır. Öteki projede taslak açılmaz.
    d.kurallar.push({
      ...ilkSurum,
      proje: b.proje,
      degisiklikler: ['İlk sürüm.'],
      bloklar: [],
      son_senaryo_no: null,
    });
    const tur = d.turler.at(-1);
    if (!tur) return HATALAR.kayitYok();
    return yanit(ayrinti(b.proje, b.rol, tur) satisfies Sema<'OrtakTuruAyrintisi'>, 201);
  }),

  http.get(`${API}/turler/:tur`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const tur = kuralDurumu().turler.find((t) => t.kod === String(params.tur));
    if (!tur) return HATALAR.kayitYok();
    return yanit(ayrinti(b.proje, b.rol, tur) satisfies Sema<'OrtakTuruAyrintisi'>);
  }),
];
