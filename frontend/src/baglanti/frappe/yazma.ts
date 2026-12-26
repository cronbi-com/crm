import { ApiHatasi } from '../api/istemci';
import { crmDeposu } from '../api/mock/crm';
import type { FirsatKaydi } from '../api/mock/crmVeri';
import {
  adayDurumAdiBul,
  adiBol,
  asamaAdiBul,
  belgeAdi,
  DOCTYPE,
  GORUSME_BASLIKLARI,
  guvenliKod,
  htmlYap,
  IHTIYAC_BASLIGI,
  kaynakAdiBul,
  kayipNedeniAdiBul,
  kullaniciKodu,
  type GorusmeTuru,
  type KayitTuru,
} from './esleme';
import { crmListeleri, hamKaydiSil, hamKayit, hamKayitlar, ihtiyacNotu } from './esitleme';
import { belge, cagir, ekle, guncelle, sil, type Satir } from './istemci';

/**
 * Yazma işlemleri. Her işlem iki adımdır:
 * 1. Yerel kurallar isteği denetler ve değerleri hazırlar (`Hazirlayici` o sonucu okur).
 * 2. Dönen işlev kaydı Frappe CRM'e yazar ve yanıtın okunacağı adresi verir.
 */
export type Sonuc = {
  /** Yazılan kaydın okunacağı adres. */
  oku: string;
  /** Yanıt okunan gövdenin içindeki tek satırsa onu seçer. */
  sec?: (govde: Record<string, unknown>) => unknown;
};
type Alanlar = Record<string, unknown>;
type Yazici = () => Promise<Sonuc>;
type Hazirlayici = (kod: string, govde: Alanlar) => Yazici;

const tr = (metin: string) => metin.trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
const yol = (liste: string, kod: string) => `/crm/${liste}/${encodeURIComponent(kod)}`;
const LISTE: Record<KayitTuru, string> = {
  aday: 'adaylar',
  firsat: 'firsatlar',
  kisi: 'kisiler',
  kurum: 'kurumlar',
};

function eksikListe(ne: string): ApiHatasi {
  return new ApiHatasi(
    'liste-eksik',
    `Frappe CRM'de bu ${ne} için bir karşılık yok. Yöneticinize yazın.`,
    409,
  );
}

/** Asıl kayıt yazıldıktan sonraki ek adım. Başarısız olursa kullanıcı neyin eksik kaldığını okur. */
async function ekAdim(mesaj: string, is: () => Promise<unknown>): Promise<void> {
  try {
    await is();
  } catch {
    throw new ApiHatasi('kismi-kayit', mesaj, 409);
  }
}

/** Kurumun Frappe'deki adı. Aynı adlı kurum yoksa açılır. */
async function kurumuBulYaDaAc(ad: string): Promise<{ ad: string; yeni: boolean }> {
  const var_ = hamKayitlar('CRM Organization').find(
    (k) => tr(String(k.organization_name ?? k.name)) === tr(ad),
  );
  if (var_) return { ad: String(var_.name), yeni: false };
  const acilan = await ekle('CRM Organization', { organization_name: ad.trim() });
  return { ad: String(acilan.name), yeni: true };
}

const notEkle = (tur: KayitTuru, kod: string, baslik: string, metin: string) =>
  ekle('FCRM Note', {
    title: baslik,
    content: htmlYap(metin),
    reference_doctype: DOCTYPE[tur],
    reference_docname: belgeAdi(tur, kod),
  });

async function ihtiyaciYaz(tur: KayitTuru, kod: string, metin: string | null): Promise<void> {
  const eski = ihtiyacNotu(tur, kod);
  if (eski && metin) await guncelle('FCRM Note', eski, { content: htmlYap(metin) });
  else if (metin) await notEkle(tur, kod, IHTIYAC_BASLIGI, metin);
  else if (eski) {
    await sil('FCRM Note', eski);
    hamKaydiSil('FCRM Note', eski);
  }
}

