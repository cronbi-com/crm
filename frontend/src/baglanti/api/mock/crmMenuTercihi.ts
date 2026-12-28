/**
 * Telefonun alt menüsü: 2. ve 3. sekmeyi kullanıcı seçer.
 *
 * Örnek API backend ile aynı kuralı uygular (`sales_partner_core/crm/menu_tercihi.py`).
 * Seçim kullanıcıya ve projeye özeldir. Örnek veri başa dönünce seçimler de silinir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, izinler } from './crm';
import type { Sema } from './tipler';
import { API, baglamAl, hata, yanit, type Baglam } from './yardimci';

type Ekran = Sema<'CrmMenuEkrani'>;
interface Tercih {
  sekmeler: Ekran[];
  surum: string;
}

const HAZIR: readonly Ekran[] = ['crm-adaylar', 'crm-firsatlar'];
/** Müşteri desteğinin günü taleple başlar. */
const DESTEK_HAZIR: readonly Ekran[] = ['crm-destek', 'crm-gorevler'];
const EKRANLAR: readonly Ekran[] = [
  'crm-adaylar',
  'crm-firsatlar',
  'crm-gorevler',
  'crm-kisiler',
  'crm-kurumlar',
  'crm-ara',
  'crm-bildirimler',
  'crm-destek',
  'crm-raporlar',
  'dashboard',
  'musteriler',
  'hakedis-aylar',
];
const HAKEDIS_EKRANLARI: ReadonlySet<Ekran> = new Set<Ekran>(['musteriler', 'hakedis-aylar']);

/** Kayıtlar örnek veri deposuna bağlıdır. Depo yenilenince eski kayıtlar da gider. */
const kayitlar = new WeakMap<object, Map<string, Tercih>>();

function depoKayitlari(): Map<string, Tercih> {
  const depo = crmDeposu();
  const var_ = kayitlar.get(depo) ?? new Map<string, Tercih>();
  kayitlar.set(depo, var_);
  return var_;
}

const anahtar = (b: Baglam) => `${b.proje}\n${b.oturum.kullanici.eposta}`;

function secenekler(b: Baglam): Ekran[] {
  const hakedis = b.hakedisGorur && (b.personel || b.ortakKodu !== null);
  const rapor = izinler(b).satis_raporu_gorebilir;
  return EKRANLAR.filter(
    (e) => (hakedis || !HAKEDIS_EKRANLARI.has(e)) && (rapor || e !== 'crm-raporlar'),
  );
}

function menuYaniti(b: Baglam) {
  const kayit = depoKayitlari().get(anahtar(b));
  return yanit({
    secenekler: secenekler(b),
    sekmeler: kayit?.sekmeler ?? [...(b.rol === 'destek' ? DESTEK_HAZIR : HAZIR)],
    surum: kayit?.surum ?? '0',
  } satisfies Sema<'CrmMenuTercihi'>);
}

const gecersiz = (mesaj: string) => hata(400, 'menu-gecersiz', mesaj);

export const crmMenuTercihiIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/menu-tercihi`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : menuYaniti(b);
  }),
  http.put(`${API}/crm/menu-tercihi`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json().catch(() => ({}))) as {
      sekmeler?: unknown;
      surum?: unknown;
    };
    const secilen = govde.sekmeler;
    if (!Array.isArray(secilen) || secilen.length !== 2) {
      return gecersiz('Alt menü için iki ekran seçin.');
    }
    if (secilen[0] === secilen[1]) return gecersiz('İki yer için ayrı ekranlar seçin.');
    const acik = secenekler(b);
    const sekmeler = acik
      .filter((e) => secilen.includes(e))
      .sort((x, y) => secilen.indexOf(x) - secilen.indexOf(y));
    if (sekmeler.length !== 2) {
      return gecersiz('Seçtiğiniz ekran size açık değil. Listeden başka bir ekran seçin.');
    }
    const eski = depoKayitlari().get(anahtar(b))?.surum ?? '0';
    if (govde.surum !== eski) {
      return hata(
        409,
        'surum-eski',
        'Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.',
      );
    }
    depoKayitlari().set(anahtar(b), { sekmeler, surum: String(Number(eski) + 1) });
    return menuYaniti(b);
  }),
];
