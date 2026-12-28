import { API_KOKU, ApiHatasi } from '../../api/istemci';
import { frappeAyari } from '../../frappe/ayar';
import {
  BelirtecAgHatasi,
  belirteciIptalEt,
  belirteciSil,
  yenilemeZinciri,
  koduTakasEt,
} from '../../frappe/belirtec';
import { profil } from '../../frappe/istemci';
import { oturumuYayinla } from '../../frappe/oturumBilgisi';
import { salesPartnerGetirici } from '../../frappe/salesPartner';
import {
  donusAdresiniAl,
  donusAdresiniKaydet,
  GIRIS_YOLU,
  guvenliDonusAdresi,
  oturumGorulduIsaretle,
} from '../donusAdresi';
import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import {
  OTURUM_HATA_KODLARI,
  OturumHatasi,
  type CikisDurumu,
  type Oturum,
  type OturumPortu,
} from '../port';
import { cikisIzi } from './cikisIzi';
import { sunucuHatasi, tarayiciKonumu, type KonumPortu } from './ortak';
import { kodOzeti, rastgeleMetin } from './pkce';

/**
 * Frappe OAuth uyarlayıcısı.
 *
 * Ekran başka bir alan adında durur. Bu yüzden Frappe'nin oturum çerezi kullanılamaz.
 * Kullanıcı parolasını yalnız Frappe'nin giriş sayfasında yazar. Bu uygulama parolayı görmez.
 * Akış Authorization Code + PKCE akışıdır. İstemci açıktır, gizli anahtarı yoktur.
 */
const ISTEK_ANAHTARI = 'sp-frappe-istek';
/** Çıkış isteği bu sürede bitmezse kişi beklemez, yeniden dener. */
const CIKIS_SURESI_MS = 15_000;
/** Sayfadan ayrılmadan önce sunucuya bakılan en uzun süre. */
const DENEME_SURESI_MS = 8_000;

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

