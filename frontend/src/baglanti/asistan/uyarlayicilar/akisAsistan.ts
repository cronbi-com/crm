/**
 * Akış asistan uyarlayıcısı. Bağlantı noktasının 2. sürümünü uygular.
 *
 * 1. `POST /asistan/calismalar` çalışmayı başlatır. Sunucu `202` ve çalışma kodunu döner.
 * 2. `GET /asistan/calismalar/{kod}/olaylar?sonra=` olayları SSE akışı olarak verir.
 * 3. `POST /asistan/calismalar/{kod}/iptal` çalışmayı durdurur.
 *
 * Akış koparsa uyarlayıcı son sıradan sonra yeniden bağlanır. Aynı sıra iki kez verilmez.
 * Uyarlayıcı sahte adım üretmez. Bilinmeyen olay türü atılır.
 * 1. sürüm işleri (`oneriler` ve `sor`) HTTP uyarlayıcısından gelir ve değişmez.
 */
import type { ApiIstemcisi } from '../../api/istemci';
import { api, ApiHatasi } from '../../api/istemci';
import type { components } from '../../api/tipler';
import {
  beklemeSuresi,
  bekle,
  EN_COK_DENEME,
  EN_UZUN_SESSIZLIK_MS,
  YOKLAMA_ARALIGI_MS,
} from '../akis/yenidenBaglan';
import { sseCerceveleri } from '../akis/sseCozucu';
import type { AracAdimiOlayi, AyrintiliBittiOlayi } from '../olaylar';
import type {
  AsistanAsamasi,
  AsistanCalismaPortu,
  AsistanOlayi,
  AsistanPortu,
  AsistanSoruSecenekleri,
  AsistanSorusu,
  SiraliAsistanOlayi,
} from '../port';
import { httpAsistanOlustur, istekGovdesi } from './httpAsistan';

type AkisOlayi = components['schemas']['AsistanAkisOlayi'];

type Nesne = Record<string, unknown>;
const nesneMi = (d: unknown): d is Nesne =>
  typeof d === 'object' && d !== null && !Array.isArray(d);
const metinMi = (d: unknown): d is string => typeof d === 'string';
const metinSozluguMu = (d: unknown): d is Record<string, string> =>
  nesneMi(d) && Object.values(d).every(metinMi);

const ASAMALAR: readonly string[] = ['kuyrukta', 'calisiyor', 'bekliyor'];
const KARAR_TURLERI: readonly string[] = ['onay', 'secim', 'eksik_bilgi'];
const SONUCLAR: readonly string[] = ['tamam', 'durduruldu', 'hata'];

function adimCevir(adim: unknown): AracAdimiOlayi | null {
  if (!nesneMi(adim) || typeof adim.adim_no !== 'number' || !metinMi(adim.arac)) return null;
  if (!metinMi(adim.aciklama)) return null;
  const durum =
    adim.durum === 'basladi'
      ? 'basladi'
      : adim.durum === 'hata'
        ? 'hata'
        : adim.durum === 'tamamlandi'
          ? 'bitti'
          : null;
  if (!durum) return null;
  return {
    tur: 'adim',
    arac: adim.arac,
    durum,
    ozet: adim.aciklama,
    sira: adim.adim_no,
    girdi: metinSozluguMu(adim.girdi) ? adim.girdi : {},
    sonuc: metinMi(adim.sonuc) ? adim.sonuc : '',
  };
}

/** Sunucunun bir olayını port olayına çevirir. Tanınmayan ya da bozuk olay `null` olur. */
export function akisOlayiniCevir(ham: unknown): SiraliAsistanOlayi | null {
  if (!nesneMi(ham) || typeof ham.sira !== 'number' || !Number.isInteger(ham.sira)) return null;
  const o = ham as Partial<AkisOlayi> & Nesne;
  const sira = ham.sira;
  const sar = (olay: AsistanOlayi | null): SiraliAsistanOlayi | null =>
    olay ? { sira, olay } : null;
  switch (o.tur) {
    case 'calisma_basladi':
      return sar(
        metinMi(o.calisma_kodu) ? { tur: 'calisma_basladi', calismaKodu: o.calisma_kodu } : null,
      );
    case 'durum':
      return sar(
        metinMi(o.asama) && ASAMALAR.includes(o.asama)
          ? { tur: 'durum', asama: o.asama as AsistanAsamasi }
          : null,
      );
    case 'adim':
      return sar(adimCevir(o.adim));
    case 'metin':
      return sar(metinMi(o.parca) ? { tur: 'metin', parca: o.parca } : null);
    case 'kaynak': {
      const k: unknown = o.kaynak;
      if (!nesneMi(k) || !metinMi(k.baslik) || !metinMi(k.adres)) return null;
      return sar({
        tur: 'kaynak',
        baslik: k.baslik,
        adres: k.adres,
        ...(metinMi(k.tur) ? { kaynakTuru: k.tur } : {}),
      });
    }
    case 'kart': {
      const k: unknown = o.kart;
      if (!nesneMi(k) || !metinMi(k.katalog_kimligi)) return null;
      // Veri burada doğrulanmaz. Ekran onu kart kataloğuyla doğrular.
      return sar({
        tur: 'kart',
        katalogKimligi: k.katalog_kimligi,
        veri: { baslik: k.baslik, kaynak: k.kaynak, zaman: k.zaman, alanlar: k.veri },
      });
    }
    case 'karar_gerekli': {
      const k: unknown = o.karar;
      if (!nesneMi(k) || !metinMi(k.karar_kodu) || !metinMi(k.ozet) || !metinMi(k.adres))
        return null;
      if (
        !metinMi(k.karar_turu) ||
        !KARAR_TURLERI.includes(k.karar_turu) ||
        !metinMi(k.eylem_metni)
      ) {
        return null;
      }
      return sar({
        tur: 'karar_gerekli',
        kararKodu: k.karar_kodu,
        kararTuru: k.karar_turu as 'onay' | 'secim' | 'eksik_bilgi',
        ozet: k.ozet,
        adres: k.adres,
        eylemMetni: k.eylem_metni,
      });
    }
    case 'hata': {
      const h: unknown = o.hata;
      if (!nesneMi(h) || !metinMi(h.kod) || !metinMi(h.mesaj)) return null;
      return sar({
        tur: 'hata',
        kod: h.kod,
        mesaj: h.mesaj,
        yenidenDenenebilir: h.yeniden_denenebilir === true,
      });
    }
    case 'bitti': {
      const b: unknown = o.bitti;
      if (!nesneMi(b)) return sar({ tur: 'bitti' });
      const sonuc = metinMi(b.sonuc) && SONUCLAR.includes(b.sonuc) ? b.sonuc : 'tamam';
      if ((b.uretim === 'kural' || b.uretim === 'yapay_zeka') && metinMi(b.zaman)) {
        const bitti: AyrintiliBittiOlayi = {
          tur: 'bitti',
          uretim: b.uretim,
          zaman: b.zaman,
          sonuc: sonuc as AyrintiliBittiOlayi['sonuc'] & string,
        };
        return sar(bitti);
      }
      return sar({ tur: 'bitti', sonuc: sonuc as 'tamam' });
    }
    default:
      return null;
  }
}

