import { ApiHatasi } from '../api/istemci';
import { crmDeposu } from '../api/mock/crm';
import type { Sema } from '../api/mock/tipler';
import { frappeAyari } from './ayar';
import { belgeAdi, DOCTYPE, GORUSME_BASLIKLARI, htmlYap } from './esleme';
import { cagir, ekle } from './istemci';
import { frappeOturumu } from './oturumBilgisi';

/**
 * Müşteriye e-posta.
 *
 * Metni ve önizlemeyi yerel motor hazırlar. E-postayı Frappe kendi hesabıyla (Mailgun) gönderir.
 * Posta hesabının parolası yalnız Frappe'de durur. Bu uygulama onu bilmez.
 */

/** Frappe'deki e-posta hesabının adı. */
const HESAP = 'Segika';

/**
 * E-posta taslakları bu tarayıcıda durur. Hazır Frappe CRM sitesinde taslak tablosu yoktur.
 * Anahtar kullanıcının adresini taşır. Aynı tarayıcıdaki başka kullanıcı bu taslağı görmez.
 */
const TASLAK_ANAHTARI = 'sp-eposta-taslaklari';
type Taslaklar = ReturnType<typeof crmDeposu>['eposta']['taslaklar'];
function taslaklariOku(): Taslaklar {
  try {
    const deger: unknown = JSON.parse(localStorage.getItem(TASLAK_ANAHTARI) ?? '{}');
    return typeof deger === 'object' && deger !== null ? (deger as Taslaklar) : {};
  } catch {
    return {};
  }
}
export function taslaklariYaz(taslaklar: Taslaklar): void {
  try {
    localStorage.setItem(TASLAK_ANAHTARI, JSON.stringify(taslaklar));
  } catch {
    throw new ApiHatasi('taslak-yazilamadi', 'Bu tarayıcı yazdıklarınızı saklayamıyor.', 409);
  }
}

/** Yerel motorun gönderen bilgisi. Örnek ayarların yerini alır. */
export function epostaAyarla(): void {
  const { gonderenAdresi } = frappeAyari();
  const ad = frappeOturumu()?.kullanici.ad;
  crmDeposu().eposta = {
    alanlar: {
      gonderim_yolu: 'frappe-hesabi',
      eposta_hesabi: gonderenAdresi ? HESAP : '',
      // Alıcı, gönderen kişinin adını ve ortak adresi görür.
      gonderen_adi: ad ?? HESAP,
      gonderen_adresi: gonderenAdresi,
      // Yanıt her zaman e-postayı gönderen kişiye döner.
      gonderen_kisi: 'kullanici',
    },
    apiAnahtariVar: false,
    webhookAnahtariVar: false,
    surum: '1',
    gonderimler: [],
    imzalar: {},
    taslaklar: taslaklariOku(),
  };
}

/** Frappe iletiyi kendi sayfa kalıbına koyar. Bu yüzden yalnız gövdenin içi gönderilir. */
export const govdeIci = (html: string): string =>
  new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

/** Bu sekmede gönderilen istekler. Aynı istek ikinci kez e-posta göndermez. */
const gonderilenler = new Map<string, Sema<'CrmEpostaGonderimi'>>();
export const oncekiGonderim = (anahtar: string | null) =>
  anahtar ? gonderilenler.get(anahtar) : undefined;

/** Sonucu öğrenilemeyen e-postalar. Aynı içerik bu sekmede yeniden gönderilmez. */
const belirsizler = new Set<string>();
const sonucBelirsiz = () =>
  new ApiHatasi(
    'sonuc-belirsiz',
    'Bağlantı gönderim sırasında koptu. E-posta gitmiş olabilir. İkinci kez gitmesin diye bu e-postayı yeniden göndermiyoruz. Alıcıya ulaşıp ulaşmadığını sorun.',
    409,
  );
/** Sunucu hatasında Frappe isteği işlemiş olabilir. `baglanti-yok` ise istek hiç çıkmamıştır. */
const belirsizMi = (hata: unknown) =>
  hata instanceof ApiHatasi &&
  hata.kod !== 'baglanti-yok' &&
  (hata.kod === 'sonuc-belirsiz' || hata.durum >= 500);

export async function epostaGonder(
  hedef: { tur: 'aday' | 'firsat'; kod: string },
  onizleme: Sema<'CrmEpostaOnizleme'>,
  anahtar: string | null,
): Promise<Sema<'CrmEpostaGonderimi'>> {
  const baglanti = {
    doctype: DOCTYPE[hedef.tur],
    name: belgeAdi(hedef.tur, hedef.kod),
  };
  const ileti = {
    ...baglanti,
    recipients: onizleme.alici_adresi,
    subject: onizleme.konu,
    content: govdeIci(onizleme.html),
    communication_medium: 'Email',
    send_email: 1,
    add_css: 0,
  };
  const iz = JSON.stringify(ileti);
  if (belirsizler.has(iz)) throw sonucBelirsiz();
  let yanit: { name?: unknown; emails_not_sent_to?: unknown } | null;
  try {
    yanit = (await cagir('frappe.core.doctype.communication.email.make', ileti)) as typeof yanit;
  } catch (hata) {
    if (!belirsizMi(hata)) throw hata;
    belirsizler.add(iz);
    throw sonucBelirsiz();
  }
  // Yanıt yarıda kesildiyse iletinin kimliği gelmez.
  if (!yanit?.name) {
    belirsizler.add(iz);
    throw sonucBelirsiz();
  }
  if (yanit.emails_not_sent_to) {
    throw new ApiHatasi(
      'alici-istemiyor',
      'E-posta gitmedi. Alıcı e-posta almak istemediğini bildirmiş.',
      409,
    );
  }
  const sonuc: Sema<'CrmEpostaGonderimi'> = {
    kod: String(yanit.name),
    durum: 'kuyrukta',
    durum_adi: 'Gönderim sırasında',
    cumle: 'E-posta gönderim sırasında bekliyor.',
    neden: null,
    // Hazır Frappe CRM, kuyruğun sonucunu satış kullanıcısına vermez. Ekran sonucu beklemez.
    sonraki_adim:
      'E-posta birkaç dakika içinde gider. Bu ekran sonucu göremez. Yanıt gelmezse müşteriyi arayın.',
    yeniden_gonderilebilir: false,
    bekliyor: false,
    alici_adresi: onizleme.alici_adresi,
    zaman: new Date().toISOString(),
  };
  if (anahtar) gonderilenler.set(anahtar, sonuc);
  // Frappe gönderilen e-postayı satış ekibine listelemez. Geçmişte görünmesi için not yazılır.
  try {
    await ekle('FCRM Note', {
      title: GORUSME_BASLIKLARI.eposta,
      content: htmlYap(onizleme.konu),
      reference_doctype: baglanti.doctype,
      reference_docname: baglanti.name,
    });
  } catch {
    sonuc.sonraki_adim =
      'Bu e-postayı kaydın geçmişine yazamadık. E-posta yine de gidecek. Yeniden göndermeyin.';
  }
  return sonuc;
}
