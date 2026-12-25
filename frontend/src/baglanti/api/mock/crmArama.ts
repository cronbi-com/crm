/**
 * CRM arama ucu. Tek aramayla adaylarda, fırsatlarda, kişilerde, kurumlarda ve tekliflerde arar.
 * Sonuçlarda yalnız kullanıcının görebildiği kayıtlar olur. Eşleşmeyi burası yapar, ön yüz süzmez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { adayGruplari, crmDeposu, kurumBul } from './crm';
import { durumEtiketi } from './durumGruplari';
import { ASAMALAR } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam } from './yardimci';

type Sonuc = Sema<'CrmAramaSonucu'>;

const EN_COK = 30;
const TUR_SIRASI: Record<Sonuc['tur'], number> = {
  aday: 1,
  firsat: 2,
  kisi: 3,
  kurum: 4,
  teklif: 5,
};
const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');
const asamaAdi = new Map(ASAMALAR.map((a) => [a.kod, a.ad]));

function bul(b: Baglam, aranan: string): Sonuc[] {
  const depo = crmDeposu();
  const q = kucuk(aranan);
  const uyar = (...alanlar: (string | null | undefined)[]) =>
    alanlar.some((alan) => alan && kucuk(alan).includes(q));
  const gorunenFirsat = (kod: string) => {
    const firsat = depo.firsatlar.find((f) => f.kod === kod);
    return firsat && gorebilir(b, firsat.sahip_kodu) ? firsat : null;
  };
  return [
    ...depo.adaylar
      .filter(
        (a) => gorebilir(b, a.sahip_kodu) && uyar(a.ad, a.kurum_adi, a.eposta, a.telefon, a.kod),
      )
      .map((a): Sonuc => ({
        tur: 'aday',
        kod: a.kod,
        ad: a.ad,
        aciklama: [a.kurum_adi, durumEtiketi(adayGruplari(a))].filter(Boolean).join(', '),
      })),
    ...depo.firsatlar
      .filter((f) => gorebilir(b, f.sahip_kodu) && uyar(f.ad, f.kod, kurumBul(f.kurum_kodu)?.ad))
      .map((f): Sonuc => ({
        tur: 'firsat',
        kod: f.kod,
        ad: f.ad,
        aciklama: [kurumBul(f.kurum_kodu)?.ad, asamaAdi.get(f.asama)].filter(Boolean).join(', '),
      })),
    ...depo.kisiler
      .filter((k) => gorebilir(b, k.sahip_kodu) && uyar(k.ad, k.eposta, k.telefon, k.kod))
      .map((k): Sonuc => ({
        tur: 'kisi',
        kod: k.kod,
        ad: k.ad,
        aciklama: [k.unvan, kurumBul(k.kurum_kodu)?.ad].filter(Boolean).join(', '),
      })),
    ...depo.kurumlar
      .filter((k) => gorebilir(b, k.sahip_kodu) && uyar(k.ad, k.kod))
      .map((k): Sonuc => ({
        tur: 'kurum',
        kod: k.kod,
        ad: k.ad,
        aciklama: [k.sektor, k.sehir].filter(Boolean).join(', '),
      })),
    ...depo.teklifler.flatMap((t): Sonuc[] => {
      const firsat = gorunenFirsat(t.firsat_kodu);
      return firsat && uyar(t.kod)
        ? [{ tur: 'teklif', kod: t.kod, ad: `${t.kod} numaralı teklif`, aciklama: firsat.ad }]
        : [];
    }),
  ].sort((x, y) => TUR_SIRASI[x.tur] - TUR_SIRASI[y.tur] || x.ad.localeCompare(y.ad, 'tr'));
}

export const crmAramaIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/ara`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim();
    if (q.length < 2) return hata(400, 'arama-kisa', 'En az 2 harf yazın.');
    const sonuclar = bul(b, q.slice(0, 80));
    return yanit({
      sonuclar: sonuclar.slice(0, EN_COK),
      toplam: sonuclar.length,
    } satisfies Sema<'CrmAramaSonuclari'>);
  }),
];