function kayipAlanlari(kod: string): Satir {
  const neden = kayipNedeniAdiBul(kod, crmListeleri().kayipNedenleri);
  if (!neden) throw eksikListe('kayıp nedeni');
  // Frappe CRM, "Other" nedeninde açıklama ister.
  return {
    lost_reason: neden,
    ...(neden === 'Other' ? { lost_notes: 'Satış panelinden işaretlendi.' } : {}),
  };
}

/** Yerel kuralların az önce eklediği kayıt. */
const son = <T extends object>(liste: readonly T[]): T => ({ ...liste.at(-1) }) as T;
const bul = <T extends { kod: string }>(liste: readonly T[], kod: string): T =>
  ({ ...liste.find((x) => x.kod === kod) }) as T;

const adayEkle: Hazirlayici = () => {
  const a = son(crmDeposu().adaylar);
  return async () => {
    const durum = adayDurumAdiBul('yeni', crmListeleri().adayDurumlari);
    const kaynak = kaynakAdiBul(a.kaynak, crmListeleri().kaynaklar);
    // "Diğer" kaynağı Frappe'de boş alandır. Öteki kaynak sessizce kaybolmaz.
    if (!kaynak && a.kaynak !== 'diger') throw eksikListe('kaynak');
    const kurum = a.kurum_adi ? await kurumuBulYaDaAc(a.kurum_adi) : null;
    const kayit = await ekle('CRM Lead', {
      ...adiBol(a.ad),
      ...(kurum ? { organization: kurum.ad } : {}),
      ...(a.telefon ? { mobile_no: a.telefon } : {}),
      ...(a.eposta ? { email: a.eposta } : {}),
      ...(kaynak ? { source: kaynak } : {}),
      ...(durum ? { status: durum } : {}),
      lead_owner: kullaniciKodu(a.sahip_kodu),
    }).catch(async (hata: unknown) => {
      // Aday açılamadıysa az önce açılan kurum boşta kalmaz. Kayda bağlı kurumu Frappe silmez.
      if (kurum?.yeni) await sil('CRM Organization', kurum.ad).catch(() => undefined);
      throw hata;
    });
    const kod = String(kayit.name);
    const { ihtiyac } = a;
    if (ihtiyac) {
      await ekAdim(
        'Aday kaydedildi ama ihtiyacı yazılamadı. Adayı listeden açın ve not olarak ekleyin.',
        () => ihtiyaciYaz('aday', kod, ihtiyac),
      );
    }
    return { oku: yol('adaylar', kod) };
  };
};

const adayDegistir: Hazirlayici = (kod, govde) => {
  const a = bul(crmDeposu().adaylar, kod);
  return async () => {
    const alanlar: Satir = {};
    if (govde.alanlar !== undefined) {
      const kaynak = kaynakAdiBul(a.kaynak, crmListeleri().kaynaklar);
      if (!kaynak && a.kaynak !== 'diger') throw eksikListe('kaynak');
      Object.assign(alanlar, {
        ...adiBol(a.ad),
        organization: a.kurum_adi ? (await kurumuBulYaDaAc(a.kurum_adi)).ad : null,
        mobile_no: a.telefon,
        email: a.eposta,
        source: kaynak ?? null,
      });
    }
    if (govde.durum !== undefined) {
      const durum = adayDurumAdiBul(a.durum, crmListeleri().adayDurumlari);
      if (!durum) throw eksikListe('durum');
      Object.assign(alanlar, { status: durum }, a.durum === 'kayip' ? kayipAlanlari('diger') : {});
    }
    if (govde.sahip_kodu !== undefined) alanlar.lead_owner = kullaniciKodu(a.sahip_kodu);
    await guncelle('CRM Lead', kod, { ...alanlar, modified: govde.surum });
    if (govde.alanlar !== undefined) {
      await ekAdim(
        'Bilgiler kaydedildi ama ihtiyaç yazılamadı. Adayı açın ve ihtiyacı not olarak ekleyin.',
        () => ihtiyaciYaz('aday', kod, a.ihtiyac),
      );
    }
    return { oku: yol('adaylar', kod) };
  };
};

