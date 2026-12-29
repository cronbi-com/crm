/**
 * Fırsatın, kişinin ve kurumun satış temsilcisini değiştirme. Kurallar backend'deki `crm/devir.py` ile aynıdır:
 * - Temsilciyi yalnız `sorumlu_atayabilir` izni olan rol değiştirir. İstek başka değişiklik taşımaz.
 * - Fırsatın kişisi ve kurumu da yeni temsilciye geçer. Yoksa yeni temsilci müşteriyi arayamaz.
 * - Eski temsilcinin başka açık fırsatı aynı kaydı kullanıyorsa o kayıt yerinde kalır.
 */
import {
  bildirimEkle,
  crmDeposu,
  denetimYaz,
  hareketEkle,
  izinler,
  ortakAdi,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { fark } from './crmDenetimDegerleri';
import { ASAMALAR, type FirsatKaydi } from './crmVeri';
import { gorebilir, hata, HATALAR, type Baglam, type OrnekYanit } from './yardimci';

export type DevirTuru = 'firsat' | 'kisi' | 'kurum';
interface Kayit {
  kod: string;
  ad: string;
  sahip_kodu: string;
  surum?: string;
}

export const BELIRTME = {
  aday: 'adayı',
  firsat: 'fırsatı',
  kisi: 'kişiyi',
  kurum: 'kurumu',
  gorev: 'görevi',
} as const;
const acikMi = (f: FirsatKaydi) => ASAMALAR.find((a) => a.kod === f.asama)?.acik === true;

/** Yeni temsilciyi denetler. Geçersizse yanıtı, geçerliyse `null` döner. */
export function temsilciHatasi(b: Baglam, kod: unknown): OrnekYanit | null {
  if (!izinler(b).sorumlu_atayabilir) return HATALAR.yetkiYok();
  if (typeof kod !== 'string' || !gorebilir(b, kod) || ortakAdi(kod) === kod) {
    return hata(400, 'sorumlu-gecersiz', 'Sorumlu listedeki kişilerden biri olmalı.');
  }
  return null;
}

function sahibiYaz(b: Baglam, tur: DevirTuru, kayit: Kayit, yeni: string): void {
  const degisen = fark('Satış temsilcisi', ortakAdi(kayit.sahip_kodu), ortakAdi(yeni));
  kayit.sahip_kodu = yeni;
  kayit.surum = sonrakiSurum(kayit.surum ?? '1');
  hareketEkle(b, tur, kayit.kod, yeni, { tur: 'atama', ek: ortakAdi(yeni) });
  denetimYaz(
    b,
    'kayit-degisikligi',
    `“${kayit.ad}” adlı ${BELIRTME[tur]} ${ortakAdi(yeni)} adlı sorumluya atadı.`,
    kayit,
    degisen,
  );
}

/** Kaydı başka temsilciye geçirir. Hata varsa hata yanıtını, yoksa `null` döner. */
export function devret(
  b: Baglam,
  tur: DevirTuru,
  kayit: Kayit,
  govde: Record<string, unknown>,
): OrnekYanit | null {
  const yeni = govde.sahip_kodu;
  const gecersiz = temsilciHatasi(b, yeni);
  if (gecersiz) return gecersiz;
  if (Object.keys(govde).some((ad) => ad !== 'sahip_kodu' && ad !== 'surum')) {
    return hata(400, 'istek-gecersiz', 'Bir istekte tek değişiklik gönderin.');
  }
  if (govde.surum !== (kayit.surum ?? '1')) return SURUM_ESKI();
  const eski = kayit.sahip_kodu;
  if (typeof yeni !== 'string' || yeni === eski) return null;
  sahibiYaz(b, tur, kayit, yeni);
  if (tur === 'firsat') baglilariDevret(b, kayit as FirsatKaydi, eski, yeni);
  bildirimEkle(b, yeni, {
    tur: 'atama',
    cumle: `${b.oturum.kullanici.ad} “${kayit.ad}” adlı ${BELIRTME[tur]} size atadı.`,
    kayit_turu: tur,
    kayit_kodu: kayit.kod,
  });
  return null;
}

function baglilariDevret(b: Baglam, f: FirsatKaydi, eski: string, yeni: string): void {
  const depo = crmDeposu();
  const digerleri = depo.firsatlar.filter((x) => x !== f && x.sahip_kodu === eski && acikMi(x));
  const kisi = depo.kisiler.find((k) => k.kod === f.kisi_kodu && k.sahip_kodu === eski);
  const kurum = depo.kurumlar.find((k) => k.kod === f.kurum_kodu && k.sahip_kodu === eski);
  if (kisi && !digerleri.some((x) => x.kisi_kodu === kisi.kod)) sahibiYaz(b, 'kisi', kisi, yeni);
  if (kurum && !digerleri.some((x) => x.kurum_kodu === kurum.kod)) {
    sahibiYaz(b, 'kurum', kurum, yeni);
  }
}
