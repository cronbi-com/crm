import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { API, hata, HATALAR, personelBaglami, yanit, type Baglam } from './yardimci';
import { ayMetni } from './bicim';
import {
  govdeOku,
  kuralBul,
  kuralDurumu,
  nesneMi,
  paraMetni,
  sahipBaglami,
  senaryoHesapla,
  yururluktekiKural,
} from './kurallar';

function numarasi(no: string): number {
  return Number(no.replace(/^S-/, '')) || 0;
}

/** Senaryonun sonucunu tek cümleyle anlatır. */
function ozetCumlesi(turAdi: string, ilk: string, son: string, fark: number): string {
  const donem = `${ayMetni(ilk)} ile ${ayMetni(son)} arasında`;
  if (fark === 0) return `Bu taslak ${donem} ödenen toplamı değiştirmezdi.`;
  const yon = fark < 0 ? 'daha az' : 'daha fazla';
  const ortaklar = `${turAdi.toLocaleLowerCase('tr')} ortaklarına`;
  return `Bu taslakla ${donem} ${ortaklar} ${paraMetni(Math.abs(fark))} ${yon} ödenirdi.`;
}

/** "Bu neden böyle?" ucu için senaryo kaydı. Başka projenin senaryosu için `null` döner. */
export function senaryoKaydi(proje: Baglam['proje'], no: string): Sema<'Senaryo'> | null {
  return kuralDurumu().senaryolar.find((s) => s.no === no && s.proje === proje) ?? null;
}

export const senaryolarIsleyicileri: HttpHandler[] = [
  http.get(`${API}/senaryolar`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit({
      senaryolar: kuralDurumu()
        .senaryolar.filter((s) => s.proje === b.proje)
        .sort((x, y) => numarasi(y.no) - numarasi(x.no))
        .map((s) => ({
          no: s.no,
          baslik: s.baslik,
          durum: s.durum,
          tur: s.tur,
          ozet_cumlesi: s.ozet_cumlesi,
          kural_surumu: s.kural_surumu,
        })),
    } satisfies Sema<'SenaryoListesi'>);
  }),

  http.get(`${API}/senaryolar/:no`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const senaryo = kuralDurumu().senaryolar.find(
      (s) => s.no === String(params.no) && s.proje === b.proje,
    );
    if (!senaryo) return HATALAR.kayitYok();
    return yanit(structuredClone(senaryo) satisfies Sema<'Senaryo'>);
  }),

  /** Taslağı geçmiş veriyle dener. Örnek sunucu sonucu hemen hazırlar. */
  http.post(`${API}/senaryolar`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    if (
      !nesneMi(govde) ||
      typeof govde.tur !== 'string' ||
      typeof govde.surum !== 'number' ||
      !Number.isInteger(govde.surum) ||
      govde.surum < 1
    ) {
      return hata(400, 'istek-gecersiz', 'Türü ve sürüm numarasını gönderin.');
    }
    const d = kuralDurumu();
    const tur = d.turler.find((t) => t.kod === govde.tur);
    const kural = kuralBul(b.proje, String(govde.tur), govde.surum);
    if (!tur || !kural) return HATALAR.kayitYok();
    if (kural.durum !== 'taslak') {
      return hata(409, 'taslak-degil', 'Senaryo yalnız taslakla çalışır.');
    }
    const hesap = senaryoHesapla(b.proje, tur.kod, kural.surum);
    const yururlukte = yururluktekiKural(b.proje, tur.kod);
    const sonNo = Math.max(0, ...d.senaryolar.map((s) => numarasi(s.no)));
    const senaryo: Sema<'Senaryo'> = {
      no: `S-${String(sonNo + 1).padStart(4, '0')}`,
      baslik: `${tur.ad} sürüm ${kural.surum} taslağı`,
      aciklama: `Bu senaryo sürüm ${kural.surum} taslağını geçmiş veriyle dener. Sonucu yürürlükteki kuralla karşılaştırır.`,
      durum: 'tamamlandi',
      proje: b.proje,
      tur: tur.kod,
      eski_kural: yururlukte
        ? `Sürüm ${yururlukte.surum}: ${yururlukte.aciklama}`
        : 'Yürürlükte sürüm yok.',
      yeni_kural: `Sürüm ${kural.surum} taslağı: ${kural.aciklama}`,
      kural_surumu: kural.surum,
      ...hesap,
      ozet_cumlesi: ozetCumlesi(
        tur.ad,
        hesap.donem_baslangic,
        hesap.donem_bitis,
        hesap.toplam.fark,
      ),
    };
    d.senaryolar.push(senaryo);
    kural.son_senaryo_no = senaryo.no;
    return yanit(structuredClone(senaryo) satisfies Sema<'Senaryo'>, 202);
  }),
];