const sonucBelirsiz = () =>
  hata(OTURUM_HATA_KODLARI.sonucBelirsiz, 'Sunucudan yanıt gelmedi. Çıkış bitmemiş olabilir.');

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
  /** Sunucuda Sales Partner Core varsa çıkış sunucudaki tarayıcı oturumunu da kapatır. */
  sunucudanCik = false,
): OturumPortu {
  const { adres, istemciKimligi } = frappeAyari();
  const donusAdresi = () => `${new URL(konum.adres()).origin}${GIRIS_YOLU}`;
  let donusHatasi: unknown = null;
  /** Çıkan kişinin e-postası. Öteki sekmeler aynı kişiyse onlar da çıkar. */
  let kisi: string | null = null;
  let bilet: string | null = null;
  /** Sayfa çıkış adresine gidiyor. O sırada giriş ekranı çizilmez. */
  let ayriliyor = false;
  /** Çıkış isteği sürüyor. O sırada gelen oturum yanıtı çıkışın izini silmez. */
  let cikiliyor = false;
  /** Kişi bu sayfada az önce giriş yaptı. */
  let yeniGiris = false;
  let cikisDurumu: CikisDurumu | null = null;
  const kanal =
    sunucudanCik && typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel('sp-cikis')
      : null;

  /** Çıkışın ikinci adımı. Tarayıcı çerezi yalnız üst düzey bir gezinmede gönderir. */
  function sunucuyaGit(): void {
    ayriliyor = true;
    if (!cikisIzi.varMi()) cikisIzi.koy();
    // Geri tuşu bu sayfayı bellekten açarsa önceki kişinin ekranı görünmesin.
    window.addEventListener('pageshow', (olay) => {
      if (olay.persisted) window.location.reload();
    });
    const hedef = new URL(`${adres}/api/method/sales_partner_core.cikis.tamamla`);
    hedef.search = new URLSearchParams({
      istemci: istemciKimligi,
      donus: donusAdresi(),
      ...(bilet ? { bilet } : {}),
    }).toString();
    bilet = null;
    konum.git(hedef.href);
  }

  /** Sunucudan dönen sonucu okur. Kişinin başlatmadığı bir çıkışın sonucu yok sayılır. */
  function cikisDonusunuOku(): void {
    const simdi = new URL(konum.adres());
    if (simdi.pathname !== GIRIS_YOLU) return;
    const sonuc = simdi.searchParams.get('cikis');
    // Bilet adreste kalmaz.
    if (sonuc) konum.adresiDegistir(GIRIS_YOLU);
    if (!cikisIzi.varMi()) return;
    if (sonuc === 'tamam') {
      cikisIzi.sil();
      cikisDurumu = 'tamam';
      return;
    }
    if (sonuc !== 'baska-hesap' && sonuc !== 'yarim') return;
    const bolum = new URLSearchParams(simdi.hash.slice(1));
    const acik = bolum.get('hesap');
    const onaylanan = cikisIzi.onayiAl();
    const { kendi, durum } = cikisIzi.oku();
    bilet = bolum.get('bilet');
    // Kişi bu hesaptan çıkmayı zaten onayladı. Onay başka bir hesaba geçmez.
    if (sonuc === 'yarim' && bilet && acik && onaylanan === acik) {
      sunucuyaGit();
      return;
    }
    // Durum izde durur. Sayfa yenilense de başka sekmede açılsa da kişiye aynı soru sorulur.
    const iz = { ...(kendi ? { kendi } : {}), ...(acik ? { acik } : {}) };
    if (acik && acik === kendi) cikisIzi.koy(iz);
    else {
      const kendiKapandi = sonuc === 'baska-hesap' || durum === 'baska-hesap' || (kendi && acik);
      cikisIzi.koy({ ...iz, durum: kendiKapandi ? 'baska-hesap' : 'acik-hesap' });
    }
  }

  /** Sunucu yanıt veriyor mu? Vermiyorsa kişi hata sayfasına düşmez, giriş ekranında kalır. */
  async function sunucuyuDene(): Promise<void> {
    if (!navigator.onLine) throw baglantiYok();
    let yanit: Response;
    try {
      yanit = await fetch(`${adres}/api/method/ping`, {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(DENEME_SURESI_MS),
      });
    } catch {
      throw baglantiYok();
    }
    if (yanit.status >= 500) throw sunucuHatasi(yanit.status);
  }

  if (sunucudanCik) cikisDonusunuOku();
  kanal?.addEventListener('message', (olay: MessageEvent<unknown>) => {
    if (!kisi || olay.data !== kisi) return;
    kisi = null;
    oturumuYayinla(null);
    void belirteciIptalEt().then(() => konum.git(GIRIS_YOLU));
  });

  /**
   * Çıkış isteği. Süre bütün işi kapsar: önce belirteç yenilenecekse o bekleme de sayılır.
   * Süre dolunca istek bırakılır. Ortak yenileme sürer, onu bekleyen başka istekler olabilir.
   */
  async function cikisIste(): Promise<Response> {
    const denetci = new AbortController();
    let sayac: ReturnType<typeof setTimeout> | undefined;
    const istek = salesPartnerGetirici(
      new Request(`${window.location.origin}${API_KOKU}/oturum/cikis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eski_yenilemeler: yenilemeZinciri() }),
        signal: denetci.signal,
      }),
    );
    const sure = new Promise<never>((_, reddet) => {
      sayac = setTimeout(() => {
        denetci.abort();
        reddet(sonucBelirsiz());
      }, CIKIS_SURESI_MS);
    });
    try {
      return await Promise.race([istek, sure]);
    } finally {
      clearTimeout(sayac);
    }
  }

  /**
   * Belirteçleri iptal ettirir ve bileti alır. Sunucuya ulaşılamazsa hiçbir şey silinmez.
   * Sunucu eskiyse ve çıkış ucu yoksa `false` döner.
   */
  async function biletAl(): Promise<boolean> {
    // Tarayıcı internetin olmadığını biliyorsa istek hiç gitmez. Hesabın açık kaldığı kesindir.
    if (!navigator.onLine) throw baglantiYok();
    // İz istekten önce yazılır. Yanıt yolda kaybolursa çıkışın yarım kaldığı yine bilinir.
    cikisIzi.sil();
    cikisIzi.koy();
    let yanit: Response;
    try {
      yanit = await cikisIste();
    } catch (h) {
      // Belirteç önceden ölmüşse sunucu oturumu yine açık olabilir. Çıkış o oturum için sürer.
      if (h instanceof ApiHatasi && h.kod === 'baglanti-yok') {
        cikisIzi.sil();
        throw baglantiYok();
      }
      if (!(h instanceof ApiHatasi && h.durum === 401)) throw sonucBelirsiz();
      yanit = new Response(null, { status: 401 });
    }
    // Sunucu daha eski olabilir. O zaman yalnız belirteç iptal edilir ve ekran bunu olduğu gibi yazar.
    if (yanit.status === 404) {
      cikisIzi.sil();
      await belirteciIptalEt();
      return false;
    }
    if (yanit.status === 504) throw sonucBelirsiz();
    if (yanit.status !== 401) {
      const govde: unknown = await yanit.json().catch(() => null);
      const { bilet: gelen, hesap } = (govde ?? {}) as { bilet?: unknown; hesap?: unknown };
      if (!yanit.ok || typeof gelen !== 'string') {
        // Sunucu bozulmadan önce belirteci kapatmış olabilir. İz kalır, sıradaki başarılı okuma onu siler.
        if (yanit.status < 500) cikisIzi.sil();
        throw sunucuHatasi(yanit.status);
      }
      bilet = gelen;
      if (typeof hesap === 'string') cikisIzi.koy({ kendi: hesap });
    }
    belirteciSil();
    return true;
  }

  /** Sunucuda çıkış ucu yok, oturum açık kaldı. Uyarı kişi yeniden girene kadar her sekmede durur. */
  function sunucudaAcikKaldi(): void {
    cikisIzi.koy({ durum: 'sunucuda-acik' });
    cikisDurumu = 'sunucuda-acik';
  }

  async function sunucudaBaslat(): Promise<void> {
    if (await biletAl()) ayriliyor = true;
    else sunucudaAcikKaldi();
  }

  /** İzni olmayan hesabın belirtecini kapatır. Kişi düğmeye basınca hesaptan hemen çıksın diye bileti de alır. */
  async function izinsizHesabiBirak(): Promise<void> {
    try {
      if (!(await biletAl())) {
        sunucudaAcikKaldi();
        return;
      }
    } catch {
      await belirteciIptalEt();
    }
    cikisIzi.koy({ ...cikisIzi.oku(), durum: 'izinsiz-hesap' });
    cikisDurumu = 'izinsiz-hesap';
  }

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
    yeniGiris = true;
    // Yönlendirici adres değişimini görür ve kullanıcıyı kaldığı sayfaya götürür.
    konum.adresiDegistir(guvenliDonusAdresi(bekleyen.donus) ?? '/');
  }

  return {
    async mevcutOturum() {
      if (ayriliyor) return new Promise<Oturum | null>(() => undefined);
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
        // Sunucuda izni olmayan bir hesap açık. Kişi ondan çıkamazsa kendi hesabıyla da giremez.
        if (sunucudanCik) await izinsizHesabiBirak();
        else await belirteciIptalEt();
        donusHatasi = hata(
          GIRIS_HATA_KODLARI.hesapYok,
          'Bu hesabın CRM izni yok. Yöneticinize yazın.',
          403,
        );
        throw donusHatasi;
      }
      oturumGorulduIsaretle();
      kisi = oturum.kullanici.eposta;
      // Başka sekmede açık kalan ekran, bu tarayıcıda yarım kalan çıkışın bilgisini silmez.
      if (!cikiliyor && (yeniGiris || Object.keys(cikisIzi.oku()).length === 0)) cikisIzi.sil();
      yeniGiris = false;
      cikisDurumu = null;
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
      cikisDurumu = null;
      cikiliyor = true;
      try {
        if (sunucudanCik) await sunucudaBaslat();
        else await belirteciIptalEt();
      } finally {
        cikiliyor = false;
      }
      oturumuYayinla(null);
      kanal?.postMessage(kisi);
      kisi = null;
    },

    async cikistanSonra() {
      if (!ayriliyor) return;
      sunucuyaGit();
      await new Promise<void>(() => undefined);
    },

    // İz durduğu sürece çıkışın bittiği bilinmez. Başka sekme bitirirse iz silinir.
    cikisDurumu: () =>
      cikisDurumu ?? (sunucudanCik && cikisIzi.varMi() ? (cikisIzi.oku().durum ?? 'yarim') : null),

    async cikisiTamamla() {
      // Kişi ekranda gördüğü hesabı onayladı. Hesap beklerken değişirse onay ona geçmez.
      const { kendi, acik, durum } = cikisIzi.oku();
      const onaylanan = durum === 'baska-hesap' || durum === 'acik-hesap' ? acik : kendi;
      await sunucuyuDene();
      // Bilet yoksa ya da süresi dolduysa sunucu yeni bilet verir. Hesap aynıysa kişi ikinci kez basmaz.
      if (onaylanan) cikisIzi.onayla(onaylanan);
      sunucuyaGit();
    },

    // İstekler çerez taşımaz. Bu yüzden CSRF belirteci gerekmez.
    csrfBelirteci: () => null,
  };
}
