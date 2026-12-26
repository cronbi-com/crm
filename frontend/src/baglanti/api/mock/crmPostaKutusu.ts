/**
 * Şirket posta kutusu: kullanıcının kendi kutusu ve projenin ortak kutusu.
 *
 * Örnek API sunucu gibi davranır:
 * - Kullanıcı sunucu adı yazmaz. İzin, adresin alan adından ve yöneticinin listesinden gelir.
 * - Parola denenmeden hiçbir şey yazılmaz. Parola saklanmaz ve yanıtta dönmez.
 * - Ortak kutuyu yalnız ayarları yönetebilen kullanıcı görür ve bağlar.
 *
 * Gerçek kutuya bağlanılmaz. `YANLIS_PAROLA` dışındaki her parola kabul edilir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import { crmDeposu, denetimYaz, izinler, kullaniciKimligi } from './crm';
import { postaListesiniCoz } from './crmPostaSunucusu';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam, type OrnekYanit } from './yardimci';

type Tur = Sema<'CrmPostaKutusuTuru'>;

export interface PostaKutusuKaydi {
  tur: Tur;
  /** Kişisel kutunun sahibi. Ortak kutuda boştur, o kutu projeye aittir. */
  kullanici: string;
  adres: string;
  /** `parola`: kutu parolayı artık kabul etmiyor. */
  hata: 'parola' | null;
  son_esitleme: string;
}

