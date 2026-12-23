/**
 * CRM aboneliği: plan, bitiş günü ve elle alınan ödemeler.
 *
 * Örnek API sunucu gibi davranır:
 * - Ekranı işletme sahibi ve muhasebe görür. Ödemeyi yalnız işletme sahibi bildirir.
 * - Bildirim "onay bekliyor" durumunda açılır. Sahip ya da muhasebe onaylar ya da reddeder.
 * - Onay bitiş gününü bir dönem uzatır ve aboneliği etkin yapar. Süre dolmuşsa dönem bugünden başlar.
 * - Karar verilmiş bildirim değişmez. Aynı dekont numarası ikinci kez bildirilemez.
 * - Ödeme sağlayıcısı yoktur. Kart bilgisi istenmez ve tutulmaz.
 * - Abonelik ve ödeme bildirimleri projeye özeldir. Başka projenin ödemesi 404 alır.
 *   Dekont numarası projenin içinde tektir. Öteki projedeki aynı numara engel olmaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih, kurussuzTutarMetni } from './bicim';
import { crmDeposu, denetimYaz, izinliBaglam, sonrakiKod, sonrakiSurum, SURUM_ESKI } from './crm';
import { formSemasi, semaylaDogrula } from './crmSema';
import type { AbonelikKaydi, OdemeBildirimiKaydi } from './crmYonetimVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam, type OrnekYanit } from './yardimci';

const BOS_SECENEK = { kurumlar: [], kisiler: [] };
const DONEM_ADLARI: Record<AbonelikKaydi['donem'], string> = { aylik: 'Aylık', yillik: 'Yıllık' };
const DONEM_AYLARI: Record<AbonelikKaydi['donem'], number> = { aylik: 1, yillik: 12 };
const DURUM_ADLARI: Record<AbonelikKaydi['durum'], string> = {
  deneme: 'Deneme',
  etkin: 'Etkin',
  'odeme-bekliyor': 'Ödeme bekliyor',
  askida: 'Askıda',
};
const ODEME_DURUM_ADLARI: Record<OdemeBildirimiKaydi['durum'], string> = {
  'onay-bekliyor': 'Onay bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
};

/** Ekranı işletme sahibi ve muhasebe görür. Öteki roller 403 alır. */
function abonelikBaglami(): Baglam | OrnekYanit {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  return b.rol === 'sahip' || b.rol === 'muhasebe' ? b : HATALAR.yetkiYok();
}

