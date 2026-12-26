import { crmDeposu } from '../api/mock/crm';
import { epostaAyarla } from './eposta';
import { semaUyarlayicisiAyarla } from '../api/mock/crmSema';
import type { HareketKaydi } from '../api/mock/crmVeri';
import type { Sema } from '../api/mock/tipler';
import { ortakHaritasi } from '../api/mock/veri';
import {
  adayKaydi,
  firsatKaydi,
  gorevKaydi,
  kisiKaydi,
  kurumKaydi,
  notuCoz,
  sahipKodu,
  SAHIPSIZ,
  type Durum,
} from './esleme';
import { cagir, listele, say, type Satir } from './istemci';
import { frappeOturumu, kullaniciDegisince } from './oturumBilgisi';
import { semayiUyarla } from './semalar';

/**
 * Frappe CRM kayıtlarını bellekteki depoya taşır.
 *
 * Kayıtların ham hâli burada durur. Depo her değişiklikte ham kayıtlardan yeniden kurulur.
 * İlk açılışta bütün kayıtlar okunur. Sonra yalnız değişenler okunur.
 * Kullanıcının göremediği kaydı Frappe hiç göndermez. Yetkiyi Frappe denetler.
 */
const ALANLAR = {
  'CRM Lead': [
    'name',
    'lead_name',
    'organization',
    'mobile_no',
    'phone',
    'email',
    'source',
    'status',
    'converted',
    'lead_owner',
  ],
  'CRM Deal': [
    'name',
    'lead_name',
    'organization',
    'contacts.contact as kisi',
    'contacts.is_primary as kisi_ana',
    'deal_value',
    'expected_deal_value',
    'expected_closure_date',
    'status',
    'lost_reason',
    'deal_owner',
  ],
  Contact: [
    'name',
    'first_name',
    'middle_name',
    'last_name',
    'designation',
    'company_name',
    'mobile_no',
    'phone',
    'email_id',
  ],
  'CRM Organization': ['name', 'organization_name', 'industry', 'territory'],
  'CRM Task': ['name', 'title', 'due_date', 'status', 'reference_doctype', 'reference_docname'],
  'FCRM Note': ['name', 'title', 'content', 'reference_doctype', 'reference_docname'],
} as const;
type Tur = keyof typeof ALANLAR;
const TURLER = Object.keys(ALANLAR) as Tur[];
const ORTAK_ALANLAR = ['owner', 'creation', 'modified'];

/** Bu süreden eski veri, okuma isteğinden önce tazelenir. */
const TAZELIK_MS = 20_000;
/** Silinen kayıtlar bu aralıkla aranır. */
const SAYIM_MS = 120_000;

export type Listeler = {
  adayDurumlari: Durum[];
  asamalar: Durum[];
  kaynaklar: string[];
  kayipNedenleri: string[];
  sektorler: string[];
};
type HamKullanici = { name: string; full_name?: string };

const bosListeler = (): Listeler => ({
  adayDurumlari: [],
  asamalar: [],
  kaynaklar: [],
  kayipNedenleri: [],
  sektorler: [],
});
const bosHam = () =>
  Object.fromEntries(TURLER.map((t) => [t, new Map<string, Satir>()])) as Record<
    Tur,
    Map<string, Satir>
  >;

let ham = bosHam();
let kullanicilar: HamKullanici[] = [];
let listeler = bosListeler();
let ihtiyacNotlari = new Map<string, string>();
let sonEsitleme = 0;
let sonSayim = 0;
let suren: Promise<void> | null = null;
/** Kullanıcı değişince artar. Eski kullanıcının süren okuması sonuç yazamaz. */
let nesil = 0;

export const crmListeleri = (): Listeler => listeler;
export const ihtiyacNotu = (tur: string, kod: string): string | undefined =>
  ihtiyacNotlari.get(`${tur}:${kod}`);
/** Kaydın Frappe'deki ham hâli. */
export const hamKayit = (tur: Tur, kod: string): Satir | undefined => ham[tur].get(kod);
export const hamKayitlar = (tur: Tur): Satir[] => [...ham[tur].values()];
export const hamKaydiSil = (tur: Tur, kod: string): void => {
  ham[tur].delete(kod);
};

export function sifirla(): void {
  nesil += 1;
  ham = bosHam();
  kullanicilar = [];
  listeler = bosListeler();
  ihtiyacNotlari = new Map();
  sonEsitleme = 0;
  sonSayim = 0;
  suren = null;
  depoyuKur();
}

