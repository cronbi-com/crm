/**
 * Kayıttaki kişilerin uçları: kişi ekleme ve ana kişiyi değiştirme.
 * Aynı kurallar backend'de `crm/kayit_kisileri.py` dosyasındadır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  adayGruplari,
  aramaTelefonu,
  crmDeposu,
  denetimYaz,
  formAlanlari,
  firsatYazanBaglami,
  formuDogrula,
  govdeOku,
  kayitBul,
  metin,
  sade,
  sonrakiSurum,
  yazanBaglami,
} from './crm';
import { formFarklari } from './crmDenetimDegerleri';
import { bagliKisiler } from './crmEkler';
import { kartiVer, kartSatirlari } from './crmKart';
import { kisiOlustur } from './crmKayitEkleme';
import { birKez } from './crmTekrar';
import type { AdayKaydi, KisiKaydi } from './crmVeri';
import { numaraAnahtari, telefonGecerli } from './telefon';
import type { Sema } from './tipler';
import { API, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Satir = Sema<'CrmKayitKisisi'>;
type Bilgi = Pick<Satir, 'ad' | 'unvan' | 'telefon' | 'eposta'>;
const TURLER = ['aday', 'firsat', 'kurum'] as const;

const kisiBul = (kod: string) => crmDeposu().kisiler.find((k) => k.kod === kod);

function satir(b: Baglam, k: KisiKaydi, ana: boolean, kapali: boolean): Satir {
  return {
    kod: gorebilir(b, k.sahip_kodu) ? k.kod : null,
    ad: k.ad,
    unvan: k.unvan,
    telefon: k.telefon,
    eposta: k.eposta,
    arama_telefonu: kapali ? null : aramaTelefonu(b, 'kisi', k.kod),
    ana,
  };
}

/** Aday ya da fırsat sayfasındaki kişiler. Ana kişi en üsttedir. */
export function kisiSatirlari(b: Baglam, tur: 'aday' | 'firsat', kod: string): Satir[] {
  const kisiler = bagliKisiler(tur, kod).flatMap((k) => kisiBul(k) ?? []);
  if (tur === 'firsat') return kisiler.map((k, sira) => satir(b, k, sira === 0, false));
  const a = crmDeposu().adaylar.find((x) => x.kod === kod);
  if (!a) return [];
  const { ad, telefon, eposta } = a;
  const arama_telefonu = aramaTelefonu(null, 'aday', kod);
  const kapali = adayGruplari(a).arama === 'aramayin';
  return [
    { kod: null, ad, unvan: a.unvan ?? null, telefon, eposta, arama_telefonu, ana: true },
    ...kisiler.map((k) => satir(b, k, false, kapali)),
  ];
}

function ayniKisi(bir: Bilgi, iki: Pick<Bilgi, 'ad' | 'telefon' | 'eposta'>): boolean {
  const numara = numaraAnahtari(bir.telefon);
  const ayniNumara = numara !== '' && numara === numaraAnahtari(iki.telefon);
  if (ayniNumara && numara.startsWith('+905')) return true;
  const ayniEposta = Boolean(bir.eposta) && sade(bir.eposta) === sade(iki.eposta);
  return (ayniNumara || ayniEposta) && sade(bir.ad) === sade(iki.ad);
}

/** Sorumlunun kişisini bulur ya da açar. */
function bulYaDaAc(b: Baglam, alanlar: Bilgi, sahip: string, kurum: string | null) {
  const eski = crmDeposu().kisiler.find((k) => k.sahip_kodu === sahip && ayniKisi(alanlar, k));
  if (eski) return { kisi: eski, yeni: false };
  return { kisi: kisiOlustur(b, { ...alanlar, kurum_kodu: kurum }, sahip), yeni: true };
}

function bagla(tur: (typeof TURLER)[number], kayit: string, kisi: KisiKaydi): void {
  const depo = crmDeposu();
  if (bagliKisiler(tur, kayit).includes(kisi.kod)) return;
  if (tur === 'kurum') {
    kisi.kurum_kodu ??= kayit;
    return;
  }
  depo.kisiBaglari.push({ tur, kayit, kisi: kisi.kod });
  if (tur === 'firsat')
    kisi.kurum_kodu ??= depo.firsatlar.find((f) => f.kod === kayit)?.kurum_kodu ?? null;
}

function secilenKisi(a: AdayKaydi, govde: Record<string, unknown>): string | null | undefined {
  const kimlik = metin(govde.kart_kimligi);
  const kisiler = bagliKisiler('aday', a.kod);
  if (!kimlik) return kisiler.find((k) => k === govde.kisi_kodu);
  const kart = kartSatirlari(crmDeposu().ekler).find(
    (e) => e.kart.kimlik === kimlik && e.kayit_turu === 'aday' && e.kayit_kodu === a.kod,
  )?.kart;
  return kart?.ana ? null : kisiler.find((k) => k === kart?.kisi);
}