const adayDonustur: Hazirlayici = (kod, govde) => {
  const f = son(crmDeposu().firsatlar);
  const a = bul(crmDeposu().adaylar, kod);
  return async () => {
    // Dönüşüm ucu sürüm denetlemez. Kayıt bu arada değiştiyse işlem durur.
    const guncel = await belge('CRM Lead', kod);
    if (String(guncel.modified) !== String(govde.surum)) {
      throw new ApiHatasi(
        'surum-eski',
        'Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.',
        409,
      );
    }
    // Adayın kurumu yoktu. Kullanıcı kurumu dönüştürürken yazdı. Kurum önce adaya yazılır.
    if (!guncel.organization && a.kurum_adi) {
      await guncelle('CRM Lead', kod, {
        organization: (await kurumuBulYaDaAc(a.kurum_adi)).ad,
        modified: govde.surum,
      });
    }
    const asama = asamaAdiBul('gorusme', crmListeleri().asamalar);
    const firsatKodu = String(
      await cagir('crm.fcrm.doctype.crm_lead.crm_lead.convert_to_deal', {
        lead: kod,
        deal: {
          lead_name: f.ad,
          deal_value: f.tutar,
          expected_deal_value: f.tutar,
          expected_closure_date: f.beklenen_kapanis,
          deal_owner: guncel.lead_owner ?? null,
          ...(asama ? { status: asama } : {}),
        },
      }),
    );
    const { ihtiyac } = f;
    if (ihtiyac) {
      await ekAdim('Fırsat açıldı ama ihtiyacı yazılamadı. Fırsatı listeden açın ve yazın.', () =>
        ihtiyaciYaz('firsat', firsatKodu, ihtiyac),
      );
    }
    return {
      oku: yol('firsatlar', firsatKodu),
      sec: (g) => {
        const firsat = g.firsat as FirsatKaydi;
        return {
          firsat_kodu: firsat.kod,
          kisi_kodu: firsat.kisi_kodu ?? '',
          kurum_kodu: firsat.kurum_kodu,
        };
      },
    };
  };
};

const firsatEkle: Hazirlayici = () => {
  const f = son(crmDeposu().firsatlar);
  return async () => {
    const asama = asamaAdiBul('gorusme', crmListeleri().asamalar);
    const kayit = await ekle('CRM Deal', {
      lead_name: f.ad,
      organization: belgeAdi('kurum', f.kurum_kodu),
      ...(f.kisi_kodu
        ? { contacts: [{ contact: belgeAdi('kisi', f.kisi_kodu), is_primary: 1 }] }
        : {}),
      deal_value: f.tutar,
      expected_deal_value: f.tutar,
      expected_closure_date: f.beklenen_kapanis,
      deal_owner: kullaniciKodu(f.sahip_kodu),
      ...(asama ? { status: asama } : {}),
    });
    const kod = String(kayit.name);
    const { ihtiyac } = f;
    if (ihtiyac) {
      await ekAdim(
        'Fırsat kaydedildi ama ihtiyacı yazılamadı. Fırsatı listeden açın ve yazın.',
        () => ihtiyaciYaz('firsat', kod, ihtiyac),
      );
    }
    return { oku: yol('firsatlar', kod) };
  };
};

const firsatDegistir: Hazirlayici = (kod, govde) => {
  const f = bul(crmDeposu().firsatlar, kod);
  return async () => {
    const alanlar: Satir = {};
    if (govde.asama !== undefined) {
      const asama = asamaAdiBul(f.asama, crmListeleri().asamalar);
      if (!asama) throw eksikListe('aşama');
      Object.assign(
        alanlar,
        { status: asama },
        f.asama === 'kaybedildi' ? kayipAlanlari(String(f.kayip_nedeni)) : {},
      );
    }
    if (govde.alanlar !== undefined) {
      Object.assign(alanlar, {
        deal_value: f.tutar,
        expected_deal_value: f.tutar,
        expected_closure_date: f.beklenen_kapanis,
      });
    }
    // Bu kipte kişinin ve kurumun temsilcisi yoktur. Yalnız fırsat devredilir.
    if (govde.sahip_kodu !== undefined) alanlar.deal_owner = kullaniciKodu(f.sahip_kodu);
    await guncelle('CRM Deal', kod, { ...alanlar, modified: govde.surum });
    if (govde.alanlar !== undefined) {
      await ekAdim('Fırsat kaydedildi ama ihtiyacı yazılamadı. Yeniden deneyin.', () =>
        ihtiyaciYaz('firsat', kod, f.ihtiyac),
      );
    }
    return { oku: yol('firsatlar', kod) };
  };
};

