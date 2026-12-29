// @vitest-environment node
/**
 * Kabul cümlesi: Denetim satırı değişen bilginin adını formdaki gibi yazar.
 * Eski ve yeni değer sunucudaki `denetim_degerleri.py` kurallarıyla okunacak hâldedir.
 * Silme ve geri alma ayrı bir işlem türüdür. Silinen kaydın kodu ve adı satırda yazar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { degerMetni } from './crmDenetimDegerleri';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const yol = (kod: string) => ({ path: { kod } });
const satirlar = async () => (await api.GET('/crm/denetim-kaydi')).data?.kayitlar ?? [];
/** Son satırın değişiklikleri: alanın adı, eski değer ve yeni değer. */
const sonDegisen = async () =>
  (await satirlar())[0]?.degisiklikler.map((d) => [d.alan, d.eski, d.yeni]);
function bul<T>(liste: readonly T[], uyar: (x: T) => boolean = () => true): T {
  const bulunan = liste.find(uyar);
  if (!bulunan) throw new Error('Örnek kayıt yok');
  return bulunan;
}

describe('değerin okunacak hâli', () => {
  it('seçimi adıyla, günü ay adıyla, tutarı lirayla yazar', () => {
    expect(degerMetni({ title: 'Kaynak', 'x-etiketler': { fuar: 'Fuar' } }, 'fuar')).toBe('Fuar');
    expect(degerMetni({ title: 'Gün', format: 'date' }, '2026-12-29')).toBe('29 Aralık 2026');
    expect(degerMetni({ title: 'Tutar (₺)' }, 42000)).toBe('42.000 ₺');
    expect(degerMetni({ title: 'KDV yüzdesi' }, 7.5)).toBe('7,5');
    expect(degerMetni({ title: 'Hatırlatma' }, false)).toBe('Hayır');
    expect(degerMetni({ title: 'Not' }, '')).toBeNull();
  });
});

