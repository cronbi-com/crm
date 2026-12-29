/**
 * Teklifin web bağlantısının kaydı. Bağlantıyı teklif sayfası da, giden e-posta da buradan oluşturur.
 *
 * Süresi geçen teklife bağlantı verilmez. Fiyatı yazılmamış paket de müşteriye açılmaz.
 */
import { haftaGunluTarih } from './bicim';
import { crmDeposu, denetimYaz } from './crm';
import { baglantiBelgesi } from './crmEposta';
import { teklifIzi } from './crmEpostaGonderimleri';
import { gittiMi } from './crmEpostaSonucu';
import {
  fiyatlariDogrula,
  gecerliBaglanti,
  secilenPaket,
  SURESI_DOLDU,
  suresiDolduMu,
} from './crmTeklif';
import type { OnayBilgisi } from './crmTeklifBelgesi';
import type { FirsatKaydi, TeklifBaglantisiKaydi, TeklifKaydi } from './crmVeri';
import { meta } from './veri';
import type { hata, Baglam } from './yardimci';

/** Geçerlilik günü olmayan teklifin bağlantısı bu kadar gün çalışır. */
export const VARSAYILAN_GUN = 30;

export function gunEkle(iso: string, gun: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + gun * 86_400_000).toISOString().slice(0, 10);
}

/** 24 rastgele bayttan 32 karakterlik adres güvenli belirteç üretir. */
export function belirtecUret(): string {
  const baytlar = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...baytlar))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function baglantiBitisi(teklif: TeklifKaydi): string {
  return teklif.gecerlilik_tarihi ?? gunEkle(meta.bugun, VARSAYILAN_GUN);
}

/**
 * Müşterinin açacağı sayfayı e-postayla giden belgeyle aynı yapar. Ortak koşullar sonradan değişebilir.
 * Karar verilmiş teklifin belgesi değişmez.
 */
export function belgeyiEsitle(teklif: TeklifKaydi, belge: string): void {
  if (teklif.durum !== 'taslak' && teklif.durum !== 'gonderildi') return;
  const baglanti = gecerliBaglanti(teklif.kod);
  if (baglanti) Object.assign(baglanti, { belge_html: belge, teklif_izi: teklifIzi(teklif.kod) });
}

/** Saklanan belge bu teklifin belgesi mi? İzi olmayan eski bağlantı yalnız tek toplamlı teklifte geçerlidir. */
export const iziUyuyorMu = (teklif: TeklifKaydi, iz: string | undefined): boolean =>
  iz ? iz === teklifIzi(teklif.kod) : teklif.sunum !== 'secenek';

/** Müşterinin geçerli bağlantıda gördüğü belge. Belge bu teklifin değilse boş döner. */
function baglantininBelgesi(teklif: TeklifKaydi): string | null {
  const baglanti = gecerliBaglanti(teklif.kod);
  return baglanti && iziUyuyorMu(teklif, baglanti.teklif_izi) ? baglanti.belge_html : null;
}

/** Onay sayfasının işareti: `onayEkli`. */
const ONAY_SAYFASI = 'data-sayfa="onay"';

/**
 * Müşterinin gördüğü son belge: geçerli bağlantı, giden son e-posta, kapanan son bağlantı.
 * İzi teklifle uyuşmayan belge atlanır. Kural `teklif_baglantisi.musterinin_belgesi` ile aynıdır.
 */
export function musterininBelgesi(teklif: TeklifKaydi): string | null {
  const { eposta, teklifBaglantilari } = crmDeposu();
  // Kabul edilen teklifin e-postası onay sayfası da taşır. O sayfa düzeltilen karara aittir.
  const giden = eposta.gonderimler.findLast(
    (g) =>
      g.teklif === teklif.kod &&
      gittiMi(g) &&
      g.teklif_izi === teklifIzi(teklif.kod) &&
      g.belge_html &&
      !g.belge_html.includes(ONAY_SAYFASI),
  );
  const kapanan = teklifBaglantilari.findLast(
    (k) => k.teklif_kodu === teklif.kod && iziUyuyorMu(teklif, k.teklif_izi),
  );
  return baglantininBelgesi(teklif) ?? giden?.belge_html ?? kapanan?.belge_html ?? null;
}

/** Kullanıcı teklifi kendisi kabul edince müşterinin gördüğü belgeyi ve günü yazar. */
export function kabuluSabitle(b: Baglam, teklif: TeklifKaydi, firsat: FirsatKaydi): void {
  teklif.kabul_belgesi = musterininBelgesi(teklif) ?? baglantiBelgesi(b, teklif, firsat);
  teklif.kabul_tarihi = meta.bugun;
}

/** Kabul edilen teklifin çıktısına eklenen iki cümle: onayın günü ve seçilen paket. */
export function onayBilgisi(teklif: TeklifKaydi): OnayBilgisi | null {
  if (teklif.durum !== 'kabul') return null;
  const onay = crmDeposu().teklifBaglantilari.find(
    (k) => k.teklif_kodu === teklif.kod && k.onay_gunu,
  )?.onay_gunu;
  const gun = onay ?? teklif.kabul_tarihi;
  const secilen = secilenPaket(teklif);
  if (!gun && !secilen) return null;
  const elle = gun
    ? `Bu teklif ${haftaGunluTarih(gun)} günü kabul edildi.`
    : 'Bu teklif kabul edildi.';
  return {
    cumle: onay
      ? `Müşteri bu teklifi ${haftaGunluTarih(onay)} günü web sayfasından onayladı.`
      : elle,
    paket: secilen
      ? `Seçilen paket: ${secilen.urun_adi}. Fiyatı ${secilen.fiyat_metni ?? ''}.`
      : null,
  };
}

/** Kabul edilen teklifin sabitlenen belgesi. E-posta eki ve web sayfası sonradan başka koşul yazmaz. */
export function onaylananBelge(teklif: TeklifKaydi): string | null {
  if (teklif.durum !== 'kabul') return null;
  const onaylanan = crmDeposu().teklifBaglantilari.find(
    (k) => k.teklif_kodu === teklif.kod && k.onay_gunu,
  );
  return teklif.kabul_belgesi ?? onaylanan?.belge_html ?? musterininBelgesi(teklif);
}

/** Geçerli bağlantı varsa onu verir. Yoksa yenisini kaydeder. `belge` müşterinin göreceği belgedir. */
export function baglantiyiAl(
  b: Baglam,
  teklif: TeklifKaydi,
  belge: () => string,
): TeklifBaglantisiKaydi | ReturnType<typeof hata> {
  const fiyatHatasi = fiyatlariDogrula(teklif);
  if (fiyatHatasi) return fiyatHatasi;
  const onceki = gecerliBaglanti(teklif.kod);
  if (onceki) return onceki;
  if (suresiDolduMu(teklif)) return SURESI_DOLDU(teklif);
  const yeni = {
    belirtec: belirtecUret(),
    teklif_kodu: teklif.kod,
    olusturma_tarihi: meta.bugun,
    bitis_tarihi: baglantiBitisi(teklif),
    iptal: false,
    belge_html: onaylananBelge(teklif) ?? belge(),
    teklif_izi: teklifIzi(teklif.kod),
  };
  crmDeposu().teklifBaglantilari.push(yeni);
  denetimYaz(
    b,
    'kayit-degisikligi',
    `${teklif.kod} numaralı teklif için web bağlantısı oluşturdu.`,
    { kod: teklif.kod, ad: `${teklif.kod} numaralı teklif` },
  );
  return yeni;
}