/** Bağlı satırlardan asıl olanı değiştirir. Öteki telefon ve e-postalar korunur. */
function anaSatiriYaz(
  satirlar: unknown,
  alan: string,
  anaAlan: string,
  deger: string | null,
): Satir[] {
  const liste = (Array.isArray(satirlar) ? (satirlar as Satir[]) : []).map((s) => ({ ...s }));
  const ana = liste.findIndex((s) => s[anaAlan] === 1);
  if (!deger) return liste.filter((_, i) => i !== ana);
  if (ana >= 0) return liste.map((s, i) => (i === ana ? { ...s, [alan]: deger } : s));
  return [...liste, { [alan]: deger, [anaAlan]: 1 }];
}

const kisiEkle: Hazirlayici = () => {
  const k = son(crmDeposu().kisiler);
  return async () => {
    const kayit = await ekle('Contact', {
      ...adiBol(k.ad),
      ...(k.unvan ? { designation: k.unvan } : {}),
      ...(k.kurum_kodu ? { company_name: belgeAdi('kurum', k.kurum_kodu) } : {}),
      email_ids: anaSatiriYaz([], 'email_id', 'is_primary', k.eposta),
      phone_nos: anaSatiriYaz([], 'phone', 'is_primary_mobile_no', k.telefon),
    });
    return { oku: yol('kisiler', guvenliKod(String(kayit.name))) };
  };
};

const kurumEkle: Hazirlayici = () => {
  const k = son(crmDeposu().kurumlar);
  return async () => {
    const kayit = await ekle('CRM Organization', { organization_name: k.ad, industry: k.sektor });
    return { oku: yol('kurumlar', guvenliKod(String(kayit.name))) };
  };
};

const kisiDegistir: Hazirlayici = (kod, govde) => {
  const k = bul(crmDeposu().kisiler, kod);
  return async () => {
    const ad = belgeAdi('kisi', kod);
    const eski = await belge('Contact', ad);
    const mobil = eski.mobile_no || !eski.phone;
    await guncelle('Contact', ad, {
      ...adiBol(k.ad),
      middle_name: '',
      designation: k.unvan ?? '',
      company_name: k.kurum_kodu ? belgeAdi('kurum', k.kurum_kodu) : '',
      email_ids: anaSatiriYaz(eski.email_ids, 'email_id', 'is_primary', k.eposta),
      phone_nos: anaSatiriYaz(
        eski.phone_nos,
        'phone',
        mobil ? 'is_primary_mobile_no' : 'is_primary_phone',
        k.telefon,
      ),
      modified: govde.surum,
    });
    return { oku: yol('kisiler', kod) };
  };
};

const kurumDegistir: Hazirlayici = (kod, govde) => {
  const k = bul(crmDeposu().kurumlar, kod);
  return async () => {
    await guncelle('CRM Organization', belgeAdi('kurum', kod), {
      industry: k.sektor,
      modified: govde.surum,
    });
    return { oku: yol('kurumlar', kod) };
  };
};

const gorevSatiri = (kod: string): Sonuc => ({
  oku: '/crm/gorevler',
  sec: (g) => (g.gorevler as Array<{ kod: string }>).find((x) => x.kod === kod),
});

