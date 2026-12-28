/**
 * Bekleyen işleri sırayla sunucuya gönderir.
 *
 * - Müşterinin adayı kaydedilmeden notu, randevusu ve fotoğrafı gitmez.
 * - İnternet yoksa iş bekler. Bağlantı gelince aynı anahtarla yeniden gider, çift kayıt açılmaz.
 * - Sunucu işi reddederse iş "hata" olur. Ekran nedenini ve ne yapılacağını yazar.
 */
import { api, ApiHatasi } from '@/baglanti/api';
import {
  baglantiyiYaz,
  isDegistir,
  isSil,
  musteriYaz,
  sahaDurumu,
  abone,
  sahaBaglantisi,
} from './depo';
import { dosyaYap } from './dosyaYap';
import { fotoOku } from './fotoDepo';
import { BELIRTEC_ESKI, INTERNET_YOK } from '@/baglanti/api/istemci';
import {
  FOTO_SURESI_MS,
  formuBirlestir,
  kesinRetMi,
  kisiFarki,
  kisiyiDuzelt,
  sureDolduMu,
  sureSinyali,
  yazilmayanlar,
} from './istekler';
import type { Alanlar, SahaFotosu, SahaIsi } from './tipler';

const FOTO_ADI = 'kartvizit.jpg';
/** Fotoğraf büyüktür. Yazılar ondan önce gider. Kartın sahibi olan kişi de karttan önce açılır. */
const SIRA = {
  aday: 0,
  'aday-duzelt': 1,
  kisi: 2,
  'kisi-duzelt': 3,
  'ana-kisi': 4,
  not: 5,
  randevu: 5,
  foto: 6,
} as const;

type Sonuc = 'bitti' | 'gecici' | 'baglanti-yok' | 'oturum-yok';

/** Oturumu sunucudan yeniden okur. Depo hâlâ oturumdaki kişininse `true` döner. */
let oturumuTazele: () => Promise<boolean> = () => Promise.resolve(false);
export function oturumTazelemeyiAyarla(oku: () => Promise<boolean>): void {
  oturumuTazele = oku;
}

const baslik = (is: SahaIsi) => ({ header: { 'Idempotency-Key': is.kimlik } });

function kodu(is: SahaIsi): string {
  return sahaDurumu().musteriler[is.musteri]?.kod ?? '';
}

function dolu<T>(deger: T | undefined): T {
  if (deger === undefined) throw new ApiHatasi('bos-yanit', 'Sunucu boş yanıt verdi.', 502);
  return deger;
}

/** Sunucudaki kişi kodunu müşteriye yazar. Kartın kime ait olduğu bu kodla söylenir. */
function kisiKodunuYaz(musteri: string, kisi: string, kod: string | null): void {
  const eski = sahaDurumu().musteriler[musteri];
  if (!eski || !kod) return;
  musteriYaz(musteri, { ...eski, kisiler: { ...eski.kisiler, [kisi]: kod } });
}

async function anaKisiYap(is: SahaIsi, govde: Extract<SahaIsi['govde'], { tur: 'ana-kisi' }>) {
  const { kisi, ad, telefon, eposta } = govde;
  const eski = sahaDurumu().musteriler[is.musteri];
  const kod = eski?.kod ?? '';
  const kisi_kodu = eski?.kisiler?.[kisi];
  if (kisi_kodu === 'ana') return kod;
  const { data } = await api.POST('/crm/adaylar/{kod}/ana-kisi', {
    params: { path: { kod }, ...baslik(is) },
    body: {
      ...(kisi_kodu ? { kisi_kodu } : { kart_kimligi: kisi }),
      ...(telefon ? { telefon } : {}),
      ...(eposta ? { eposta } : {}),
    },
    ...sureSinyali(),
  });
  const { kisiler } = dolu(data);
  const eskiKod = kisiler.find((k) => !k.ana && k.ad === eski?.ad)?.kod;
  if (!eski) return kod;
  // Yeni ana kişi artık adayın kendisidir. Eski ana kişi kendi koduyla öteki kişilere katılır.
  const kodlar = { ...eski.kisiler, [kisi]: 'ana' };
  if (eski.ana && eskiKod) kodlar[eski.ana] = eskiKod;
  musteriYaz(is.musteri, { ...eski, ad, ana: kisi, kisiler: kodlar });
  return kod;
}

