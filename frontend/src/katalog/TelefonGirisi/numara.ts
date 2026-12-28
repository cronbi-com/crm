import { koddanUlke, ulkeBul, VARSAYILAN_ULKE, type Ulke } from './ulkeler';

/**
 * Telefon değeri tek metindir: `+90 555 000 00 00`.
 * Ekranda ülke ve numara ayrı durur. Bu dosya metni ikiye ayırır ve yeniden birleştirir.
 */
export interface TelefonParcasi {
  ulke: Ulke;
  /** Ülke kodu olmadan numara. */
  numara: string;
  /** Yazılan ülke kodu tanınmadıysa doğrudur. Numara o zaman `+` ile başlar. */
  eksikKod: boolean;
}

/** Sunucu en çok 20 karakter alır. */
const EN_UZUN = 20;

function varsayilan(iso: string): Ulke {
  const ulke = ulkeBul(iso) ?? ulkeBul(VARSAYILAN_ULKE);
  if (!ulke) throw new Error('Varsayılan ülke tabloda yok.');
  return ulke;
}

export function rakamlar(metin: string): string {
  return metin.replace(/\D/g, '');
}

/** Rakam dışını atar. Ayraçlar tek boşluk olur. */
function temizle(metin: string): string {
  return metin
    .replace(/[^\d\s()./-]/g, '')
    .replace(/[\s()./-]+/g, ' ')
    .trimStart();
}

/** Baştaki `adet` rakamı atar. Rakamların arasındaki boşluklar da gider. */
function bastanAt(metin: string, adet: number): string {
  let kalan = adet;
  let sira = 0;
  while (kalan > 0 && sira < metin.length) {
    if (/\d/.test(metin.charAt(sira))) kalan -= 1;
    sira += 1;
  }
  return metin.slice(sira).trimStart();
}

/** Türkiye'de numaranın başına yazılan 0 ya da 90 ülke kodunun yerine geçer. */
function ulkeIci(ulke: Ulke, numara: string): string {
  if (ulke.iso !== 'TR') return numara;
  const sade = /^90[2-58]\d{9}$/.test(rakamlar(numara)) ? bastanAt(numara, 2) : numara;
  return sade.replace(/^[0 ]+/, '');
}

function uluslararasiMi(metin: string): boolean {
  return /^\s*(?:\+|00)/.test(metin);
}

/**
 * Metni ülke ve numaraya ayırır. Metinde ülke kodu yoksa ülke `seciliIso` olur.
 * Seçili ülke numaranın koduna uyuyorsa değişmez: Kanada seçen kişi +1 yazınca Kanada kalır.
 */
export function ayir(metin: string, seciliIso: string = VARSAYILAN_ULKE): TelefonParcasi {
  const secili = varsayilan(seciliIso);
  const temiz = temizle(metin);
  if (!uluslararasiMi(metin)) {
    return { ulke: secili, numara: ulkeIci(secili, temiz), eksikKod: false };
  }
  const kodlu = metin.trimStart().startsWith('+') ? temiz : bastanAt(temiz, 2);
  const hepsi = rakamlar(kodlu);
  const ulke = hepsi.startsWith(secili.kod) ? secili : koddanUlke(hepsi);
  if (!ulke) return { ulke: secili, numara: `+${kodlu}`, eksikKod: true };
  return { ulke, numara: ulkeIci(ulke, bastanAt(kodlu, ulke.kod.length)), eksikKod: false };
}

/** Ülke ile numarayı kayda yazılan metne çevirir. Numara boşsa değer de boştur. */
export function birlestir({ ulke, numara, eksikKod }: TelefonParcasi): string {
  if (eksikKod) return numara;
  if (rakamlar(numara) === '') return '';
  const tam = `+${ulke.kod} ${numara}`;
  return tam.trimEnd().length > EN_UZUN ? `+${ulke.kod} ${rakamlar(numara)}` : tam;
}

/** Türkiye numarasını okunur biçimde boşluklarla yazar. Öteki ülkelerde yazılan biçim kalır. */
export function bicimle(parca: TelefonParcasi): TelefonParcasi {
  const hane = rakamlar(parca.numara);
  if (parca.eksikKod) return parca;
  if (parca.ulke.iso === 'TR' && hane.length === 10) {
    return { ...parca, numara: hane.replace(/^(\d{3})(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3 $4') };
  }
  if (parca.ulke.iso === 'TR' && /^444\d{4}$/.test(hane)) {
    return { ...parca, numara: hane.replace(/^(\d{3})(\d{2})(\d{2})$/, '$1 $2 $3') };
  }
  return { ...parca, numara: parca.numara.trimEnd() };
}

/**
 * Numaranın hane sayısını denetler. Asıl denetimi sunucu yapar.
 * Ülke kodu olmayan eski değer engellenmez.
 */
export function telefonSorunu(metin: string): 'turkiye' | 'uzunluk' | null {
  if (!uluslararasiMi(metin)) return null;
  const { ulke, numara, eksikKod } = ayir(metin);
  if (eksikKod) return 'uzunluk';
  const hane = rakamlar(numara);
  if (ulke.iso === 'TR') {
    return hane.length === 10 || /^444\d{4}$/.test(hane) ? null : 'turkiye';
  }
  const toplam = ulke.kod.length + hane.length;
  return toplam >= 8 && toplam <= 15 ? null : 'uzunluk';
}

/** Türkiye cep numarasının biçimi. Kişi yalnız bu haneleri yazar, +90 hazırdır. */
export const CEP_BICIMI = '5xx xxx xx xx';