describe('örnek API: eski ve yeni değer', () => {
  it('adayın durum gruplarını grubun adıyla yazar', async () => {
    const aday = bul(crmDeposu().adaylar, (a) => a.durum === 'yeni');
    await api.POST('/crm/adaylar/{kod}/durum', {
      params: yol(aday.kod),
      body: { grup: 'arama', durum: 'gorusuldu', surum: aday.surum },
    });
    expect(await sonDegisen()).toEqual([['Arama', 'Aranacak', 'Görüşüldü']]);
  });

  it('adayın genel durumunu ve satış temsilcisini ayrı satırlarda yazar', async () => {
    const aday = bul(crmDeposu().adaylar, (a) => a.kod === 'ADY-0005');
    await api.PATCH('/crm/adaylar/{kod}', {
      params: yol(aday.kod),
      body: { durum: 'kayip', surum: aday.surum },
    });
    const baska = bul(crmDeposu().adaylar, (a) => a.sahip_kodu !== aday.sahip_kodu).sahip_kodu;
    expect((await sonDegisen())?.[0]).toEqual(['Adayın durumu', expect.any(String), 'Kayıp']);
    await api.PATCH('/crm/adaylar/{kod}', {
      params: yol(aday.kod),
      body: { sahip_kodu: baska, surum: aday.surum },
    });
    expect((await sonDegisen())?.[0]?.[0]).toBe('Satış temsilcisi');
  });

  it('kaybedilen fırsatın nedenini aşamayla birlikte yazar', async () => {
    const firsat = bul(crmDeposu().firsatlar, (f) => f.asama === 'teklif');
    await api.PATCH('/crm/firsatlar/{kod}', {
      params: yol(firsat.kod),
      body: { asama: 'kaybedildi', kayip_nedeni: 'fiyat', surum: firsat.surum },
    });
    expect(await sonDegisen()).toEqual([
      ['Aşama', expect.any(String), 'Kaybedildi'],
      ['Fırsat neden kaybedildi?', null, 'Fiyat yüksek geldi'],
    ]);
  });

  it('fırsatın, kişinin ve kurumun özel alanını formdaki adıyla yazar', async () => {
    const depo = crmDeposu();
    for (const hedef of ['firsat', 'kisi', 'kurum'] as const) {
      depo.ozelAlanlar.push({
        anahtar: `ozel_${hedef}`,
        etiket: `Ek bilgi ${hedef}`,
        tur: 'evet-hayir',
        hedef,
        secenekler: [],
        zorunlu: false,
        etkin: true,
      } as unknown as (typeof depo.ozelAlanlar)[number]);
    }
    const firsat = bul(depo.firsatlar, (f) => f.asama === 'teklif');
    const kisi = bul(depo.kisiler);
    const kurum = bul(depo.kurumlar);
    const f = (await api.GET('/crm/firsatlar/{kod}', { params: yol(firsat.kod) })).data;
    await api.PATCH('/crm/firsatlar/{kod}', {
      params: yol(firsat.kod),
      body: {
        alanlar: { ...f?.firsat.form_degerleri, tutar: 42000, ozel_firsat: true },
        surum: firsat.surum,
      },
    });
    expect(await sonDegisen()).toEqual([
      ['Tutar (₺)', expect.stringContaining('₺'), '42.000 ₺'],
      ['Ek bilgi firsat', null, 'Evet'],
    ]);
    const ki = (await api.GET('/crm/kisiler/{kod}', { params: yol(kisi.kod) })).data;
    await api.PATCH('/crm/kisiler/{kod}', {
      params: yol(kisi.kod),
      body: { alanlar: { ...ki?.kisi.form_degerleri, ozel_kisi: false }, surum: kisi.surum ?? '1' },
    });
    expect(await sonDegisen()).toEqual([['Ek bilgi kisi', null, 'Hayır']]);
    const ku = (await api.GET('/crm/kurumlar/{kod}', { params: yol(kurum.kod) })).data;
    await api.PATCH('/crm/kurumlar/{kod}', {
      params: yol(kurum.kod),
      body: {
        alanlar: { ...ku?.kurum.form_degerleri, ozel_kurum: true },
        surum: kurum.surum ?? '1',
      },
    });
    expect(await sonDegisen()).toEqual([['Ek bilgi kurum', null, 'Evet']]);
  });

  it('görevin durumunu, gününü ve bilgilerini yazar', async () => {
    const gorev = bul(crmDeposu().gorevler, (g) => g.durum === 'acik' && !g.durum_gorevi);
    const eskiBaslik = gorev.baslik;
    const params = yol(gorev.kod);
    await api.PATCH('/crm/gorevler/{kod}', {
      params,
      body: { bitis_tarihi: '2026-12-29', surum: gorev.surum },
    });
    expect(await sonDegisen()).toEqual([['Görevin günü', expect.any(String), '29 Aralık 2026']]);
    await api.PATCH('/crm/gorevler/{kod}', {
      params,
      body: {
        alanlar: {
          baslik: 'Yeni başlık',
          bitis_tarihi: gorev.bitis_tarihi,
          hatirlatma: gorev.hatirlatma,
        },
        surum: gorev.surum,
      },
    });
    expect(await sonDegisen()).toEqual([['Görev', eskiBaslik, 'Yeni başlık']]);
    await api.PATCH('/crm/gorevler/{kod}', {
      params,
      body: { durum: 'tamamlandi', surum: gorev.surum },
    });
    expect(await sonDegisen()).toEqual([['Görevin durumu', 'Açık', 'Tamamlandı']]);
  });

  it('görüşmenin türünü ve notun bütün metnini yazar', async () => {
    const depo = crmDeposu();
    const { data: h } = await api.POST('/crm/hareketler', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0005',
        alanlar: { tur: 'arama', ozet: 'Fiyat sordu.' },
      },
    });
    if (!h) throw new Error('Görüşme yazılmadı');
    await api.PATCH('/crm/hareketler/{kod}', {
      params: yol(h.kod),
      body: { alanlar: { tur: 'ziyaret', ozet: 'Fiyat sordu.' }, surum: h.surum ?? '1' },
    });
    expect(await sonDegisen()).toEqual([['Nasıl görüştünüz?', 'Telefon', 'Ziyaret']]);

    const n = bul(depo.notlar);
    n.metin = `${'Uzun not. '.repeat(40)}Salı arayın.`;
    const yeni = n.metin.replace('Salı', 'Cuma');
    const eski = n.metin;
    await api.PATCH('/crm/notlar/{kod}', {
      params: yol(n.kod),
      body: { metin: yeni, surum: n.surum ?? '1' },
    });
    expect(await sonDegisen()).toEqual([['Not', eski, yeni]]);
  });

  it('talebin durumunu, önceliğini, konusunu ve sorumlusunu yazar', async () => {
    const t = bul(crmDeposu().talepler, (x) => x.durum === 'acik' && x.sorumlu_kodu === null);
    const params = yol(t.kod);
    await api.POST('/crm/destek/talepler/{kod}/ustlen', { params });
    expect(await sonDegisen()).toEqual([['Sorumlu', null, 'Murat Bey']]);
    const oncelik = t.oncelik === 'yuksek' ? 'dusuk' : 'yuksek';
    await api.PATCH('/crm/destek/talepler/{kod}', { params, body: { oncelik, surum: t.surum } });
    expect((await sonDegisen())?.[0]?.[0]).toBe('Öncelik');
    await api.PATCH('/crm/destek/talepler/{kod}', {
      params,
      body: { durum: 'cozuldu', surum: t.surum },
    });
    expect((await sonDegisen())?.[0]?.slice(0, 2)).toEqual(['Talebin durumu', 'Açık']);
    const a = (await api.GET('/crm/destek/talepler/{kod}', { params })).data;
    const kategori = t.kategori === 'satis-oncesi' ? 'satis-sonrasi' : 'satis-oncesi';
    await api.PATCH('/crm/destek/talepler/{kod}', {
      params,
      body: { alanlar: { ...a?.form_degerleri, kategori }, surum: t.surum },
    });
    expect((await sonDegisen())?.[0]?.[0]).toBe('Talep hangi konuda?');
  });

  it('ürünün fiyatını ve açık olup olmadığını yazar', async () => {
    const u = bul(crmDeposu().urunler, (x) => x.etkin);
    const satir = (await api.GET('/crm/urunler')).data?.urunler.find((x) => x.kod === u.kod);
    await api.PATCH('/crm/urunler/{kod}', {
      params: yol(u.kod),
      body: { alanlar: { ...satir?.form_degerleri, birim_fiyat: 1234.5 }, surum: u.surum },
    });
    expect(await sonDegisen()).toEqual([
      ['Birim fiyat (₺)', expect.stringContaining('₺'), '1.234,50 ₺'],
    ]);
    await api.PATCH('/crm/urunler/{kod}', {
      params: yol(u.kod),
      body: { etkin: false, surum: u.surum },
    });
    expect(await sonDegisen()).toEqual([['Ürünün durumu', 'Açık', 'Kapalı']]);
  });

  it('teklifin durumunu, kalemlerini ve fırsata işlenen tutarı yazar', async () => {
    const depo = crmDeposu();
    const t = bul(depo.teklifler, (x) => x.durum === 'gonderildi');
    const firsat = bul(depo.firsatlar, (f) => f.kod === t.firsat_kodu);
    const params = yol(t.kod);
    await api.PATCH('/crm/teklifler/{kod}', { params, body: { durum: 'kabul', surum: t.surum } });
    expect(await sonDegisen()).toEqual([['Teklifin durumu', 'Gönderildi', 'Kabul edildi']]);
    await api.POST('/crm/teklifler/{kod}/firsata-isle', {
      params,
      body: { surum: t.surum, firsat_surumu: firsat.surum, tutar: 55555 },
    });
    expect(await sonDegisen()).toEqual([
      ['Aşama', expect.any(String), 'Kazanıldı'],
      ['Tutar (₺)', expect.stringContaining('₺'), '55.555 ₺'],
    ]);
    const taslak = bul(depo.teklifler, (x) => x.durum === 'taslak');
    const kalem = bul(taslak.kalemler);
    await api.PUT('/crm/teklifler/{kod}', {
      params: yol(taslak.kod),
      body: {
        surum: taslak.surum,
        alanlar: {
          para_birimi: taslak.para_birimi,
          gecerlilik_tarihi: taslak.gecerlilik_tarihi,
          sunum: taslak.sunum ?? 'toplam',
          kalemler: [
            { urun_kodu: kalem.urun_kodu, miktar: 7, iskonto_yuzdesi: 5, kapsam: 'Aylık' },
          ],
        },
      } as never,
    });
    const kalemler = (await sonDegisen())?.find((d) => d[0] === 'Kalemler');
    expect(kalemler?.[2]).toMatch(
      /^7 adet .+, birim fiyatı [\d.,]+ ₺, iskontosu yüzde 5, kapsamı Aylık$/,
    );
  });
});