let anahtarSayaci = 0;
/** Çift gönderimi önleyen anahtar. Her çağrıda yenidir. */
function istekAnahtari(): string {
  anahtarSayaci += 1;
  const rastgele = globalThis.crypto?.randomUUID?.();
  return rastgele ?? `istek-${Date.now()}-${anahtarSayaci}`;
}

function akisKoptu(): ApiHatasi {
  return new ApiHatasi('akis-koptu', 'Cevabın bağlantısı koptu. Lütfen yeniden deneyin.', 0);
}

export function akisCalismasiOlustur(istemci: ApiIstemcisi = api): AsistanCalismaPortu {
  return {
    async baslat(soru: AsistanSorusu, secenekler?: AsistanSoruSecenekleri) {
      const { data } = await istemci.POST('/asistan/calismalar', {
        body: istekGovdesi(soru),
        params: { header: { 'Idempotency-Key': istekAnahtari() } },
        ...(secenekler?.sinyal ? { signal: secenekler.sinyal } : {}),
      });
      if (!data) throw new Error('Asistan çalışması başlatılamadı.');
      return { calismaKodu: data.kod };
    },

    async *devamEt(calismaKodu: string, sonSira: number, secenekler?: AsistanSoruSecenekleri) {
      const sinyal = secenekler?.sinyal;
      let son = sonSira;
      let deneme = 0;
      let oneri: number | undefined;
      let sonHaber = Date.now();
      while (!sinyal?.aborted) {
        try {
          const { data: govde } = await istemci.GET('/asistan/calismalar/{kod}/olaylar', {
            params: { path: { kod: calismaKodu }, query: { sonra: son } },
            headers: { Accept: 'text/event-stream' },
            parseAs: 'stream',
            ...(sinyal ? { signal: sinyal } : {}),
          });
          if (!govde) throw akisKoptu();
          for await (const cerceve of sseCerceveleri(govde)) {
            if (cerceve.yenidenDene !== undefined) oneri = cerceve.yenidenDene;
            let ham: unknown;
            try {
              ham = JSON.parse(cerceve.veri);
            } catch {
              continue;
            }
            const olay = akisOlayiniCevir(ham);
            if (!olay || olay.sira <= son) continue;
            son = olay.sira;
            sonHaber = Date.now();
            yield olay;
            if (olay.olay.tur === 'bitti') return;
          }
          // Akış düzgün kapandı. Çalışma sürüyorsa sunucu yeniden sorulur.
          deneme = 0;
          if (sinyal?.aborted) return;
          if (Date.now() - sonHaber > EN_UZUN_SESSIZLIK_MS) throw akisKoptu();
          await bekle(Math.max(YOKLAMA_ARALIGI_MS, oneri ?? 0), sinyal);
          continue;
        } catch (hata) {
          if (sinyal?.aborted) return;
          // İstemci hatası yeniden denemeyle düzelmez. Örneğin yetki yoksa hemen hata verilir.
          if (hata instanceof ApiHatasi && hata.durum >= 400 && hata.durum < 500) throw hata;
          if (Date.now() - sonHaber > EN_UZUN_SESSIZLIK_MS) throw hata;
        }
        if (sinyal?.aborted) return;
        deneme += 1;
        if (deneme > EN_COK_DENEME) throw akisKoptu();
        await bekle(beklemeSuresi(deneme, oneri), sinyal);
      }
    },

    async iptalEt(calismaKodu: string) {
      await istemci.POST('/asistan/calismalar/{kod}/iptal', {
        params: { path: { kod: calismaKodu } },
      });
    },
  };
}

/** 1. sürüm işlerini ve 2. sürüm çalışmasını birlikte veren uyarlayıcı. */
export function akisAsistanOlustur(istemci: ApiIstemcisi = api): AsistanPortu {
  return { ...httpAsistanOlustur(istemci), calisma: akisCalismasiOlustur(istemci) };
}
