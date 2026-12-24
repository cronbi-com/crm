/**
 * HTTP asistan uyarlayıcısı.
 *
 * Sunucunun `/asistan/sor` ucunu çağırır. Yapılı cevabı port olaylarına çevirir.
 * Örnek veri açıkken cevabı MSW üzerindeki örnek asistan verir.
 * Gerçek sunucu gelince bu uyarlayıcı değişmez. MCP uyarlayıcısı için
 * `docs/kararlar/0008-asistan-mcp-uyarlayicisi.md` belgesine bakın.
 *
 * Uyarlayıcı sahte ilerleme üretmez. Yalnız sunucunun bildirdiği adımlar olay olur.
 */
import type { ApiIstemcisi } from '../../api/istemci';
import { api } from '../../api/istemci';
import type { components } from '../../api/tipler';
import type { AracAdimiOlayi, AyrintiliBittiOlayi, KipliOneri } from '../olaylar';
import { soruKipi, uretimAdi } from '../olaylar';
import type {
  AsistanGeriBildirimi,
  AsistanKayitSonucu,
  AsistanSoruSecenekleri,
  AsistanBaglami,
  AsistanOlayi,
  AsistanPortu,
  AsistanSorusu,
} from '../port';

type Cevap = components['schemas']['AsistanCevabi'];

/** Uygulama içi yol mu? `//` ile başlayan adres başka siteye gider. */
function icYolMu(adres: string): boolean {
  return adres.startsWith('/') && !adres.startsWith('//');
}

function adimOlayi(adim: Cevap['adimlar'][number]): AracAdimiOlayi {
  return {
    tur: 'adim',
    arac: adim.arac,
    durum: adim.durum === 'hata' ? 'hata' : 'bitti',
    ozet: adim.aciklama,
    sira: adim.sira,
    girdi: adim.girdi ?? {},
    sonuc: adim.sonuc,
  };
}

/** Sunucu cevabını sıralı olaylara çevirir: adımlar, metin, kartlar, kaynaklar, bitti. */
export function cevabiOlaylaraCevir(cevap: Cevap): AsistanOlayi[] {
  const bitti: AyrintiliBittiOlayi = {
    tur: 'bitti',
    uretim: uretimAdi(cevap.uretim) ?? 'kural',
    zaman: cevap.zaman,
  };
  return [
    ...cevap.adimlar.map(adimOlayi),
    { tur: 'metin', parca: cevap.cevap },
    ...cevap.kartlar.map((kart): AsistanOlayi => ({
      tur: 'kart',
      katalogKimligi: kart.katalog_kimligi,
      veri: { baslik: kart.baslik, kaynak: kart.kaynak, zaman: kart.zaman, alanlar: kart.veri },
    })),
    ...cevap.kaynaklar.map((k): AsistanOlayi => ({
      tur: 'kaynak',
      baslik: k.baslik,
      adres: k.adres,
    })),
    bitti,
  ];
}

/** Sunucunun kabul ettiği en çok ekran kaydı. */
const EN_COK_KAYIT = 40;

export function istekGovdesi(soru: AsistanSorusu): components['schemas']['AsistanSorusu'] {
  const kapsam: components['schemas']['AsistanKapsami'] = {};
  const b = soru.baglam;
  if (b.ay) kapsam.ay = b.ay;
  if (b.ortakKodu) kapsam.ortak_kodu = b.ortakKodu;
  if (b.nesne) kapsam.nesne = { tur: b.nesne.tur, kimlik: b.nesne.kimlik };
  if (b.suzgec && Object.keys(b.suzgec).length > 0) kapsam.suzgec = { ...b.suzgec };
  if (b.kayitlar && b.kayitlar.length > 0) {
    kapsam.kayitlar = b.kayitlar.slice(0, EN_COK_KAYIT).map((k) => ({
      tur: k.tur,
      kimlik: k.kimlik,
      ...(k.konu ? { konu: k.konu } : {}),
    }));
  }
  return {
    soru: soru.metin,
    adres: b.ekranKimligi,
    kip: soruKipi(soru),
    kapsam,
    ...(soru.oncekiCalisma ? { onceki_calisma: soru.oncekiCalisma } : {}),
  };
}

export function httpAsistanOlustur(istemci: ApiIstemcisi = api): AsistanPortu {
  return {
    async oneriler(baglam: AsistanBaglami): Promise<KipliOneri[]> {
      const { data } = await istemci.GET('/asistan/oneriler', {
        params: {
          query: {
            adres: baglam.ekranKimligi,
            ...(baglam.ay ? { ay: baglam.ay } : {}),
            ...(baglam.nesne
              ? { nesne_turu: baglam.nesne.tur, nesne_kimligi: baglam.nesne.kimlik }
              : {}),
          },
        },
      });
      // Sıra sunucudan gelir. Ekran sırayı değiştirmez.
      return (data?.oneriler ?? []).map((o) => ({
        kimlik: o.kod,
        metin: o.soru,
        neden: o.neden,
        oncelik: o.oncelik,
        kaynak: o.kaynak,
        ...(o.kip ? { kip: o.kip } : {}),
        ...(o.adres && icYolMu(o.adres) ? { adres: o.adres } : {}),
      }));
    },

    async geriBildirim(bildirim: AsistanGeriBildirimi): Promise<void> {
      await istemci.POST('/asistan/geri-bildirim', {
        body: {
          mesaj: bildirim.mesaj,
          deger: bildirim.deger,
          ...(bildirim.neden ? { neden: bildirim.neden } : {}),
        },
      });
    },

    async kayitAra(
      sorgu: string,
      secenekler?: AsistanSoruSecenekleri,
    ): Promise<AsistanKayitSonucu[]> {
      const { data } = await istemci.GET('/asistan/arama', {
        params: { query: { q: sorgu } },
        ...(secenekler?.sinyal ? { signal: secenekler.sinyal } : {}),
      });
      // Başka siteye giden adres atılır. Kayıt yalnız uygulama içinde açılır.
      return (data?.sonuclar ?? []).filter((s) => icYolMu(s.adres));
    },

    async *sor(
      soru: AsistanSorusu,
      secenekler?: AsistanSoruSecenekleri,
    ): AsyncIterable<AsistanOlayi> {
      const { data } = await istemci.POST('/asistan/sor', {
        body: istekGovdesi(soru),
        ...(secenekler?.sinyal ? { signal: secenekler.sinyal } : {}),
      });
      if (!data) {
        throw new Error('Asistan boş cevap döndü.');
      }
      yield* cevabiOlaylaraCevir(data);
    },
  };
}
