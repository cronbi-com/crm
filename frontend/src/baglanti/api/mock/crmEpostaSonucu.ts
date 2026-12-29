/**
 * Gönderilen e-postanın sonucu. Durumlar ve cümleler backend'deki `eposta_sonucu.py` ile aynıdır.
 * `gonderildi` e-postanın yola çıktığını söyler. "Ulaştı" sözü yalnız teslim bildirimiyle çıkar.
 */
import type { EpostaDurumu, EpostaGonderimKaydi } from './crmEpostaVeri';
import type { Sema } from './tipler';

type Durum = EpostaGonderimKaydi['durum'];
export type HataNedeni = keyof typeof NEDENLER;

const DURUM_ADLARI: Record<Durum, string> = {
  kuyrukta: 'Gönderim sırasında',
  gonderildi: 'Gönderildi',
  teslim: 'Teslim edildi',
  hata: 'Gönderilemedi',
};
const CUMLELER: Record<Durum, string> = {
  kuyrukta: 'E-posta gönderim sırasında bekliyor.',
  gonderildi: 'E-postayı gönderdik.',
  teslim: 'E-posta müşteriye ulaştı.',
  hata: 'E-posta gönderilemedi.',
};
const TESLIM_BEKLENIR = 'E-posta müşteriye ulaşınca burada “Teslim edildi” yazar.';

/** Örnek sunucunun üretebildiği iki neden: kuyruk hatası ve müşterinin sunucusundan dönen e-posta. */
export const NEDENLER = {
  kuyruk: {
    cumle: CUMLELER.hata,
    neden: 'E-posta sunucusu e-postayı kabul etmedi.',
    adim: 'Biraz sonra yeniden gönderin. Yine gitmezse yöneticinize haber verin.',
    yeniden: true,
  },
  adres: {
    cumle: 'E-posta müşteriye ulaşmadı.',
    neden: 'Müşterinin e-posta sunucusu e-postayı geri çevirdi.',
    adim: 'Müşterinin e-posta adresini denetleyin. Sonra yeniden gönderin.',
    yeniden: true,
  },
  silindi: {
    cumle: CUMLELER.hata,
    neden: 'Kayıt silinince bekleyen e-posta durdu.',
    adim: 'E-posta hâlâ gerekliyse yeniden gönderin.',
    yeniden: true,
  },
  belirsiz: {
    cumle: 'E-postanın gidip gitmediğini bilmiyoruz.',
    neden: 'E-posta hizmetinden yanıt gelmedi.',
    adim: 'Müşteriye e-postanın gelip gelmediğini sorun. Gelmediyse yeni bir e-posta hazırlayın.',
    yeniden: false,
  },
} as const;

/** Destek yanıtında sonraki adım farklıdır: kullanıcı yeni e-posta hazırlamaz, talebe yeni yanıt yazar. */
const DESTEK_ADIMLARI: Partial<Record<Durum | HataNedeni, string>> = {
  kuyrukta: 'Bu sayfadan çıkabilirsiniz. Sonuç, bu yanıtın altında da yazar.',
  adres: 'Müşteriyi arayın ve e-posta adresini doğrulayın. Adres doğruysa yeniden gönderin.',
  belirsiz: 'Müşteriye yanıtın gelip gelmediğini sorun. Gelmediyse yeni bir yanıt yazın.',
};
export const TALEP_KAPALI = 'Önce talebi yeniden açın. Sonra yanıtı yeniden gönderin.';

export const gittiMi = (g: EpostaGonderimKaydi) => g.durum === 'gonderildi' || g.durum === 'teslim';

export function gonderimYaniti(
  g: EpostaGonderimKaydi,
  eposta: EpostaDurumu,
  /** Yalnız destek yanıtında verilir. Kapalı talebin yanıtı yeniden gönderilmez. */
  talepKapali = false,
): Sema<'CrmEpostaGonderimi'> {
  const hata = g.durum === 'hata' ? NEDENLER[g.neden ?? 'kuyruk'] : null;
  const teslimBeklenir = g.durum === 'gonderildi' && eposta.webhookAnahtariVar;
  let adim: string | null = hata?.adim ?? null;
  if (g.durum === 'kuyrukta') {
    adim = 'Bu sayfadan çıkabilirsiniz. Sonuç, kaydın geçmişinde de yazar.';
  }
  if (g.durum === 'gonderildi') {
    adim = teslimBeklenir
      ? TESLIM_BEKLENIR
      : 'E-postanın müşteriye ulaşıp ulaşmadığını bilmiyoruz. Yanıt gelmezse müşteriyi arayın.';
  }
  if (g.tur === 'destek') {
    adim = DESTEK_ADIMLARI[g.durum === 'hata' ? (g.neden ?? 'kuyruk') : g.durum] ?? adim;
  }
  const kapaliHata = talepKapali && hata?.yeniden === true;
  return {
    kod: g.kod,
    durum: g.durum,
    durum_adi: DURUM_ADLARI[g.durum],
    cumle: hata?.cumle ?? CUMLELER[g.durum],
    neden: hata?.neden ?? null,
    sonraki_adim: kapaliHata ? TALEP_KAPALI : adim,
    yeniden_gonderilebilir: (hata?.yeniden ?? false) && !kapaliHata,
    bekliyor: g.durum === 'kuyrukta' || teslimBeklenir,
    alici_adresi: g.alici_adresi ?? '',
    zaman: g.zaman,
  };
}

/** Geçmişteki cümle gönderimin gerçek durumunu yazar. */
export function gonderimOlayi(g: EpostaGonderimKaydi, siz: boolean, ad: string): string {
  if (g.durum === 'kuyrukta') {
    return siz
      ? 'E-postanız gönderim sırasında bekliyor.'
      : `${ad} e-posta hazırladı. E-posta gönderim sırasında bekliyor.`;
  }
  if (g.durum === 'hata') {
    const sonuc = NEDENLER[g.neden ?? 'kuyruk'].cumle;
    return siz
      ? `E-posta göndermek istediniz. ${sonuc}`
      : `${ad} e-posta göndermek istedi. ${sonuc}`;
  }
  const cumle = siz ? 'E-posta gönderdiniz.' : `${ad} e-posta gönderdi.`;
  return g.durum === 'teslim' ? `${cumle} ${CUMLELER.teslim}` : cumle;
}
