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
  };
}

/** Frappe iletiyi kendi sayfa kalıbına koyar. Bu yüzden yalnız gövdenin içi gönderilir. */
export const govdeIci = (html: string): string =>
  new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

/** Bu sekmede gönderilen istekler. Aynı istek ikinci kez e-posta göndermez. */
const gonderilenler = new Map<string, Sema<'CrmEpostaGonderimi'>>();
export const oncekiGonderim = (anahtar: string | null) =>
  anahtar ? gonderilenler.get(anahtar) : undefined;

export async function epostaGonder(
  hedef: { tur: 'aday' | 'firsat'; kod: string },
  onizleme: Sema<'CrmEpostaOnizleme'>,
  anahtar: string | null,
): Promise<Sema<'CrmEpostaGonderimi'>> {
  const baglanti = {
    doctype: DOCTYPE[hedef.tur],
    name: belgeAdi(hedef.tur, hedef.kod),
  };
  const yanit = (await cagir('frappe.core.doctype.communication.email.make', {
    ...baglanti,
    recipients: onizleme.alici_adresi,
    subject: onizleme.konu,
    content: govdeIci(onizleme.html),
    communication_medium: 'Email',
    send_email: 1,
    add_css: 0,
  })) as { name?: unknown; emails_not_sent_to?: unknown } | null;
  if (yanit?.emails_not_sent_to) {
    throw new ApiHatasi(
      'alici-istemiyor',
      'E-posta gitmedi. Alıcı e-posta almak istemediğini bildirmiş.',
      409,
    );
  }
  const sonuc: Sema<'CrmEpostaGonderimi'> = {
    kod: String(yanit?.name),
    durum: 'kuyrukta',
    cumle: 'E-postayı gönderim kuyruğuna aldık. Birkaç dakika içinde gider.',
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
    sonuc.cumle =
      'E-postayı gönderim kuyruğuna aldık ama kaydın geçmişine yazamadık. Yeniden göndermeyin.';
  }
  return sonuc;
}