/** Adayın verilen alanlarını değiştirir. Boş metin alanı siler. */
async function adayiDuzelt(musteri: string, kod: string, degisen: Alanlar): Promise<void> {
  const yol = { params: { path: { kod } } };
  const { aday, form_degerleri } = dolu(
    (await api.GET('/crm/adaylar/{kod}', { ...yol, ...sureSinyali() })).data,
  );
  const alanlar = formuBirlestir(form_degerleri, degisen);
  // Düzenleme formunda satış temsilcisi yoktur. O bilgi kendi yoluyla değişir.
  delete alanlar.sahip_kodu;
  const { data } = await api.PATCH('/crm/adaylar/{kod}', {
    ...yol,
    body: { alanlar, surum: aday.surum, mukerrer_onayi: true },
    ...sureSinyali(),
  });
  const yeni = dolu(data).aday;
  const eski = sahaDurumu().musteriler[musteri];
  musteriYaz(musteri, { ...eski, tur: 'aday', kod: yeni.kod, ad: yeni.ad });
}

/**
 * Sunucu kişiyi açmadı ama düzeltmesi sırada bekliyor. Kişi düzeltilmiş bilgiyle yeniden gider.
 * Düzeltme yoksa `false` döner.
 */
function duzeltmeyleGonder({ kimlik, musteri, govde }: SahaIsi): boolean {
  if (govde.tur !== 'kisi') return false;
  for (const i of sahaDurumu().isler)
    if (i.musteri === musteri && i.govde.tur === 'kisi-duzelt' && i.govde.kisi === govde.kisi) {
      const { alanlar } = i.govde;
      isSil(i.kimlik);
      isDegistir(kimlik, { govde: { ...govde, alanlar } });
      return true;
    }
  return false;
}

async function fotoDosyasi({ foto, veri }: SahaFotosu): Promise<File> {
  if (veri) return dosyaYap(veri, FOTO_ADI);
  const kayitli = await fotoOku(foto).catch(() => {
    // Geçici hatadır. İş sırada kalır ve yeniden denenir.
    throw new ApiHatasi('foto-okunamadi', 'Fotoğraf şu an okunamadı.', 503);
  });
  if (!kayitli)
    throw new ApiHatasi('foto-yok', 'Fotoğraf bu telefonda bulunamadı. Yeniden çekin.', 410);
  return new File([kayitli], FOTO_ADI, { type: kayitli.type });
}