export const crmKayitKisisiIsleyicileri: HttpHandler[] = [
  http.post(
    `${API}/crm/kayit-kisileri`,
    birKez('kisi', async ({ request }) => {
      const govde = (await govdeOku(request)) ?? {};
      const b = govde.kayit_turu === 'firsat' ? firsatYazanBaglami() : yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const tur = TURLER.find((t) => t === govde.kayit_turu);
      if (!tur) return hata(400, 'alan-gecersiz', 'Kişinin ekleneceği kaydı gönderin.');
      const kod = String(govde.kayit_kodu);
      const kayit = kayitBul(tur, kod);
      if (!kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
      const sonuc = formuDogrula(b, 'kisi-duzenle', govde.alanlar);
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      const { ad, unvan, telefon, eposta } = sonuc.alanlar;
      if (!telefonGecerli(metin(telefon)))
        return hata(400, 'alan-gecersiz', 'Telefon alanını düzeltin.');
      const alanlar: Bilgi = {
        ad: String(ad),
        unvan: metin(unvan),
        telefon: metin(telefon),
        eposta: metin(eposta),
      };
      const depo = crmDeposu();
      const kart = metin(govde.kart_kimligi);
      const kartBurada = kartSatirlari(depo.ekler).some(
        (e) => e.kart.kimlik === kart && e.kayit_turu === tur && e.kayit_kodu === kod,
      );
      const a = tur === 'aday' ? depo.adaylar.find((x) => x.kod === kod) : undefined;
      const [ana] = a ? kisiSatirlari(b, 'aday', kod) : [];
      if (ana && ayniKisi(alanlar, ana)) {
        if (kart && kartBurada) depo.ekler = kartiVer(depo.ekler, kart, null);
        return yanit({ kisi: ana, yeni: false } satisfies Sema<'CrmEklenenKayitKisisi'>, 201);
      }
      const { kisi, yeni } = bulYaDaAc(b, alanlar, kayit.sahip, tur === 'kurum' ? kod : null);
      if (tur === 'kurum' && kisi.kurum_kodu && kisi.kurum_kodu !== kod) {
        return hata(
          409,
          'kisi-baska-kurumda',
          'Bu kişi başka bir kurumda kayıtlı. Kişinin sayfasını açıp kurumunu değiştirin.',
        );
      }
      bagla(tur, kod, kisi);
      if (kart && kartBurada) depo.ekler = kartiVer(depo.ekler, kart, kisi.kod);
      denetimYaz(b, 'kayit-ekleme', `“${kayit.ad}” kaydına “${kisi.ad}” adlı kişiyi ekledi.`, {
        kod,
        ad: kayit.ad,
      });
      const anaMi = tur === 'firsat' && bagliKisiler(tur, kod)[0] === kisi.kod;
      const kapali = a ? adayGruplari(a).arama === 'aramayin' : false;
      return yanit(
        { kisi: satir(b, kisi, anaMi, kapali), yeni } satisfies Sema<'CrmEklenenKayitKisisi'>,
        201,
      );
    }),
  ),

  http.post(
    `${API}/crm/adaylar/:kod/ana-kisi`,
    birKez('ana-kisi', async ({ params, request }) => {
      const b = yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const depo = crmDeposu();
      const a = depo.adaylar.find((x) => x.kod === String(params.kod));
      if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
      if (a.durum === 'donustu')
        return hata(409, 'durum-uygun-degil', 'Fırsata dönüşen adayın kişisi değişmez.');
      const govde = (await govdeOku(request)) ?? {};
      const sonuc = () =>
        yanit({ kisiler: kisiSatirlari(b, 'aday', a.kod) } satisfies Sema<'CrmKayitKisileri'>);
      const secilen = secilenKisi(a, govde);
      if (secilen === null) return sonuc();
      const kisi = secilen && kisiBul(secilen);
      if (!kisi) return hata(400, 'kisi-gecersiz', 'Bu kayıttaki kişilerden birini seçin.');
      const telefon = kisi.telefon ?? metin(govde.telefon);
      const eposta = kisi.eposta ?? metin(govde.eposta);
      if (!telefon && !eposta) {
        return hata(
          400,
          'iletisim-eksik',
          'Not ve randevu yazılacak kişinin telefonunu ya da e-postasını yazın.',
        );
      }
      const eskiAna: Bilgi = {
        ad: a.ad,
        unvan: a.unvan ?? null,
        telefon: a.telefon,
        eposta: a.eposta,
      };
      Object.assign(a, { ad: kisi.ad, unvan: kisi.unvan, telefon, eposta });
      // Sunucu adayı kaydeder. Sürüm bu yüzden değişir.
      a.surum = sonrakiSurum(a.surum);
      depo.kisiBaglari = depo.kisiBaglari.filter(
        (x) => !(x.tur === 'aday' && x.kayit === a.kod && x.kisi === kisi.kod),
      );
      const { kisi: eski } = bulYaDaAc(b, eskiAna, a.sahip_kodu, null);
      bagla('aday', a.kod, eski);
      const kartlar = kartSatirlari(depo.ekler).filter(
        (e) => e.kayit_turu === 'aday' && e.kayit_kodu === a.kod,
      );
      for (const { kart } of kartlar) {
        if (kart.kisi === kisi.kod) depo.ekler = kartiVer(depo.ekler, kart.kimlik, null);
        else if (kart.ana) depo.ekler = kartiVer(depo.ekler, kart.kimlik, eski.kod);
      }
      const { ad, unvan, telefon: telefonu, eposta: epostasi } = formAlanlari(b, 'aday-duzenle');
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${eskiAna.ad}” yerine “${a.ad}” adlı kişiyi ana kişi yaptı.`,
        a,
        formFarklari({ ad, unvan, telefon: telefonu, eposta: epostasi }, { ...eskiAna }, { ...a }),
      );
      return sonuc();
    }),
  ),
];