async function oku(tur: Tur, sonra?: string): Promise<Satir[]> {
  const satirlar = await listele(
    tur,
    [...ALANLAR[tur], ...ORTAK_ALANLAR],
    sonra ? [['modified', '>=', sonra]] : [],
  );
  // Uygulama eski kaydın önce geldiğini varsayar.
  const an = (s: Satir) => String(s.creation);
  satirlar.sort((x, y) => (an(x) < an(y) ? -1 : an(x) > an(y) ? 1 : 0));
  if (tur !== 'CRM Deal') return satirlar;
  // Her bağlı kişi ayrı satır gelir. Fırsatın asıl kişisi seçilir.
  const tekil = new Map<string, Satir>();
  for (const s of satirlar) {
    const ad = String(s.name);
    if (!tekil.has(ad) || s.kisi_ana === 1) tekil.set(ad, s);
  }
  return [...tekil.values()];
}

const enSon = (satirlar: Iterable<Satir>): string | undefined => {
  let son = '';
  for (const s of satirlar) if (String(s.modified) > son) son = String(s.modified);
  return son || undefined;
};

/** Depoyu ham kayıtlardan yeniden kurar. Yarım kalan yerel değişiklik böylece silinir. */
export function depoyuKur(): void {
  const depo = crmDeposu();
  const adlar = new Map(kullanicilar.map((k) => [k.name, k.full_name || k.name]));
  const kisiAdi = (kod: string) => (kod === 'Guest' ? 'Web formu' : (adlar.get(kod) ?? kod));
  const satirlar = <T>(tur: Tur, cevir: (s: Satir) => T): T[] => [...ham[tur].values()].map(cevir);

  depo.adaylar = satirlar('CRM Lead', (s) => adayKaydi(s, listeler.adayDurumlari));
  depo.firsatlar = satirlar('CRM Deal', (s) => firsatKaydi(s, listeler.asamalar));
  depo.kisiler = satirlar('Contact', kisiKaydi);
  depo.kurumlar = satirlar('CRM Organization', kurumKaydi);
  depo.gorevler = satirlar('CRM Task', gorevKaydi).filter((g) => g !== null);

  const hareketler: Array<{ an: string; h: HareketKaydi }> = [];
  for (const [tur, kayitTuru] of [
    ['CRM Lead', 'aday'],
    ['CRM Deal', 'firsat'],
  ] as const) {
    for (const s of ham[tur].values()) {
      const acan = String(s.owner ?? '');
      hareketler.push({
        an: String(s.creation),
        h: {
          kod: `KYT-${String(s.name)}`,
          kayit_turu: kayitTuru,
          kayit_kodu: String(s.name),
          tur: 'kayit',
          yapan_kodu: sahipKodu(acan),
          personel_adi: kisiAdi(acan),
          personel_eposta: acan,
          tarih: String(s.creation).slice(0, 10),
        },
      });
    }
  }
  ihtiyacNotlari = new Map();
  const ihtiyaclar = new Map<string, string>();
  const temaslar = new Map<string, string>();
  depo.notlar = [];
  for (const s of ham['FCRM Note'].values()) {
    const cozulen = notuCoz(s, kisiAdi);
    if (cozulen?.tur === 'not') depo.notlar.push(cozulen.not);
    else if (cozulen?.tur === 'ihtiyac') {
      const anahtar = `${cozulen.kayit_turu}:${cozulen.kayit_kodu}`;
      ihtiyacNotlari.set(anahtar, String(s.name));
      if (cozulen.metin) ihtiyaclar.set(anahtar, cozulen.metin);
    } else if (cozulen?.tur === 'gorusme') {
      const { hareket } = cozulen;
      hareketler.push({ an: String(s.creation), h: hareket });
      const anahtar = `${hareket.kayit_turu}:${hareket.kayit_kodu}`;
      if (hareket.tarih > (temaslar.get(anahtar) ?? '')) temaslar.set(anahtar, hareket.tarih);
    }
  }
  for (const a of depo.adaylar) {
    a.ihtiyac = ihtiyaclar.get(`aday:${a.kod}`) ?? null;
    a.son_temas_tarihi = temaslar.get(`aday:${a.kod}`) ?? null;
  }
  for (const f of depo.firsatlar) f.ihtiyac = ihtiyaclar.get(`firsat:${f.kod}`) ?? null;
  depo.hareketler = hareketler
    .sort((x, y) => (x.an < y.an ? -1 : x.an > y.an ? 1 : 0))
    .map(({ h }) => h);

  // Örnek uygulamanın öteki bütün kayıtları boşalır. Ekranda örnek veri kalmaz.
  depo.teklifler = [];
  depo.teklifBaglantilari = [];
  depo.randevular = [];
  depo.randevuBaglantilari = [];
  depo.ekler = [];
  depo.urunler = [];
  depo.hazirYanitlar = [];
  depo.odemeBildirimleri = [];
  depo.kullanicilar = [];
  depo.talepler = [];
  depo.talepMesajlari = [];
  depo.denetim = [];
  depo.ozelAlanlar = [];
  depo.bildirimler = [];
  depo.baglantilar = [];
  epostaAyarla();

  ortakHaritasi.clear();
  const sorumlular = [
    [SAHIPSIZ, 'Atanmadı'],
    ...kullanicilar.map((k) => [sahipKodu(k.name), kisiAdi(k.name)]),
  ] as Array<[string, string]>;
  // Listede olmayan eski sorumlunun adı da görünsün diye kodu yazılır.
  for (const k of [...depo.adaylar, ...depo.firsatlar]) {
    if (!sorumlular.some(([kod]) => kod === k.sahip_kodu)) {
      sorumlular.push([k.sahip_kodu, k.sahip_kodu.slice('segika-'.length)]);
    }
  }
  for (const [kod, ad] of sorumlular) {
    ortakHaritasi.set(kod, { kod, ad, proje: 'segika' } as Sema<'Ortak'>);
  }
}

