import { ApiHatasi } from '../../api/istemci';
import { frappeAyari } from '../../frappe/ayar';
import { BelirtecAgHatasi, belirteciIptalEt, koduTakasEt } from '../../frappe/belirtec';
import { profil } from '../../frappe/istemci';
import { oturumuYayinla } from '../../frappe/oturumBilgisi';
import {
  donusAdresiniAl,
  donusAdresiniKaydet,
  GIRIS_YOLU,
  guvenliDonusAdresi,
  oturumGorulduIsaretle,
} from '../donusAdresi';
import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import { OTURUM_HATA_KODLARI, OturumHatasi, type Oturum, type OturumPortu } from '../port';
import { tarayiciKonumu, type KonumPortu } from './ortak';
import { kodOzeti, rastgeleMetin } from './pkce';

/**
 * Frappe OAuth uyarlayıcısı.
 *
 * Ekran başka bir alan adında durur. Bu yüzden Frappe'nin oturum çerezi kullanılamaz.
 * Kullanıcı parolasını yalnız Frappe'nin giriş sayfasında yazar. Bu uygulama parolayı görmez.
 * Akış Authorization Code + PKCE akışıdır. İstemci açıktır, gizli anahtarı yoktur.
 */
const ISTEK_ANAHTARI = 'sp-frappe-istek';

type Bekleyen = { durum: string; dogrulayici: string; donus: string };

const hata = (kod: string, mesaj: string, durum: number | null = null) =>
  new OturumHatasi(kod, mesaj, durum);
const dogrulanamadi = () =>
  hata(GIRIS_HATA_KODLARI.kimlikDogrulanamadi, 'Giriş doğrulanamadı. Yeniden giriş yapın.');
const baglantiYok = () =>
  hata(
    OTURUM_HATA_KODLARI.baglantiYok,
    'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.',
  );

function bekleyeniAl(): Bekleyen | null {
  const ham = window.sessionStorage.getItem(ISTEK_ANAHTARI);
  window.sessionStorage.removeItem(ISTEK_ANAHTARI);
  try {
    const b = JSON.parse(ham ?? 'null') as Partial<Bekleyen> | null;
    return b &&
      typeof b.durum === 'string' &&
      typeof b.dogrulayici === 'string' &&
      typeof b.donus === 'string'
      ? { durum: b.durum, dogrulayici: b.dogrulayici, donus: b.donus }
      : null;
  } catch {
    return null;
  }
}

/** Frappe rolünden uygulama rolü. CRM rolü olmayan hesap uygulamayı kullanamaz. */
export function profiliCevir(profil: unknown): Oturum | null {
  const p = (typeof profil === 'object' && profil !== null ? profil : {}) as Record<
    string,
    unknown
  >;
  const roller = Array.isArray(p.roles) ? p.roles : [];
  const eposta = typeof p.email === 'string' ? p.email : '';
  if (!eposta) return null;
  const yonetici = roller.includes('System Manager') || roller.includes('Sales Manager');
  if (!yonetici && !roller.includes('Sales User')) return null;
  const rol = yonetici ? 'sahip' : 'operasyon';
  return {
    kullanici: { ad: typeof p.name === 'string' && p.name ? p.name : eposta, eposta },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: null,
    proje: 'segika',
  };
}

/** Belirtecin sahibini okur. Hesabın izni yoksa `null` döner. */
export type OturumOkuyucu = () => Promise<Oturum | null>;

const frappeProfili: OturumOkuyucu = async () => profiliCevir(await profil());

export function frappeOAuthUyarlayicisi(
  konum: KonumPortu = tarayiciKonumu,
  oturumOku: OturumOkuyucu = frappeProfili,
): OturumPortu {
  const { adres, istemciKimligi } = frappeAyari();
  const donusAdresi = () => `${new URL(konum.adres()).origin}${GIRIS_YOLU}`;
  let donusHatasi: unknown = null;

  async function donusuTamamla(): Promise<void> {
    const simdi = new URL(konum.adres());
    const p = simdi.searchParams;
    if (simdi.pathname !== GIRIS_YOLU || !(p.has('code') || p.has('error'))) return;
    const bekleyen = bekleyeniAl();
    // Kod tek kullanımlıktır ve adresten hemen silinir.
    konum.adresiDegistir(GIRIS_YOLU);
    const kod = p.get('code');
    if (!bekleyen || !kod || p.get('state') !== bekleyen.durum) throw dogrulanamadi();
    try {
      if (!(await koduTakasEt(kod, bekleyen.dogrulayici, donusAdresi()))) throw dogrulanamadi();
    } catch (h) {
      throw h instanceof BelirtecAgHatasi ? baglantiYok() : h;
    }
    // Yönlendirici adres değişimini görür ve kullanıcıyı kaldığı sayfaya götürür.
    konum.adresiDegistir(guvenliDonusAdresi(bekleyen.donus) ?? '/');
  }

  return {
    async mevcutOturum() {
      if (donusHatasi) throw donusHatasi;
      try {
        await donusuTamamla();
      } catch (h) {
        donusHatasi = h;
        throw h;
      }
      let oturum: Oturum | null;
      try {
        oturum = await oturumOku();
      } catch (h) {
        oturumuYayinla(null);
        if (!(h instanceof ApiHatasi)) throw h;
        if (h.durum === 401) {
          const simdi = new URL(konum.adres());
          donusAdresiniKaydet(`${simdi.pathname}${simdi.search}${simdi.hash}`);
          return null;
        }
        if (h.kod === 'baglanti-yok') throw baglantiYok();
        throw hata(OTURUM_HATA_KODLARI.sunucuHatasi, h.mesaj, h.durum);
      }
      oturumuYayinla(oturum);
      if (!oturum) {
        await belirteciIptalEt();
        donusHatasi = hata(
          GIRIS_HATA_KODLARI.hesapYok,
          'Bu hesabın CRM izni yok. Yöneticinize yazın.',
          403,
        );
        throw donusHatasi;
      }
      oturumGorulduIsaretle();
      return oturum;
    },

    async girisYap() {
      if (!adres || !istemciKimligi) {
        throw hata(OTURUM_HATA_KODLARI.hazirDegil, 'Giriş henüz hazır değil.');
      }
      donusHatasi = null;
      const simdi = new URL(konum.adres());
      const bekleyen: Bekleyen = {
        durum: rastgeleMetin(),
        dogrulayici: rastgeleMetin(48),
        donus: donusAdresiniAl() ?? `${simdi.pathname}${simdi.search}${simdi.hash}`,
      };
      window.sessionStorage.setItem(ISTEK_ANAHTARI, JSON.stringify(bekleyen));
      const yetki = new URL(`${adres}/api/method/frappe.integrations.oauth2.authorize`);
      yetki.search = new URLSearchParams({
        client_id: istemciKimligi,
        redirect_uri: donusAdresi(),
        response_type: 'code',
        scope: 'all openid',
        code_challenge: await kodOzeti(bekleyen.dogrulayici),
        code_challenge_method: 'S256',
        state: bekleyen.durum,
      })
        .toString()
        // Frappe'nin OAuth kitaplığı boşluğu yalnız %20 olarak okur.
        .replace(/\+/g, '%20');
      konum.git(yetki.href);
      // Tarayıcı sayfadan ayrılır. Bu söz hiç tamamlanmaz.
      return new Promise<Oturum>(() => undefined);
    },

    async cikisYap() {
      donusHatasi = null;
      oturumuYayinla(null);
      await belirteciIptalEt();
    },

    // İstekler çerez taşımaz. Bu yüzden CSRF belirteci gerekmez.
    csrfBelirteci: () => null,
  };
}