/** Örnek kutunun geri çevirdiği parola. Ekran hatayı bununla gösterir. */
export const YANLIS_PAROLA = 'yanlis-parola';
const DENEME_SINIRI = 5;
const ADRES = /^[^@\s"'<>(),:;\\[\]]{1,64}@([^@\s]+)$/;
const KURULMADI = 'Yöneticiniz şirket e-postasını henüz kurmadı.';
const YONETICI_KURMADI = 'Önce posta sunucunuzu “E-posta ayarları” ekranında yazın.';
const PAROLA_DEGISTI =
  'Posta kutusu parolayı kabul etmiyor. Yeni parolanızı yazın ve kutuyu yeniden bağlayın.';

const turOku = (deger: unknown): Tur | null =>
  deger === 'kisisel' || deger === 'ortak' ? deger : null;
const alanAdlari = () => postaListesiniCoz(crmDeposu().eposta.alanlar.posta_sunuculari).esleme;
const sahibi = (b: Baglam, tur: Tur) => (tur === 'ortak' ? '' : kullaniciKimligi(b));

function kayitBul(b: Baglam, tur: Tur): PostaKutusuKaydi | undefined {
  return crmDeposu().postaKutulari.find((x) => x.tur === tur && x.kullanici === sahibi(b, tur));
}

/** Örnek saat. Her okuma saati bir dakika ilerletir. Ekran işin bittiğini böyle anlar. */
function sonrakiZaman(onceki?: string): string {
  const dakika = onceki ? Number(onceki.slice(14, 16)) + 1 : 30;
  return `${meta.bugun}T10:${String(dakika % 60).padStart(2, '0')}:00+03:00`;
}

function satir(b: Baglam, tur: Tur): Sema<'CrmPostaKutusu'> {
  const kayit = kayitBul(b, tur);
  const adlar = alanAdlari();
  const eposta = b.oturum.kullanici.eposta.toLowerCase();
  const onerilen = tur === 'kisisel' && adlar.has(ADRES.exec(eposta)?.[1] ?? '') ? eposta : null;
  const bos = {
    tur,
    adres: null,
    onerilen_adres: onerilen,
    son_esitleme: null,
    esitleme_cumlesi: null,
  };
  if (!kayit) {
    if (adlar.size > 0) return { ...bos, durum: 'bagli-degil', cumle: 'Bağlı posta kutusu yok.' };
    const cumle = izinler(b).ayar_yonetebilir ? YONETICI_KURMADI : KURULMADI;
    return { ...bos, durum: 'kurulmadi', cumle };
  }
  const saat = kayit.son_esitleme.slice(11, 16).replace(':', '.');
  return {
    ...bos,
    durum: kayit.hata ? 'hata' : 'bagli',
    cumle: kayit.hata ? PAROLA_DEGISTI : 'Müşteri yanıtları kaydın geçmişine yazılır.',
    adres: kayit.adres,
    son_esitleme: kayit.son_esitleme,
    esitleme_cumlesi: `Son eşitleme ${haftaGunluTarih(kayit.son_esitleme.slice(0, 10))} günü saat ${saat} idi.`,
  };
}

const alanHatasi = (mesaj: string) => hata(400, 'alan-gecersiz', mesaj);

/** Türü ve yetkiyi denetler. Ortak kutuyu yalnız ayarları yönetebilen kullanıcı açar. */
function istegiCoz(turAdi: unknown): { b: Baglam; tur: Tur } | OrnekYanit {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  const tur = turOku(turAdi);
  if (tur === null) return HATALAR.kayitYok();
  if (tur === 'ortak' && !izinler(b).ayar_yonetebilir)
    return hata(403, 'yetki-yok', 'Bu işlem için yetkiniz yok.');
  return { b, tur };
}

async function kutuyuBagla(request: Request, b: Baglam, tur: Tur) {
  const depo = crmDeposu();
  const ham: unknown = await request.json().catch(() => null);
  const govde = (typeof ham === 'object' && ham !== null ? ham : {}) as Record<string, unknown>;
  const parola = typeof govde.parola === 'string' ? govde.parola : '';
  if (!parola) return alanHatasi('Parolanızı yazın.');
  const adres = typeof govde.adres === 'string' ? govde.adres.trim().toLowerCase() : '';
  const alan = ADRES.exec(adres)?.[1];
  if (!alan) return alanHatasi('Geçerli bir e-posta adresi yazın.');
  const adlar = alanAdlari();
  if (adlar.size === 0) return hata(409, 'baglanti-kurulmadi', KURULMADI);
  if (!adlar.has(alan))
    return alanHatasi(`“${alan}” adresleri bağlanamaz. Yöneticiniz bu alan adına izin vermedi.`);
  const eski = kayitBul(b, tur);
  if (depo.postaKutulari.some((x) => x !== eski && x.adres === adres))
    return hata(
      409,
      'adres-kullaniliyor',
      'Bu adres başka bir e-posta hesabında kayıtlı. Yöneticinize haber verin.',
    );
  const kisi = kullaniciKimligi(b);
  const deneme = (depo.postaDenemeleri.get(kisi) ?? 0) + 1;
  depo.postaDenemeleri.set(kisi, deneme);
  if (deneme > DENEME_SINIRI)
    return hata(429, 'cok-deneme', 'Çok fazla deneme yaptınız. 10 dakika sonra yeniden deneyin.');
  if (parola === YANLIS_PAROLA)
    return hata(
      400,
      'giris-reddedildi',
      'Adres ya da parola yanlış. İkisini denetleyin ve yeniden deneyin.',
    );
  if (eski) depo.postaKutulari.splice(depo.postaKutulari.indexOf(eski), 1);
  depo.postaKutulari.push({
    tur,
    kullanici: sahibi(b, tur),
    adres,
    hata: null,
    son_esitleme: sonrakiZaman(),
  });
  denetimYaz(b, 'ayar', denetimCumlesi(tur, adres, 'bağladı'));
  return yanit(satir(b, tur));
}

const denetimCumlesi = (tur: Tur, adres: string, is: string) =>
  tur === 'ortak' ? `“${adres}” ortak posta kutusunu ${is}.` : `şirket posta kutusunu ${is}.`;

export const crmPostaKutusuIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/posta-kutusu`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const turler: Tur[] = izinler(b).ayar_yonetebilir ? ['kisisel', 'ortak'] : ['kisisel'];
    return yanit({
      kutular: turler.map((tur) => satir(b, tur)),
      alan_adlari: [...alanAdlari().keys()].sort(),
    } satisfies Sema<'CrmPostaKutulari'>);
  }),

  http.post(`${API}/crm/posta-kutusu/:tur`, ({ params, request }) => {
    const istek = istegiCoz(params.tur);
    return istek instanceof HttpResponse ? istek : kutuyuBagla(request, istek.b, istek.tur);
  }),

  http.delete(`${API}/crm/posta-kutusu/:tur`, ({ params }) => {
    const istek = istegiCoz(params.tur);
    if (istek instanceof HttpResponse) return istek;
    const { b, tur } = istek;
    const { postaKutulari } = crmDeposu();
    const kayit = kayitBul(b, tur);
    if (kayit) {
      postaKutulari.splice(postaKutulari.indexOf(kayit), 1);
      denetimYaz(b, 'ayar', denetimCumlesi(tur, kayit.adres, 'kaldırdı'));
    }
    return yanit(satir(b, tur));
  }),

  http.post(`${API}/crm/posta-kutusu/:tur/esitle`, ({ params }) => {
    const istek = istegiCoz(params.tur);
    if (istek instanceof HttpResponse) return istek;
    const kayit = kayitBul(istek.b, istek.tur);
    if (!kayit) return hata(409, 'baglanti-yok', 'Bağlı posta kutusu yok. Önce kutunuzu bağlayın.');
    if (kayit.hata) return hata(409, 'baglanti-hatali', PAROLA_DEGISTI);
    // Gerçek sunucu işi sıraya koyar ve hemen döner. Örnek API kutuyu hemen okumuş sayar.
    const once = satir(istek.b, istek.tur);
    kayit.son_esitleme = sonrakiZaman(kayit.son_esitleme);
    return yanit(once, 202);
  }),
];