async function tamYukle(buNesil: number): Promise<void> {
  const adlar = (tur: string) =>
    listele(tur, ['name']).then((liste) => liste.map((s) => String(s.name)));
  const durumlar = (tur: string) =>
    listele(tur, ['name', 'type', 'position']).then((liste) =>
      liste
        .sort((x, y) => Number(x.position) - Number(y.position))
        .map((s): Durum => ({ ad: String(s.name), tur: String(s.type ?? '') })),
    );
  const [adayDurumlari, asamalar, kaynaklar, kayipNedenleri, sektorler, kisiler, ...kayitlar] =
    await Promise.all([
      durumlar('CRM Lead Status'),
      durumlar('CRM Deal Status'),
      adlar('CRM Lead Source'),
      adlar('CRM Lost Reason'),
      adlar('CRM Industry'),
      cagir('crm.api.session.get_users'),
      ...TURLER.map((tur) => oku(tur)),
    ]);
  if (buNesil !== nesil) return;
  listeler = {
    adayDurumlari,
    asamalar,
    kaynaklar,
    kayipNedenleri,
    sektorler: sektorler.sort((x, y) => x.localeCompare(y, 'tr')),
  };
  const [butunKisiler, crmKisileri] = Array.isArray(kisiler) ? (kisiler as unknown[]) : [];
  const liste = Array.isArray(crmKisileri) ? crmKisileri : butunKisiler;
  kullanicilar = Array.isArray(liste) ? (liste as HamKullanici[]) : [];
  TURLER.forEach((tur, i) => {
    ham[tur] = new Map((kayitlar[i] ?? []).map((s) => [String(s.name), s]));
  });
  sonSayim = Date.now();
}

async function degisenleriYukle(buNesil: number, sayimla: boolean): Promise<void> {
  const parcalar = await Promise.all(TURLER.map((tur) => oku(tur, enSon(ham[tur].values()))));
  if (buNesil !== nesil) return;
  TURLER.forEach((tur, i) => {
    for (const s of parcalar[i] ?? []) ham[tur].set(String(s.name), s);
  });
  if (!sayimla) return;
  const sayilar = await Promise.all(TURLER.map((tur) => say(tur)));
  const farkli = TURLER.filter((tur, i) => sayilar[i] !== ham[tur].size);
  const tam = await Promise.all(farkli.map((tur) => oku(tur)));
  if (buNesil !== nesil) return;
  farkli.forEach((tur, i) => {
    ham[tur] = new Map((tam[i] ?? []).map((s) => [String(s.name), s]));
  });
  sonSayim = Date.now();
}

async function calistir(): Promise<void> {
  const buNesil = nesil;
  if (sonEsitleme === 0) await tamYukle(buNesil);
  else await degisenleriYukle(buNesil, Date.now() - sonSayim > SAYIM_MS);
  if (buNesil !== nesil) return;
  sonEsitleme = Date.now();
}

/**
 * Veriyi gerekirse tazeler. `zorla` yazmadan sonra kullanılır.
 * Aynı anda gelen istekler tek okumayı bekler. Depoyu çağıran kurar.
 */
export async function esitle(zorla = false): Promise<void> {
  if (suren) {
    await suren;
    if (!zorla) return;
  }
  if (!zorla && Date.now() - sonEsitleme < TAZELIK_MS) return;
  const bu = calistir().finally(() => {
    if (suren === bu) suren = null;
  });
  suren = bu;
  await bu;
}

semaUyarlayicisiAyarla((form, sema) => {
  const oturum = frappeOturumu();
  const yalnizSahip =
    oturum && oturum.aktifRol !== 'sahip'
      ? { kod: sahipKodu(oturum.kullanici.eposta), ad: oturum.kullanici.ad }
      : null;
  return semayiUyarla(form, sema, listeler.sektorler, yalnizSahip);
});
kullaniciDegisince(sifirla);
