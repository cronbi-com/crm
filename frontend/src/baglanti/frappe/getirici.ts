import { getResponse, type HttpHandler } from 'msw';
import { API_KOKU, ApiHatasi } from '../api/istemci';
import { crmDeposu, crmIsleyicileri } from '../api/mock/crm';
import { crmAktarimIsleyicileri } from '../api/mock/crmAktarim';
import { crmAramaIsleyicileri } from '../api/mock/crmArama';
import { crmEpostaIsleyicileri } from '../api/mock/crmEposta';
import { crmGorunumIsleyicileri } from '../api/mock/crmGorunum';
import { crmTemsilciRaporuIsleyicileri } from '../api/mock/crmTemsilciRaporu';
import { crmIsCizelgesiIsleyicileri } from '../api/mock/crmIsCizelgesi';
import { crmIzinIsleyicileri } from '../api/mock/crmIzin';
import { crmKayitEklemeIsleyicileri } from '../api/mock/crmKayitEkleme';
import { crmListeHunisiIsleyicileri } from '../api/mock/crmListeHunisi';
import type { Sema } from '../api/mock/tipler';
import { epostaGonder, oncekiGonderim, taslaklariYaz } from './eposta';
import { depoyuKur, esitle } from './esitleme';
import { frappeOturumu } from './oturumBilgisi';
import { crmKayitliGorunumIsleyicileri } from '../api/mock/crmKayitliGorunum';
import { gorunumleriTarayicidaSakla } from './kayitliGorunumler';
import { sonBakilanlariTarayicidaSakla } from './sonBakilanlar';
import { yaziciBul, type Sonuc } from './yazma';

/**
 * Uygulamanın `/api/v1/*` isteklerini Frappe CRM ile yanıtlar.
 *
 * Okuma: kayıtlar Frappe'den belleğe alınır. Liste, sayı ve toplamları yerel motor hesaplar.
 * Yazma: yerel motor isteği denetler. Geçerse kayıt Frappe'ye yazılır, kayıtlar yeniden okunur ve
 * yanıt Frappe'deki gerçek kayıttan verilir. Frappe kabul etmezse yerel değişiklik silinir.
 */
const ISLEYICILER: HttpHandler[] = [
  ...crmIsleyicileri,
  ...crmGorunumIsleyicileri,
  ...crmTemsilciRaporuIsleyicileri,
  ...crmIsCizelgesiIsleyicileri,
  ...crmListeHunisiIsleyicileri,
  ...crmAramaIsleyicileri,
  ...crmKayitEklemeIsleyicileri,
  ...crmKayitliGorunumIsleyicileri,
  ...crmIzinIsleyicileri,
  ...crmAktarimIsleyicileri,
  ...crmEpostaIsleyicileri,
];

sonBakilanlariTarayicidaSakla();
gorunumleriTarayicidaSakla();

/** Yanıtlanan okuma uçları. Listede olmayan uç 404 döner. */
const OKUMA =
  /^\/crm\/(sema\/(aday|eposta|firsat|firsat-duzenle|kisi|kisi-duzenle|kurum|kurum-duzenle|gorev|gorusme|donusum|kayip)|(adaylar|firsatlar|kisiler|kurumlar)(\/[^/]+)?|gorevler|sorumlular|izinler|mukerrerler|gruplar|durum-gruplari|liste-alanlari|liste-ozeti|aday-hunisi|sayim|rapor(\/(temsilciler|temsilci-kayitlari))?|huni|pivot|takvim|is-cizelgesi|liste-hunisi|ara|disa-aktar|eposta\/(secenekler|imza))$/;

