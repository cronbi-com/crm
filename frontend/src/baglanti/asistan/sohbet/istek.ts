/**
 * Asistan isteği. Ant Design X 2 istek sınıfının bizim bağlantı noktamıza uyarlanmış hâlidir.
 *
 * Ant Design X `XRequest` sınıfı doğrudan bir adrese istek atar. Bizim asistanımız ise bir
 * bağlantı noktasıdır (`port.ts`). Bu sınıf `AbstractXRequestClass` sözleşmesini uygular.
 * Böylece `useXChat` isteği bizim portumuzla yürütür. Örnek sunucu ve gerçek sunucu aynı yoldan geçer.
 *
 * 2. sürüm port varsa:
 * 1. Çalışma başlar ve kodu alınır.
 * 2. Olaylar sıra numarasıyla gelir. Aynı ya da eski sıra yok sayılır.
 * 3. Her olaydan sonra çalışma kodu ve son sıra sekmenin oturum deposuna yazılır.
 * 4. Sayfa yenilenirse çalışma son sıradan sonra sürer.
 * 5. Kullanıcı durdurursa sunucuya iptal isteği gider.
 *
 * 2. sürüm yoksa 1. sürüm `sor` akışı kullanılır.
 * Her olaydan sonra `onUpdate` cevabın bütün görünümünü verir. Sınıf adım uydurmaz.
 */
import { AbstractXRequestClass } from '@ant-design/x-sdk';
import { ApiHatasi } from '../../api/istemci';
import type { AsistanKipi, KipliSoru } from '../olaylar';
import type { AsistanCalismaPortu, AsistanPortu } from '../port';
import { bosCevap, olayUygula, type CevapGorunumu } from './cevap';
import type { KayitliCalisma, SohbetGirdisi, SohbetParcasi, XSohbetMesaji } from './mesaj';

const KAYIT_ANAHTARI = 'sp-asistan-calisma';
/** Bu kadar süre olay gelmezse aşama "yavaş" olur. Milisaniyedir. */
export const YAVAS_SURESI = 8000;
/** İptal isteğinden sonra sunucu bu sürede kapatmazsa akış yerelde kesilir. */
const IPTAL_BEKLEME = 3000;