describe('örnek API: silme ve geri alma', () => {
  it('silinen kaydın kodunu ve adını yazar, değer yazmaz', async () => {
    const aday = bul(crmDeposu().adaylar, (a) => a.kod === 'ADY-0002');
    const { data } = await api.DELETE('/crm/adaylar/{kod}', {
      params: { ...yol(aday.kod), query: { surum: aday.surum } },
    });
    const beklenen = {
      eylem: 'silme',
      eylem_adi: 'Silme ve geri alma',
      kayit_kodu: aday.kod,
      kayit_adi: aday.ad,
      degisiklikler: [],
    };
    expect((await satirlar())[0]).toMatchObject({ ...beklenen, kayit_baglantisi: null });
    await api.POST('/crm/silinenler/{silinen_kod}/geri-al', {
      params: { path: { silinen_kod: data?.silinen_kod ?? '' } },
    });
    expect((await satirlar())[0]).toMatchObject(beklenen);
    expect((await satirlar())[0]?.cumle).toContain(`“${aday.ad}” adlı aday kaydını geri aldı.`);
    const suzulen = await api.GET('/crm/denetim-kaydi', { params: { query: { eylem: 'silme' } } });
    expect(suzulen.data?.toplam).toBe(2);
  });

  it('silinen notun metnini yazmaz, notun durduğu kaydı yazar', async () => {
    const n = bul(crmDeposu().notlar, (x) => x.kayit_turu === 'aday');
    const ust = bul(crmDeposu().adaylar, (a) => a.kod === n.kayit_kodu);
    await api.DELETE('/crm/notlar/{kod}', {
      params: { ...yol(n.kod), query: { surum: n.surum ?? '1' } },
    });
    const satir = (await satirlar())[0];
    expect([satir?.eylem, satir?.kayit_kodu, satir?.kayit_adi]).toEqual(['silme', ust.kod, ust.ad]);
    expect(satir?.cumle).toContain(`“${ust.ad}” kaydındaki notu sildi.`);
    expect(JSON.stringify(satir)).not.toContain(n.metin.slice(0, 20));
  });

  it('ayar satırı değer taşımaz', async () => {
    const ayar = await api.GET('/crm/denetim-kaydi', { params: { query: { eylem: 'ayar' } } });
    expect(ayar.data?.kayitlar.length).toBeGreaterThan(0);
    expect(ayar.data?.kayitlar.every((k) => k.degisiklikler.length === 0)).toBe(true);
  });
});