const gorevEkle: Hazirlayici = () => {
  const g = son(crmDeposu().gorevler);
  return async () => {
    const tur = g.kayit_turu as KayitTuru;
    const sahip =
      tur === 'aday' || tur === 'firsat'
        ? hamKayit(DOCTYPE[tur] as 'CRM Lead' | 'CRM Deal', g.kayit_kodu)
        : undefined;
    const kayit = await ekle('CRM Task', {
      title: g.baslik,
      due_date: `${g.bitis_tarihi} 09:00:00`,
      status: 'Todo',
      priority: 'Medium',
      assigned_to: sahip?.lead_owner ?? sahip?.deal_owner ?? null,
      reference_doctype: DOCTYPE[tur],
      reference_docname: belgeAdi(tur, g.kayit_kodu),
    });
    return gorevSatiri(String(kayit.name));
  };
};

const gorevDegistir: Hazirlayici = (kod, govde) => {
  const g = bul(crmDeposu().gorevler, kod);
  return async () => {
    await guncelle('CRM Task', kod, {
      status: g.durum === 'tamamlandi' ? 'Done' : 'Todo',
      modified: govde.surum,
    });
    return gorevSatiri(kod);
  };
};

const gorusmeEkle: Hazirlayici = () => {
  const h = son(crmDeposu().hareketler);
  return async () => {
    const tur = h.kayit_turu as KayitTuru;
    const kayit = await notEkle(
      tur,
      h.kayit_kodu,
      GORUSME_BASLIKLARI[h.tur as GorusmeTuru],
      h.ozet ?? '',
    );
    return {
      oku: yol(LISTE[tur], h.kayit_kodu),
      sec: (g) => (g.hareketler as Array<{ kod: string }>).find((x) => x.kod === kayit.name),
    };
  };
};

const notYaz: Hazirlayici = () => {
  const n = son(crmDeposu().notlar);
  return async () => {
    const tur = n.kayit_turu as KayitTuru;
    // Frappe başlıktaki HTML işaretlerini değiştirir. İçerik olduğu gibi durur.
    const baslik = n.metin
      .replace(/[<>&\s]+/g, ' ')
      .trim()
      .slice(0, 80)
      .trim();
    const kayit = await notEkle(tur, n.kayit_kodu, baslik, n.metin);
    return {
      oku: yol(LISTE[tur], n.kayit_kodu),
      sec: (g) => (g.notlar as Array<{ kod: string }>).find((x) => x.kod === kayit.name),
    };
  };
};

const YAZICILAR: ReadonlyArray<[yontem: string, desen: RegExp, hazirla: Hazirlayici]> = [
  ['POST', /^\/crm\/adaylar$/, adayEkle],
  ['PATCH', /^\/crm\/adaylar\/([^/]+)$/, adayDegistir],
  ['POST', /^\/crm\/adaylar\/([^/]+)\/donustur$/, adayDonustur],
  ['POST', /^\/crm\/firsatlar$/, firsatEkle],
  ['PATCH', /^\/crm\/firsatlar\/([^/]+)$/, firsatDegistir],
  ['POST', /^\/crm\/kisiler$/, kisiEkle],
  ['POST', /^\/crm\/kurumlar$/, kurumEkle],
  ['PATCH', /^\/crm\/kisiler\/([^/]+)$/, kisiDegistir],
  ['PATCH', /^\/crm\/kurumlar\/([^/]+)$/, kurumDegistir],
  ['POST', /^\/crm\/gorevler$/, gorevEkle],
  ['PATCH', /^\/crm\/gorevler\/([^/]+)$/, gorevDegistir],
  ['POST', /^\/crm\/hareketler$/, gorusmeEkle],
  ['POST', /^\/crm\/notlar$/, notYaz],
];

/**
 * İsteğe uyan hazırlayıcı. Yerel kurallar isteği kabul ettikten hemen sonra çağrılır.
 * Tanınmayan istek için `null` döner ve hiçbir şey yazılmaz.
 */
export function yaziciBul(yontem: string, adres: string): ((govde: Alanlar) => Yazici) | null {
  for (const [y, desen, hazirla] of YAZICILAR) {
    const eslesme = y === yontem ? desen.exec(adres) : null;
    if (eslesme) return (govde) => hazirla(decodeURIComponent(eslesme[1] ?? ''), govde);
  }
  return null;
}
