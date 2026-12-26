/**
 * Örnek API'nin görüşme sonucu ve önceki/sıradaki aday uçları.
 * Aynı kurallar backend'de `crm/gorusme_sonucu.py` ve `crm/aday_sirasi.py` dosyalarındadır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  adayAyrintisi,
  adayGruplari,
  crmDeposu,
  denetimYaz,
  durumGorevleriniKapat,
  durumYaz,
  hareketEkle,
  govdeOku,
  listeSatirlari,
  sonrakiKod,
  suzulenAdaylar,
  takipCumlesi,
  takipGoreviAc,
  takipBasligi,
  yazanBaglami,
  yazanBilgisi,
  yeniNotSaati,
  type SonucBilgisi,
} from './crm';
import type { AdayKaydi } from './crmVeri';
import { durumBul } from './durumGruplari';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const TURLER: readonly string[] = ['arama', 'eposta', 'toplanti', 'ziyaret'];
const NOT_EN_UZUN = 1000;
const gecersiz = (mesaj: string) => hata(400, 'alan-gecersiz', mesaj);

function bilgiyiOku(
  proje: string,
  govde: Record<string, unknown>,
): (SonucBilgisi & { gorev: string | null }) | ReturnType<typeof hata> {
  const alanlar = [govde.not, govde.takip_tarihi, govde.gorusme_turu, govde.tamamlanan_gorev];
  if (!alanlar.every((x) => x === undefined || x === null || typeof x === 'string')) {
    return gecersiz('Bilgileri metin olarak gönderin.');
  }
  const [not, takip, tur, gorev] = alanlar.map((x) => (typeof x === 'string' && x.trim()) || null);
  if (!govde.durum && !not && !takip && !tur) {
    return gecersiz('Görüşmenin sonucunu seçin ya da not yazın.');
  }
  if (not && not.length > NOT_EN_UZUN) {
    return hata(400, 'not-uzun', 'Not en çok 1000 karakter olabilir.');
  }
  if (tur && !TURLER.includes(tur)) return gecersiz('Görüşme türünü listeden seçin.');
  if (takip) {
    const an = new Date(`${takip}T00:00:00Z`);
    if (Number.isNaN(an.getTime()) || an.toISOString().slice(0, 10) !== takip) {
      return gecersiz('Gün takvimde yok. Günü düzeltin.');
    }
    if (takip < meta.bugun) return gecersiz('Takip günü bugünden önce olamaz.');
    const durum = durumBul(proje, govde.grup as Sema<'CrmDurumGrubuKodu'>, govde.durum);
    if (durum?.sorular.some((s) => s.alan === 'tarih')) {
      return gecersiz('Bu durum günü kendi sorar. Takip gününü boş bırakın.');
    }
    if (durum?.kapatir) return gecersiz('Bu durum kaydı kapatır. Takip gününü boş bırakın.');
  }
  return {
    not: not ?? null,
    takip: takip ?? null,
    tur: (tur ?? null) as SonucBilgisi['tur'],
    gorev: gorev ?? null,
  };
}

function gorunenAday(b: Baglam, kod: unknown) {
  const a = crmDeposu().adaylar.find((x) => x.kod === String(kod));
  return a && gorebilir(b, a.sahip_kodu) ? a : null;
}

const komsu = (a: { kod: string; ad: string } | undefined): Sema<'CrmAdayKomsusu'> | null =>
  a ? { kod: a.kod, ad: a.ad } : null;

/** Kapanan adaya takip günü yazılmaz. */
const kapali = (a: AdayKaydi) =>
  a.durum === 'kayip' || a.durum === 'donustu' || adayGruplari(a).arama === 'aramayin';

export const crmGorusmeSonucuIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/adaylar/:kod/komsular`, ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const a = gorunenAday(b, params.kod);
    if (!a) return HATALAR.kayitYok();
    const liste = suzulenAdaylar(new URL(request.url).searchParams, listeSatirlari(b, 'aday'));
    if (liste instanceof HttpResponse) return liste;
    const sira = liste.findIndex((x) => x.kod === a.kod);
    return yanit({
      onceki: komsu(liste[sira - 1]),
      // Aday süzgeçten çıktıysa sıra -1 olur. O zaman sıradaki aday listenin ilk adayıdır.
      sonraki: komsu(liste[sira + 1]),
      sira: sira < 0 ? null : sira + 1,
      toplam: liste.length,
    } satisfies Sema<'CrmAdayKomsulari'>);
  }),

  http.post(`${API}/crm/adaylar/:kod/gorusme-sonucu`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const a = gorunenAday(b, params.kod);
    if (!a) return HATALAR.kayitYok();
    const depo = crmDeposu();
    const govde = (await govdeOku(request)) ?? {};
    const bilgi = bilgiyiOku(b.proje, govde);
    if (bilgi instanceof HttpResponse) return bilgi;
    const gorev = depo.gorevler.find((g) => g.kod === bilgi.gorev && g.kayit_kodu === a.kod);
    if (bilgi.gorev && !gorev) return HATALAR.kayitYok();
    if (!govde.durum && bilgi.takip && kapali(a)) {
      return hata(
        409,
        'aday-kapali',
        'Kapanan adaya takip günü yazılmaz. Önce adayın durumunu değiştirin.',
      );
    }
    const gorevBitir = () => {
      if (gorev && gorev.durum === 'acik') {
        gorev.durum = 'tamamlandi';
        gorev.tamamlanma_tarihi = meta.bugun;
      }
    };
    if (govde.durum) {
      const sonuc = durumYaz(b, a, govde, bilgi);
      if (!sonuc.ok) return sonuc;
      gorevBitir();
      return yanit(adayAyrintisi(b, a));
    }
    gorevBitir();
    if (bilgi.takip) {
      durumGorevleriniKapat(a.kod, false);
      takipGoreviAc(a, takipBasligi(a), bilgi.takip);
    }
    if (bilgi.not && !bilgi.takip && !bilgi.tur) {
      depo.notlar.push({
        kod: sonrakiKod(
          'NOT',
          depo.notlar.map((n) => n.kod),
        ),
        kayit_turu: 'aday',
        kayit_kodu: a.kod,
        metin: bilgi.not,
        yazan_kodu: b.ortakKodu ?? a.sahip_kodu,
        ...yazanBilgisi(b),
        tarih: meta.bugun,
        saat: yeniNotSaati(),
      });
      denetimYaz(b, 'kayit-degisikligi', `“${a.ad}” kaydına not yazdı.`, a);
    } else {
      const ozet = takipCumlesi(bilgi.takip);
      hareketEkle(b, 'aday', a.kod, a.sahip_kodu, {
        tur: bilgi.tur ?? 'not',
        ...(ozet ? { ozet } : {}),
        ...(bilgi.not ? { not_metni: bilgi.not, saat: yeniNotSaati() } : {}),
      });
      if (bilgi.tur) a.son_temas_tarihi = meta.bugun;
      denetimYaz(b, 'kayit-degisikligi', `“${a.ad}” adlı adaya görüşme sonucu yazdı.`, a);
    }
    return yanit(adayAyrintisi(b, a));
  }),
];