const json = (govde: unknown, durum: number) =>
  new Response(JSON.stringify(govde), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
const hataYaniti = (h: ApiHatasi) => json({ kod: h.kod, mesaj: h.mesaj }, h.durum);
const kayitYok = () => new ApiHatasi('kayit-yok', 'Aradığınız kayıt bulunamadı.', 404);

/** İşleri sıraya koyar. Yarım kalan yerel değişikliği başka istek görmez. */
function siraKur() {
  let son: Promise<unknown> = Promise.resolve();
  return function sirada<T>(is: () => Promise<T>): Promise<T> {
    const sonuc = son.then(is, is);
    son = sonuc.catch(() => undefined);
    return sonuc;
  };
}
const yerelSira = siraKur();
const yazmaSirasi = siraKur();

async function yerelYanit(istek: Request): Promise<Response> {
  return (await getResponse(ISLEYICILER, istek)) ?? hataYaniti(kayitYok());
}

async function tazele(zorla = false): Promise<void> {
  await esitle(zorla);
  await yerelSira(async () => depoyuKur());
}

async function yaz(istek: Request, adres: string): Promise<Response> {
  const hazirla = yaziciBul(istek.method, adres);
  if (!hazirla) return hataYaniti(kayitYok());
  const govde = (await istek
    .clone()
    .json()
    .catch(() => ({}))) as Record<string, unknown>;
  const denetim = await yerelSira(async () => {
    try {
      const yanit = await yerelYanit(istek);
      return yanit.ok ? { durum: yanit.status, yazici: hazirla(govde) } : { yanit };
    } finally {
      // Yerel sonuç yalnız denetim içindir. Kayıt Frappe'den gelince görünür.
      depoyuKur();
    }
  });
  if ('yanit' in denetim && denetim.yanit) return denetim.yanit;
  let sonuc: Sonuc;
  try {
    sonuc = await denetim.yazici();
  } catch (hata) {
    // Kaydın son hâli okunur. Böylece ekran eski sürümde kalmaz.
    await tazele(true).catch(() => undefined);
    throw hata;
  }
  try {
    await tazele(true);
  } catch {
    // Kayıt yazıldı. "Bağlanılamadı" denirse kullanıcı aynı kaydı ikinci kez açar.
    throw new ApiHatasi(
      'kismi-kayit',
      'Kayıt yazıldı ama ekran yenilenemedi. Yeniden göndermeyin, sayfayı yenileyin.',
      409,
    );
  }
  const okunan = await yerelSira(() =>
    yerelYanit(new Request(`${new URL(istek.url).origin}${API_KOKU}${sonuc.oku}`)),
  );
  if (!okunan.ok) return okunan;
  const kayit = (await okunan.json()) as Record<string, unknown>;
  return json(sonuc.sec ? (sonuc.sec(kayit) ?? null) : kayit, denetim.durum);
}

/** Ekranda son gösterilen önizlemeler. Anahtar, önizleme isteğinin gövdesidir. */
const gosterilenler = new Map<string, string>();

async function epostaOnizle(istek: Request): Promise<Response> {
  const govde = await istek.clone().text();
  const yanit = await yerelSira(() => yerelYanit(istek));
  if (yanit.ok) gosterilenler.set(govde, await yanit.clone().text());
  else gosterilenler.delete(govde);
  return yanit;
}

async function epostaYaz(istek: Request): Promise<Response> {
  const anahtar = istek.headers.get('Idempotency-Key');
  const onceki = oncekiGonderim(anahtar);
  if (onceki) return json(onceki, 202);
  const metin = await istek.clone().text();
  const gosterilen = gosterilenler.get(metin);
  const govde = JSON.parse(metin) as Record<string, unknown>;
  const denetim = await yerelSira(async () => {
    try {
      // Gönderilen e-posta, kullanıcının gördüğü önizlemenin aynısıdır.
      const onizleme = await yerelYanit(
        new Request(istek.url.replace(/gonder$/, 'onizle'), {
          method: 'POST',
          body: metin,
        }),
      );
      if (!onizleme.ok) return { yanit: onizleme };
      const izin = await yerelYanit(istek);
      // Yerel motor bu e-postanın taslağını listesinden çıkardı.
      return { onizleme, izin, taslaklar: crmDeposu().eposta.taslaklar };
    } finally {
      depoyuKur();
    }
  });
  if ('yanit' in denetim && denetim.yanit) return denetim.yanit;
  if (!denetim.izin.ok) return denetim.izin;
  const guncel = await denetim.onizleme.text();
  if (guncel !== gosterilen) {
    // Kayıt bu arada değişmiştir. Kullanıcı görmediği adrese veya metne onay vermez.
    throw new ApiHatasi(
      'onizleme-eski',
      'Önizleme siz bakarken değişti. E-posta gitmedi. Yeni önizlemeye bakın ve yeniden gönderin.',
      409,
    );
  }
  const sonuc = await epostaGonder(
    { tur: govde.kayit_turu as 'aday' | 'firsat', kod: String(govde.kayit_kodu) },
    JSON.parse(guncel) as Sema<'CrmEpostaOnizleme'>,
    anahtar,
  );
  // E-posta gitti. Taslak silinemese ya da ekran yenilenemese de sonuç başarılıdır.
  try {
    taslaklariYaz(denetim.taslaklar);
  } catch {
    // Eski taslak kalır. Kullanıcı onu bir sonraki e-postada görür.
  }
  await tazele(true).catch(() => undefined);
  return json(sonuc, 202);
}

/** Taslağı yerel motor denetler. Taslak bu tarayıcıda saklanır. */
async function taslakYanitla(istek: Request): Promise<Response> {
  await tazele();
  return yerelSira(async () => {
    const yanit = await yerelYanit(istek);
    if (istek.method === 'PUT' && yanit.ok) taslaklariYaz(crmDeposu().eposta.taslaklar);
    return yanit;
  });
}

export async function frappeGetirici(istek: Request): Promise<Response> {
  const adres = new URL(istek.url).pathname.replace(API_KOKU, '');
  try {
    if (!frappeOturumu()) {
      throw new ApiHatasi('oturum-yok', 'Oturumunuz kapalı. Lütfen giriş yapın.', 401);
    }
    const okuma = istek.method === 'GET' && OKUMA.test(adres);
    // Benzer kayıt denetimi ve e-posta önizlemesi hiçbir şey yazmaz.
    const denetim =
      istek.method === 'POST' && /^\/crm\/(mukerrer-denetimi|eposta\/onizle)$/.test(adres);
    if (adres === '/crm/eposta/taslak' && ['GET', 'PUT'].includes(istek.method)) {
      return await taslakYanitla(istek);
    }
    if (/^\/crm\/(son-bakilanlar|kayitli-gorunumler(\/[^/]+)?)$/.test(adres)) {
      // Bu iki liste bu tarayıcıda durur. Frappe'ye yazılmaz.
      await tazele();
      return await yerelSira(() => yerelYanit(istek));
    }
    if (okuma || denetim) {
      await tazele();
      return adres === '/crm/eposta/onizle'
        ? await epostaOnizle(istek)
        : await yerelSira(() => yerelYanit(istek));
    }
    return await yazmaSirasi(async () => {
      const eposta = istek.method === 'POST' && adres === '/crm/eposta/gonder';
      // E-posta geri alınamaz. Alıcının adresi her gönderimde Frappe'den yeniden okunur.
      await tazele(eposta);
      return eposta ? epostaYaz(istek) : yaz(istek, adres);
    });
  } catch (hata) {
    if (hata instanceof ApiHatasi) return hataYaniti(hata);
    throw hata;
  }
}