function depo(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function kayitMi(d: unknown): d is KayitliCalisma {
  if (typeof d !== 'object' || d === null) return false;
  const k = d as Record<string, unknown>;
  return (
    typeof k.oturum === 'string' &&
    typeof k.calismaKodu === 'string' &&
    typeof k.sonSira === 'number' &&
    typeof k.soru === 'string' &&
    typeof k.kip === 'string' &&
    typeof k.cevap === 'object' &&
    k.cevap !== null
  );
}

/** Oturuma ait yarım kalmış çalışmayı okur. Başka oturumun kaydı silinir. */
export function kayitliCalismaOku(oturum: string): KayitliCalisma | null {
  try {
    const ham = depo()?.getItem(KAYIT_ANAHTARI);
    if (!ham) return null;
    const kayit: unknown = JSON.parse(ham);
    if (!kayitMi(kayit) || kayit.oturum !== oturum) {
      depo()?.removeItem(KAYIT_ANAHTARI);
      return null;
    }
    // Eski sürümden kalan kayıtta yeni alanlar eksik olabilir. Boş cevapla tamamlanır.
    return { ...kayit, cevap: { ...bosCevap(), ...kayit.cevap } };
  } catch {
    return null;
  }
}

function kaydet(kayit: KayitliCalisma): void {
  try {
    depo()?.setItem(KAYIT_ANAHTARI, JSON.stringify(kayit));
  } catch {
    // Depo dolu ya da kapalı olabilir. Çalışma yine sürer. Yalnız yenilemeden sonra sürmez.
  }
}

/**
 * Kaydı siler. Çalışma kodu verilirse kayıt yalnız o çalışmanınsa silinir.
 * Böylece bir çalışma başka konuşmadaki çalışmanın kaydını silmez.
 */
function kayitSil(calismaKodu?: string): void {
  try {
    if (calismaKodu !== undefined) {
      const ham = depo()?.getItem(KAYIT_ANAHTARI);
      const kayit: unknown = ham ? JSON.parse(ham) : null;
      if (kayitMi(kayit) && kayit.calismaKodu !== calismaKodu) return;
    }
    depo()?.removeItem(KAYIT_ANAHTARI);
  } catch {
    // Depo kapalıysa silinecek kayıt da yoktur.
  }
}

/** `useXChat` bu adla gelen hatayı "durduruldu" (`abort`) sayar. */
function durdurmaHatasi(): Error {
  const hata = new Error('Cevap durduruldu.');
  hata.name = 'AbortError';
  return hata;
}

/** Yürüyen bütün istekler. Oturum değişince başka oturumun isteği kesilir. */
const yuruyenler = new Set<AsistanIstegi>();

/** Verilen oturumdan başka bir oturumun yürüyen isteğini keser. */
export function baskaOturumunIstekleriniKes(oturum: string | null): void {
  for (const istek of yuruyenler) {
    if (istek.oturum !== oturum) istek.kes();
  }
}

/** Herhangi bir istek yürüyor mu? Yarım çalışmayı sürdürmeden önce bakılır. */
export function istekYuruyorMu(): boolean {
  return yuruyenler.size > 0;
}

export class AsistanIstegi extends AbstractXRequestClass<
  SohbetGirdisi,
  SohbetParcasi,
  XSohbetMesaji
> {
  readonly #port: AsistanPortu;
  #yurutme: Promise<void> = Promise.resolve();
  #denetci: AbortController | null = null;
  #calismaKodu: string | null = null;
  /** Kullanıcı çalışma kodu gelmeden durdurdu. Kod gelince sunucuya iptal isteği gider. */
  #iptalIstendi = false;
  oturum: string | null = null;

  constructor(port: AsistanPortu) {
    // Adres yalnız sözleşme için verilir. İstek bu adrese gitmez. İstek porttan geçer.
    super('asistan://calisma', { manual: true });
    this.#port = port;
  }

  /** İstek bitince çözülen söz. Hata fırlatmaz. */
  get asyncHandler(): Promise<void> {
    return this.#yurutme;
  }
  get isTimeout(): boolean {
    return false;
  }
  get isStreamTimeout(): boolean {
    return false;
  }
  get isRequesting(): boolean {
    return this.#denetci !== null;
  }
  get manual(): boolean {
    return true;
  }

  run(girdi?: SohbetGirdisi): void {
    this.#yurutme = this.#yurut(girdi ?? {});
  }

  /**
   * Kullanıcı durdurur. 2. sürümde sunucuya iptal isteği gider.
   * Sunucu akışı "durduruldu" sonucuyla kapatır. Kapatmazsa akış kısa süre sonra yerelde kesilir.
   */
  abort(): void {
    const denetci = this.#denetci;
    if (!denetci) return;
    const kes = () => denetci.abort();
    const calisma = this.#port.calisma;
    if (!calisma || !this.oturum) {
      kes();
      return;
    }
    const zamanlayici = setTimeout(kes, IPTAL_BEKLEME);
    denetci.signal.addEventListener('abort', () => clearTimeout(zamanlayici), { once: true });
    // Çalışma kodu henüz gelmediyse iptal isteği kod gelince gider. Başlatma isteği kesilmez.
    // Kesilseydi sunucuda başlamış çalışma durdurulamazdı.
    if (!this.#calismaKodu) {
      this.#iptalIstendi = true;
      return;
    }
    calisma.iptalEt(this.#calismaKodu).catch(kes);
  }

  /**
   * Sunucuya sormadan yerelde keser. Oturum değişince kullanılır.
   * Yeni oturumun izniyle önceki oturumun çalışması durdurulamaz. Bu yüzden iptal isteği gitmez.
   */
  kes(): void {
    if (!this.#denetci) return;
    this.#denetci.abort();
    this.#kaydiSil();
  }

  /** Bu çalışmanın kaydını siler. Kod yoksa kayıt bu çalışmanın değildir. Silinmez. */
  #kaydiSil(): void {
    if (this.#calismaKodu) kayitSil(this.#calismaKodu);
  }

  async #yurut(girdi: SohbetGirdisi): Promise<void> {
    const geri = this.options.callbacks;
    const basliklar = new Headers();
    const parcalar: SohbetParcasi[] = [];
    const denetci = new AbortController();
    this.#denetci = denetci;
    this.#calismaKodu = null;
    this.#iptalIstendi = false;
    this.oturum = girdi.oturum ?? null;
    yuruyenler.add(this);
    const kip: AsistanKipi = girdi.devam?.kip ?? girdi.soru?.kip ?? 'sor';
    let cevap: CevapGorunumu = girdi.devam?.cevap ?? bosCevap();
    const yaz = (yeni: CevapGorunumu) => {
      cevap = yeni;
      const parca: SohbetParcasi = { kip, cevap: yeni };
      parcalar.push(parca);
      geri?.onUpdate?.(parca, basliklar);
    };
    try {
      const calisma = this.#port.calisma;
      if (calisma && this.oturum) {
        await this.#calismaYurut(calisma, girdi, this.oturum, denetci, () => cevap, yaz);
      } else if (girdi.soru) {
        for await (const olay of this.#port.sor(girdi.soru, { sinyal: denetci.signal })) {
          if (denetci.signal.aborted) break;
          yaz(olayUygula(cevap, olay));
        }
        if (denetci.signal.aborted) throw durdurmaHatasi();
      }
      geri?.onSuccess(parcalar, basliklar);
    } catch (hata) {
      if (denetci.signal.aborted) {
        geri?.onError(durdurmaHatasi());
      } else {
        geri?.onError(hata instanceof Error ? hata : new Error(String(hata)));
      }
    } finally {
      if (this.#denetci === denetci) this.#denetci = null;
      yuruyenler.delete(this);
      // `useXChat` hata cevabını bir sonraki adımda yazar. İsteği bekleyen kod onu da görsün.
      await Promise.resolve();
    }
  }

  async #calismaYurut(
    port: AsistanCalismaPortu,
    girdi: SohbetGirdisi,
    oturum: string,
    denetci: AbortController,
    cevapAl: () => CevapGorunumu,
    yaz: (c: CevapGorunumu) => void,
  ): Promise<void> {
    const devam = girdi.devam;
    const soru: KipliSoru | undefined = girdi.soru;
    const soruMetni = devam?.soru ?? soru?.metin ?? '';
    const kip: AsistanKipi = devam?.kip ?? soru?.kip ?? 'sor';
    let sonSira = devam?.sonSira ?? 0;
    let yavasZamanlayici: ReturnType<typeof setTimeout> | undefined;
    // Uzun süre olay gelmezse kullanıcıya yavaşlık söylenir. Adım uydurulmaz.
    const yavasKur = () => {
      clearTimeout(yavasZamanlayici);
      yavasZamanlayici = setTimeout(() => {
        const c = cevapAl();
        if (!c.bitti) yaz({ ...c, asama: 'yavas' });
      }, YAVAS_SURESI);
    };
    const durdurulduYaz = () =>
      yaz({ ...cevapAl(), bitti: true, asama: null, sonuc: 'durduruldu' });

    try {
      let calismaKodu: string;
      if (devam) {
        calismaKodu = devam.calismaKodu;
      } else if (soru) {
        ({ calismaKodu } = await port.baslat(soru, { sinyal: denetci.signal }));
      } else {
        return;
      }
      this.#calismaKodu = calismaKodu;
      if (this.#iptalIstendi) {
        port.iptalEt(calismaKodu).catch(() => denetci.abort());
      }
      yaz({ ...cevapAl(), calismaKodu });
      kaydet({ oturum, calismaKodu, sonSira, soru: soruMetni, kip, cevap: cevapAl() });
      yavasKur();
      for await (const { sira, olay } of port.devamEt(calismaKodu, sonSira, {
        sinyal: denetci.signal,
      })) {
        if (denetci.signal.aborted) break;
        if (sira <= sonSira) continue;
        sonSira = sira;
        yaz(olayUygula(cevapAl(), olay));
        yavasKur();
        if (cevapAl().bitti) break;
        kaydet({ oturum, calismaKodu, sonSira, soru: soruMetni, kip, cevap: cevapAl() });
      }
      this.#kaydiSil();
      if (denetci.signal.aborted && !cevapAl().bitti) {
        durdurulduYaz();
        throw durdurmaHatasi();
      }
      // Akış sunucunun "bitti" olayı olmadan kesildi. Bu yalnız kullanıcı durdurunca olur.
      if (!cevapAl().bitti) durdurulduYaz();
    } catch (hata) {
      if (denetci.signal.aborted) {
        this.#kaydiSil();
        if (!cevapAl().bitti) durdurulduYaz();
        throw hata;
      }
      // Bağlantı koptuysa kayıt kalır. Sayfa yenilenince çalışma yeniden denenir.
      if (!(hata instanceof ApiHatasi && hata.kod === 'akis-koptu')) this.#kaydiSil();
      throw hata;
    } finally {
      clearTimeout(yavasZamanlayici);
    }
  }
}