/** İşi gönderir ve sunucunun verdiği kodu döner. */
async function calistir(is: SahaIsi): Promise<string> {
  const { govde } = is;
  const musteri = sahaDurumu().musteriler[is.musteri];
  const kod = kodu(is);
  const kayit_turu = musteri?.tur ?? 'aday';
  switch (govde.tur) {
    case 'aday': {
      const { alanlar, mukerrer_onayi } = govde;
      const { data } = await api.POST('/crm/adaylar', {
        params: baslik(is),
        body: { alanlar, mukerrer_onayi },
        ...sureSinyali(),
      });
      const { aday } = dolu(data);
      musteriYaz(is.musteri, { ...musteri, tur: 'aday', kod: aday.kod, ad: aday.ad });
      return aday.kod;
    }
    case 'aday-duzelt':
      await adayiDuzelt(is.musteri, kod, govde.alanlar);
      return kod;
    case 'kisi-duzelt': {
      const kisi = musteri?.kisiler?.[govde.kisi];
      if (kisi === 'ana' && kayit_turu === 'aday') {
        // Kişi adayın kendisidir. Bilgisi adayın kaydındadır.
        await adayiDuzelt(is.musteri, kod, kisiFarki(govde.onceki, govde.alanlar));
      } else if (kisi && kisi !== 'ana') await kisiyiDuzelt(kisi, govde.onceki, govde.alanlar);
      else
        throw new ApiHatasi(
          'kisi-duzeltilemez',
          'Kişi ilk yazdığınız bilgiyle kaydedildi. Bilgiyi kaydın sayfasında düzeltin.',
          409,
        );
      return kisi;
    }
    case 'kisi': {
      if (kayit_turu === 'kisi' || kayit_turu === 'talep') return kod;
      const { data } = await api.POST('/crm/kayit-kisileri', {
        params: baslik(is),
        body: {
          kayit_turu,
          kayit_kodu: kod,
          alanlar: govde.alanlar,
          kart_kimligi: govde.kisi,
        },
        ...sureSinyali(),
      });
      const { kisi, yeni } = dolu(data);
      kisiKodunuYaz(is.musteri, govde.kisi, kisi.ana ? 'ana' : kisi.kod);
      const alanlar = yeni ? undefined : yazilmayanlar(govde.alanlar, kisi);
      if (alanlar) {
        const kisiSayfasi = kisi.kod ? ({ tur: 'kisi', kod: kisi.kod } as const) : null;
        const kayit = kisi.ana && kayit_turu === 'aday' ? { tur: kayit_turu, kod } : kisiSayfasi;
        isDegistir(is.kimlik, { yazilmayan: { kayit, alanlar } });
      }
      return kisi.kod ?? kod;
    }
    case 'ana-kisi':
      return anaKisiYap(is, govde);
    case 'not': {
      const { data } = await api.POST('/crm/notlar', {
        params: baslik(is),
        body: { kayit_turu, kayit_kodu: kod, metin: govde.metin },
        ...sureSinyali(),
      });
      return dolu(data).kod;
    }
    case 'randevu':
      await api.POST('/crm/adaylar/{kod}/randevu', {
        params: { path: { kod }, ...baslik(is) },
        body: govde.randevu,
        ...sureSinyali(),
      });
      return kod;
    case 'foto': {
      const { kart } = govde;
      const sahibi =
        !kart || kart.kimlik === musteri?.ana ? 'ana' : musteri?.kisiler?.[kart.kimlik];
      const { data } = await api.POST('/crm/ekler', {
        params: baslik(is),
        body: {
          kayit_turu,
          kayit_kodu: kod,
          dosya: (await fotoDosyasi(govde)) as never,
          // Sunucu kartı dosyanın adından değil bu işaretten tanır.
          kartvizit: true,
          ...(kart ? { kart_kimligi: kart.kimlik, kart_yuzu: kart.yuz } : {}),
          ...(sahibi ? { kart_kisisi: sahibi } : {}),
        },
        bodySerializer: (veri) => {
          const form = new FormData();
          for (const [ad, deger] of Object.entries<unknown>(veri))
            form.append(ad, deger instanceof Blob ? deger : String(deger));
          return form;
        },
        ...sureSinyali(FOTO_SURESI_MS),
      });
      return dolu(data).kod;
    }
  }
}

/** Sunucudaki notu siler. Not zaten yoksa iş bitmiştir. */
async function sil(kod: string): Promise<void> {
  try {
    await api.DELETE('/crm/notlar/{kod}', { params: { path: { kod } }, ...sureSinyali() });
  } catch (h) {
    if (!(h instanceof ApiHatasi) || h.durum !== 404) throw h;
  }
}

/**
 * Güvenlik belirteci eskiyse sunucu işi okumadan geri çevirir. Belirteç yenilenir ve iş aynı
 * kimlikle bir kez daha gider. Yine olmazsa iş sırada bekler.
 */
async function belirtecleCalistir(is: SahaIsi): Promise<string> {
  try {
    return await calistir(is);
  } catch (h) {
    if (!(h instanceof ApiHatasi) || h.kod !== BELIRTEC_ESKI || !(await oturumuTazele())) throw h;
    return calistir(is);
  }
}