/** Tarihe ay ekler. Hedef ayda o gün yoksa ayın son günü alınır. */
function ayEkle(tarih: string, ay: number): string {
  const [yil = 0, ayNo = 1, gun = 1] = tarih.split('-').map(Number);
  const hedef = new Date(Date.UTC(yil, ayNo - 1 + ay, 1));
  const sonGun = new Date(
    Date.UTC(hedef.getUTCFullYear(), hedef.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return [
    hedef.getUTCFullYear(),
    String(hedef.getUTCMonth() + 1).padStart(2, '0'),
    String(Math.min(gun, sonGun)).padStart(2, '0'),
  ].join('-');
}

function durumCumlesi(a: AbonelikKaydi): string {
  const gun = haftaGunluTarih(a.bitis_tarihi);
  switch (a.durum) {
    case 'deneme':
      return `Deneme süreniz ${gun} günü biter.`;
    case 'etkin':
      return `Aboneliğiniz etkin. Abonelik ${gun} günü biter.`;
    case 'odeme-bekliyor':
      return `Aboneliğinizin süresi ${gun} günü doldu. Ödemenizi bekliyoruz.`;
    case 'askida':
      return 'Aboneliğiniz askıda. Ödeme onaylanınca abonelik yeniden açılır.';
  }
}

function odemeSatiri(o: OdemeBildirimiKaydi): Sema<'CrmAbonelikOdemesi'> {
  const tutar = kurussuzTutarMetni(o.tutar);
  const karar = o.durum === 'onaylandi' ? 'onayladı' : 'reddetti';
  return {
    kod: o.kod,
    odeme_tarihi: o.odeme_tarihi,
    tutar: o.tutar,
    dekont_no: o.dekont_no,
    aciklama: o.aciklama,
    durum: o.durum,
    durum_adi: ODEME_DURUM_ADLARI[o.durum],
    cumle: `${o.bildiren_adi} ${haftaGunluTarih(o.odeme_tarihi)} günü ${tutar} ödediğini bildirdi. Dekont numarası ${o.dekont_no}.`,
    karar_cumlesi:
      o.karar_veren_adi && o.karar_tarihi
        ? `${o.karar_veren_adi} ödemeyi ${haftaGunluTarih(o.karar_tarihi)} günü ${karar}.`
        : null,
    // Bu ekranı gören iki rol de karar verebilir. Karar verilmiş bildirim değişmez.
    karar_verilebilir: o.durum === 'onay-bekliyor',
    surum: o.surum,
  };
}

function abonelikYaniti(b: Baglam): Sema<'CrmAbonelik'> {
  const depo = crmDeposu();
  const a = depo.abonelik;
  // Kullanıcı listesi projeye özeldir. Yalnız bu projenin etkin kullanıcıları sayılır.
  const etkin = depo.kullanicilar.filter((k) => k.durum === 'etkin').length;
  const bekleyen = depo.odemeBildirimleri.filter((o) => o.durum === 'onay-bekliyor').length;
  return {
    ...a,
    donem_adi: DONEM_ADLARI[a.donem],
    durum_adi: DURUM_ADLARI[a.durum],
    cumleler: [
      `Planınız ${a.plan_adi} planıdır. Bu plan en çok ${a.kullanici_siniri} kullanıcıya izin verir.`,
      `Şu an ${etkin} etkin kullanıcınız var.`,
      durumCumlesi(a),
      `Ödeme ${DONEM_ADLARI[a.donem].toLocaleLowerCase('tr')} yapılır. Bir dönemin tutarı ${kurussuzTutarMetni(a.donem_tutari)} olur.`,
      ...(bekleyen > 0 ? [`${bekleyen} ödeme bildirimi onay bekliyor.`] : []),
    ],
    odemeler: [...depo.odemeBildirimleri]
      .sort((x, y) => y.kod.localeCompare(x.kod))
      .map(odemeSatiri),
    bildirebilir: b.rol === 'sahip',
  };
}

async function govdeOku(request: Request): Promise<Record<string, unknown>> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : {};
}

export const crmAbonelikIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/abonelik`, () => {
    const b = abonelikBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit(abonelikYaniti(b));
  }),

  http.post(`${API}/crm/abonelik/odemeler`, async ({ request }) => {
    const b = abonelikBaglami();
    if (b instanceof HttpResponse) return b;
    if (b.rol !== 'sahip') return HATALAR.yetkiYok();
    const govde = await govdeOku(request);
    const alanlar =
      typeof govde.alanlar === 'object' && govde.alanlar !== null
        ? (govde.alanlar as Record<string, unknown>)
        : {};
    const sonuc = semaylaDogrula(formSemasi('odeme-bildirimi', BOS_SECENEK), alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const odemeTarihi = String(sonuc.alanlar.odeme_tarihi);
    if (odemeTarihi > meta.bugun) {
      return hata(400, 'tarih-ileride', 'Ödeme günü bugünden sonra olamaz.');
    }
    const dekont = String(sonuc.alanlar.dekont_no);
    const depo = crmDeposu();
    if (depo.odemeBildirimleri.some((o) => o.dekont_no === dekont && o.durum !== 'reddedildi')) {
      return hata(409, 'dekont-var', 'Bu dekont numarasıyla bir bildirim zaten var.');
    }
    const yeni: OdemeBildirimiKaydi = {
      kod: sonrakiKod(
        'ODM',
        depo.odemeBildirimleri.map((o) => o.kod),
      ),
      odeme_tarihi: odemeTarihi,
      tutar: Number(sonuc.alanlar.tutar),
      dekont_no: dekont,
      aciklama: typeof sonuc.alanlar.aciklama === 'string' ? sonuc.alanlar.aciklama : null,
      durum: 'onay-bekliyor',
      surum: '1',
      bildiren_adi: b.oturum.kullanici.ad,
      karar_veren_adi: null,
      karar_tarihi: null,
    };
    depo.odemeBildirimleri.push(yeni);
    denetimYaz(b, 'odeme', `${kurussuzTutarMetni(yeni.tutar)} tutarında ödeme bildirdi.`);
    return yanit(abonelikYaniti(b), 201);
  }),

  http.patch(`${API}/crm/abonelik/odemeler/:kod`, async ({ params, request }) => {
    const b = izinliBaglam('odeme_onaylayabilir');
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const odeme = depo.odemeBildirimleri.find((o) => o.kod === String(params.kod));
    if (!odeme) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const karar = govde.karar;
    if (karar !== 'onayla' && karar !== 'reddet') {
      return hata(400, 'karar-gecersiz', 'Karar onayla ya da reddet olmalı.');
    }
    if (govde.surum !== odeme.surum) return SURUM_ESKI();
    if (odeme.durum !== 'onay-bekliyor') {
      return hata(409, 'karar-verildi', 'Bu ödeme için daha önce karar verildi.');
    }
    odeme.durum = karar === 'onayla' ? 'onaylandi' : 'reddedildi';
    odeme.karar_veren_adi = b.oturum.kullanici.ad;
    odeme.karar_tarihi = meta.bugun;
    odeme.surum = sonrakiSurum(odeme.surum);
    if (karar === 'onayla') {
      // Süre dolmuşsa yeni dönem bugünden başlar. Dolmamışsa bitiş gününe eklenir.
      const a = depo.abonelik;
      const baslangic = a.bitis_tarihi < meta.bugun ? meta.bugun : a.bitis_tarihi;
      a.bitis_tarihi = ayEkle(baslangic, DONEM_AYLARI[a.donem]);
      a.durum = 'etkin';
    }
    denetimYaz(
      b,
      'odeme',
      `${odeme.kod} numaralı ödemeyi ${karar === 'onayla' ? 'onayladı' : 'reddetti'}.`,
    );
    return yanit(abonelikYaniti(b));
  }),
];
