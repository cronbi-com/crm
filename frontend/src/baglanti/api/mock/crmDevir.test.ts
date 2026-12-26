// @vitest-environment node
/** Kabul cümlesi: Yetkili kullanıcı fırsatı, kişiyi ve kurumu başka satış temsilcisine devreder. */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import type { components } from '../tipler';
import { crmDeposu, crmSifirla } from './crm';
import { ASAMALAR } from './crmVeri';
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

const ESKI = 'istoc-cozum-05';
const YENI = 'istoc-cozum-03';
type Tur = components['schemas']['CrmTopluIslemIstegi']['kayit_turu'];
const acik = (asama: string) => ASAMALAR.find((a) => a.kod === asama)?.acik === true;
const bul = <T extends { kod: string }>(liste: readonly T[], kod: string | null | undefined): T => {
  const kayit = liste.find((x) => x.kod === kod);
  if (!kayit) throw new Error(`Örnek kayıt yok: ${String(kod)}`);
  return kayit;
};
const topluDevret = (kayit_turu: Tur, kodlar: string[]) =>
  api.POST('/crm/toplu-islemler', {
    body: {
      kayit_turu,
      islem: 'devret',
      degerler: { sahip_kodu: YENI },
      kayitlar: kodlar.map((kod) => ({ kod, surum: '1' })),
    },
  });

/** Eski temsilcinin açık fırsatı. Kurumunu başka açık fırsatta kullanıp kullanmadığı seçilir. */
function firsatSec(paylasilan: boolean) {
  const acikOlan = crmDeposu().firsatlar.filter((f) => f.sahip_kodu === ESKI && acik(f.asama));
  const secilen = acikOlan.find(
    (f) => paylasilan === acikOlan.some((x) => x !== f && x.kurum_kodu === f.kurum_kodu),
  );
  if (!secilen) throw new Error('Örnek fırsat yok.');
  return secilen;
}
const patch = (kod: string, body: components['schemas']['CrmFirsatGuncelleme']) =>
  api.PATCH('/crm/firsatlar/{kod}', { params: { path: { kod } }, body });

describe('CRM örnek API: devir', () => {
  it('fırsat, kişisi ve kurumuyla yeni temsilciye geçer, temsilci bildirim alır', async () => {
    const depo = crmDeposu();
    const f = firsatSec(false);
    const { data } = await patch(f.kod, { sahip_kodu: YENI, surum: f.surum ?? '1' });
    expect(data?.firsat.sahip_kodu).toBe(YENI);
    expect(data?.hareketler[0]?.tur).toBe('atama');
    expect(bul(depo.kurumlar, f.kurum_kodu).sahip_kodu).toBe(YENI);
    const bildirim = depo.bildirimler.find(
      (b) => b.alici === YENI && b.tur === 'atama' && b.kayit_kodu === f.kod,
    );
    expect(bildirim?.cumle).toContain('fırsatı size atadı.');
  });

  it('eski sürüm, yetkisiz rol, başka proje ve ikinci değişiklik geri çevrilir', async () => {
    const f = firsatSec(false);
    const surum = f.surum ?? '1';
    await expect(patch(f.kod, { sahip_kodu: YENI, surum: 'eski' })).rejects.toMatchObject({
      durum: 409,
    });
    await expect(patch(f.kod, { sahip_kodu: 'thoptan-01', surum })).rejects.toMatchObject({
      durum: 400,
      kod: 'sorumlu-gecersiz',
    });
    const iki = patch(f.kod, { sahip_kodu: YENI, asama: 'teklif', surum });
    await expect(iki).rejects.toMatchObject({ durum: 400, kod: 'istek-gecersiz' });
    ornekRolSec('ortak');
    await expect(patch(f.kod, { sahip_kodu: YENI, surum })).rejects.toMatchObject({ durum: 403 });
    expect(f.sahip_kodu).toBe(ESKI);
  });

  it('kişileri ve kurumları topluca devreder, zaten onda olanı söyler', async () => {
    const depo = crmDeposu();
    for (const [tur, liste] of [
      ['kisi', depo.kisiler],
      ['kurum', depo.kurumlar],
    ] as const) {
      const kayit = liste.find((k) => k.sahip_kodu === ESKI);
      if (!kayit) throw new Error('Örnek kayıt yok.');
      expect((await topluDevret(tur, [kayit.kod])).data).toMatchObject({ yapilan: 1 });
      expect(kayit.sahip_kodu).toBe(YENI);
      const { data } = await topluDevret(tur, [kayit.kod]);
      expect(data?.degismeyenler[0]?.neden).toBe(
        `${tur === 'kisi' ? 'Kişi' : 'Kurum'} zaten bu temsilcide.`,
      );
    }
  });

  it('görevi bağlı kaydıyla devreder, gününü değiştirir ve bitirir', async () => {
    const depo = crmDeposu();
    const g = depo.gorevler.find(
      (x) =>
        x.kayit_turu === 'aday' &&
        x.durum !== 'tamamlandi' &&
        bul(depo.adaylar, x.kayit_kodu).sahip_kodu === ESKI,
    );
    if (!g) throw new Error('Örnek görev yok.');
    expect((await topluDevret('gorev', [g.kod])).data).toMatchObject({ yapilan: 1 });
    expect(bul(depo.adaylar, g.kayit_kodu).sahip_kodu).toBe(YENI);
    const is = (islem: 'gun' | 'tamamla', degerler: object) =>
      api.POST('/crm/toplu-islemler', {
        body: {
          kayit_turu: 'gorev',
          islem,
          degerler,
          kayitlar: [{ kod: g.kod, surum: g.surum }],
        },
      });
    await expect(is('gun', { bitis_tarihi: '2020-01-01' })).rejects.toMatchObject({
      durum: 400,
      kod: 'gun-gecmis',
    });
    expect((await is('gun', { bitis_tarihi: '2030-01-02' })).data).toMatchObject({ yapilan: 1 });
    expect(g.bitis_tarihi).toBe('2030-01-02');
    expect((await is('tamamla', {})).data).toMatchObject({ yapilan: 1, hedef: 'Tamamlandı' });
    expect((await is('tamamla', {})).data?.degismeyenler[0]?.neden).toBe(
      'Görev zaten tamamlanmış.',
    );
  });
});