async function gonder(is: SahaIsi): Promise<Sonuc> {
  try {
    if (!is.sonucKodu) {
      isDegistir(is.kimlik, { denendi: true });
      // Yazarken depo kapandıysa hesap değişmiştir. Önceki kişinin işi yeni oturumla gitmez.
      if (!sahaDurumu().isler.some((i) => i.kimlik === is.kimlik)) return 'bitti';
      const sonucKodu = await belirtecleCalistir(is);
      const son = sahaDurumu().isler.find((i) => i.kimlik === is.kimlik);
      if (!son?.silinecek) {
        isDegistir(is.kimlik, { durum: 'bitti', sonucKodu });
        return 'bitti';
      }
      isDegistir(is.kimlik, { sonucKodu });
      await sil(sonucKodu);
    } else if (is.silinecek) await sil(is.sonucKodu);
    isSil(is.kimlik);
    return 'bitti';
  } catch (h) {
    if (sureDolduMu(h)) return 'gecici';
    if (!(h instanceof ApiHatasi) || h.kod === INTERNET_YOK) return 'baglanti-yok';
    if (h.durum === 401) return 'oturum-yok';
    if (!kesinRetMi(h)) return 'gecici';
    // 403 eski isteğin yapılıp yapılmadığını söylemez. Düzeltme o zaman ayrı durur.
    if (h.durum !== 403 && duzeltmeyleGonder(is)) return 'bitti';
    isDegistir(is.kimlik, {
      durum: 'hata',
      silinecek: false,
      hata: { durum: h.durum, kod: h.kod, mesaj: h.mesaj },
    });
    return 'bitti';
  }
}

/** Sıradaki iş. Adayı kaydedilmemiş müşterinin öteki işleri bekler. */
function siradaki(atlanan: ReadonlySet<string>): SahaIsi | undefined {
  const { isler, musteriler } = sahaDurumu();
  return isler
    .filter((i) => i.durum === 'bekliyor' && !atlanan.has(i.musteri))
    .filter((i) => i.govde.tur === 'aday' || musteriler[i.musteri]?.kod)
    .map((is, sira) => ({ is, sira }))
    .sort((x, y) => SIRA[x.is.govde.tur] - SIRA[y.is.govde.tur] || x.sira - y.sira)[0]?.is;
}

let calisan: Promise<void> | null = null;

async function dongu(): Promise<void> {
  const atlanan = new Set<string>();
  for (let is = siradaki(atlanan); is; is = siradaki(atlanan)) {
    if (!navigator.onLine) return baglantiyiYaz('yok');
    const sonuc = await gonder(is);
    if (sonuc === 'baglanti-yok') return baglantiyiYaz('yok');
    if (sonuc === 'oturum-yok') {
      baglantiyiYaz('oturum-yok');
      // Oturum gerçekten kapandıysa giriş sayfası açılır. İş aynı kişiyi bekler.
      await oturumuTazele();
      return;
    }
    if (sonuc === 'gecici') atlanan.add(is.musteri);
    else baglantiyiYaz('var');
  }
  baglantiyiYaz(atlanan.size > 0 ? 'sunucu-yok' : 'var');
}

/** Bekleyen işleri gönderir. Gönderim sürüyorsa yeni iş o turda gider. */
export function isleriGonder(): Promise<void> {
  calisan ??= dongu().finally(() => {
    calisan = null;
  });
  return calisan;
}

/** Hata veren işi yeniden sıraya koyar. */
export function yenidenGonder(kimlik: string): void {
  isDegistir(kimlik, { durum: 'bekliyor', hata: undefined });
  void isleriGonder();
}

/** İşin sonucunu bekler. Bağlantı yoksa ya da süre dolarsa `bekliyor` döner, iş sırada kalır. */
export function isSonucu(kimlik: string, sureMs: number): Promise<SahaIsi | 'bekliyor'> {
  return new Promise((coz) => {
    let bitir: (sonuc: SahaIsi | 'bekliyor') => void = () => undefined;
    const bak = () => {
      const is = sahaDurumu().isler.find((i) => i.kimlik === kimlik);
      if (is && is.durum !== 'bekliyor') bitir(is);
    };
    const birak = abone(bak);
    const zaman = setTimeout(() => bitir('bekliyor'), sureMs);
    bitir = (sonuc) => {
      clearTimeout(zaman);
      birak();
      coz(sonuc);
    };
    void isleriGonder().then(() => {
      bak();
      if (sahaBaglantisi() !== 'var') bitir('bekliyor');
    });
    bak();
  });
}
