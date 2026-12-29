import type { FormSemasi } from '../api/mock/crmSema';

/** Frappe CRM kipinde formlar. Frappe CRM'de yeri olmayan alan formda sorulmaz. */
export function semayiUyarla(
  form: string,
  sema: FormSemasi,
  sektorler: readonly string[],
  /** Verilirse kayıt yalnız bu kişiye yazılır. */
  yalnizSahip: { kod: string; ad: string } | null = null,
): FormSemasi {
  let alanlar = { ...sema.properties };
  let zorunlu = [...sema.required];
  const cikar = (ad: string) => {
    alanlar = Object.fromEntries(Object.entries(alanlar).filter(([x]) => x !== ad));
    zorunlu = zorunlu.filter((x) => x !== ad);
  };
  const degistir = (ad: string, yeni: Record<string, unknown>) => {
    const eski = alanlar[ad];
    if (eski) alanlar[ad] = { ...eski, ...yeni };
  };
  if (form === 'gorev') cikar('hatirlatma');
  // Frappe CRM ilçeyi ve iş merkezini tutmaz.
  cikar('ilce');
  cikar('is_merkezi');
  if (form === 'aday') {
    degistir('sahip_kodu', { 'x-yardim': 'Adayla ilgilenecek kişiyi seçin.' });
  }
  if (form === 'firsat') {
    degistir('sahip_kodu', { 'x-yardim': 'Fırsatla ilgilenecek kişiyi seçin.' });
    zorunlu.push(...('sahip_kodu' in alanlar ? ['sahip_kodu'] : []));
  }
  // Frappe CRM kişide ve kurumda sorumlu tutmaz. Kaydı açan kişi kaydın sahibidir.
  if (form === 'kisi' || form === 'kurum') cikar('sahip_kodu');
  if (yalnizSahip) {
    // Frappe CRM satış ekibine yalnız kendi kayıtlarını gösterir. Başkasına yazılan kayıt kaybolur.
    degistir('sahip_kodu', {
      enum: [yalnizSahip.kod],
      'x-etiketler': { [yalnizSahip.kod]: yalnizSahip.ad },
      default: yalnizSahip.kod,
    });
  }
  if (form === 'kurum' || form === 'kurum-duzenle') {
    // Kurumun adı Frappe'de kaydın kimliğidir. Ad ve satış bölgesi Frappe CRM'den değişir.
    if (form === 'kurum-duzenle') cikar('ad');
    cikar('sehir');
    degistir('sektor', {
      enum: sektorler,
      'x-etiketler': Object.fromEntries(sektorler.map((ad) => [ad, ad])),
      'x-arama': true,
      minLength: undefined,
      maxLength: undefined,
    });
  }
  return { ...sema, required: zorunlu, properties: alanlar };
}
