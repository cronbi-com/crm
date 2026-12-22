// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { isleyiciler } from './isleyiciler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('örnek API işleyicileri', () => {
  it('18 alanın işleyicilerini toplar', () => {
    expect(isleyiciler.length).toBeGreaterThanOrEqual(30);
  });

  it('oturum seçili rolü döner ve örnek veri başlığını ekler', async () => {
    ornekRolSec('muhasebe');
    const { data, response } = await api.GET('/oturum');
    expect(data?.aktif_rol).toBe('muhasebe');
    expect(data?.ortak_kodu).toBeNull();
    expect(response.headers.get('X-Ornek-Veri')).toBe('1');
  });

  it('ortak rolü ortak kodunu taşır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/oturum');
    expect(data).toMatchObject({
      aktif_rol: 'ortak',
      ortak_kodu: 'istoc-cozum-05',
      proje: 'istoc',
    });
  });

  it('oturum kapanınca 401 döner, açılınca yeniden gelir', async () => {
    await api.DELETE('/oturum');
    const hata = await hataAl(api.GET('/oturum'));
    expect(hata.durum).toBe(401);
    const { data } = await api.POST('/oturum', {
      body: { eposta: 'murat@ornek.test', parola: 'ornek' },
    });
    expect(data?.aktif_rol).toBe('sahip');
  });

  it('ortak yalnız kendi hakediş satırlarını alır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    expect(data?.satirlar.length).toBeGreaterThan(0);
    expect(new Set(data?.satirlar.map((s) => s.ortak_kodu))).toEqual(new Set(['istoc-cozum-05']));
  });

  it('ortak başka ortağın süzgecini kullanamaz', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/hakedis', {
      params: { query: { ay: '2026-11', ortak: 'istoc-elci-01' } },
    });
    expect(new Set(data?.satirlar.map((s) => s.ortak_kodu))).toEqual(new Set(['istoc-cozum-05']));
  });

  it('Sahip projenin bütün satırlarını alır', async () => {
    const { data } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    const ortaklar = new Set(data?.satirlar.map((s) => s.ortak_kodu));
    expect(ortaklar.size).toBeGreaterThan(5);
    expect([...ortaklar].every((k) => k.startsWith('istoc-'))).toBe(true);
  });

  it('ortak yönetim kararlarında 403 alır', async () => {
    ornekRolSec('ortak');
    const hata = await hataAl(api.GET('/yonetim/kararlar'));
    expect(hata.durum).toBe(403);
    expect(hata.mesaj).toMatch(/\.$/);
  });

  it('ağ lideri yönetim kararlarında 403 alır, Sahip kararları görür', async () => {
    ornekRolSec('ag-lideri');
    expect((await hataAl(api.GET('/yonetim/kararlar'))).durum).toBe(403);
    ornekRolSec('sahip');
    const { data } = await api.GET('/yonetim/kararlar');
    expect(data?.kararlar.length).toBeGreaterThan(0);
    expect(data?.kararlar[0]).not.toHaveProperty('proje');
  });

  it('açıklama ucu iz adımlarını sırayla döner', async () => {
    ornekRolSec('ortak');
    const { data: ay } = await api.GET('/hakedis', { params: { query: { ay: '2026-11' } } });
    const id = ay?.satirlar[0]?.id ?? '';
    const { data } = await api.GET('/hakedis/{id}/aciklama', { params: { path: { id } } });
    const iz = data?.iz ?? [];
    expect(iz.map((a) => a.sira)).toEqual(iz.map((_, i) => i + 1));
    expect(iz[0]?.blok).toBe('olay');
    expect(iz[0]?.kural_surumu).toBeNull();
    expect(iz.at(-1)?.blok).toBe('sonuc');
    expect(iz.at(-1)?.kural_surumu).toBe(1);
    expect(data?.ozet_cumlesi).toBe(iz.at(-1)?.aciklama);
  });

  it('ortak başka ortağın açıklamasını göremez', async () => {
    const { data: ay } = await api.GET('/hakedis', {
      params: { query: { ay: '2026-11', ortak: 'istoc-elci-01' } },
    });
    const id = ay?.satirlar[0]?.id ?? '';
    ornekRolSec('ortak');
    const hata = await hataAl(api.GET('/hakedis/{id}/aciklama', { params: { path: { id } } }));
    expect(hata.durum).toBe(404);
  });

  it('ay kapanışını yalnız Sahip başlatır', async () => {
    ornekRolSec('operasyon');
    const yasak = await hataAl(
      api.POST('/ay-kapanisi/{ay}/baslat', { params: { path: { ay: '2026-11' } } }),
    );
    expect(yasak.durum).toBe(403);
    ornekRolSec('sahip');
    const cakisma = await hataAl(
      api.POST('/ay-kapanisi/{ay}/baslat', { params: { path: { ay: '2026-11' } } }),
    );
    expect(cakisma.durum).toBe(409);
  });

  it('ağ lideri alt ortakların adını ve toplamını görür, müşteri adlarını görmez', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await api.GET('/ag');
    const kok = data?.dugumler[0];
    expect(kok?.ortak_kodu).toBe('istoc-cozum-03');
    const alt = kok?.alt_ortaklar ?? [];
    expect(alt.map((d) => d.ortak_kodu)).toContain('istoc-elci-01');
    expect(alt.every((d) => d.toplam_hakedis !== null && d.musteri_sayisi === null)).toBe(true);
    // Politika 2 seviye izin verir. 3. seviye gelmez.
    const ikinci = alt.flatMap((d) => d.alt_ortaklar);
    expect(ikinci.flatMap((d) => d.alt_ortaklar)).toEqual([]);
    const { data: ayrinti } = await api.GET('/ag/{ortak_kodu}', {
      params: { path: { ortak_kodu: 'istoc-elci-01' } },
    });
    expect(ayrinti?.musteriler).toBeNull();
    const yasak = await hataAl(
      api.GET('/ag/{ortak_kodu}', { params: { path: { ortak_kodu: 'istoc-cozum-05' } } }),
    );
    expect(yasak.durum).toBe(403);
  });

  it('ortak yalnız kendi müşterilerini alır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/musteriler');
    expect(data?.musteriler.length).toBeGreaterThan(0);
    expect(
      data?.musteriler.every(
        (m) => m.kapatan_kodu === 'istoc-cozum-05' || m.tanistiran_kodu === 'istoc-cozum-05',
      ),
    ).toBe(true);
  });

  it('ortak ve yönetim farklı özet alır', async () => {
    const { data: yonetim } = await api.GET('/ozet');
    expect(yonetim?.tur).toBe('yonetim');
    ornekRolSec('ortak');
    const { data: ortak } = await api.GET('/ozet');
    expect(ortak?.tur).toBe('ortak');
    if (ortak?.tur === 'ortak') {
      expect(ortak.son_hareketler.length).toBeLessThanOrEqual(3);
      expect(ortak.yapilacaklar.map((y) => y.no)).toEqual(ortak.yapilacaklar.map((_, i) => i + 1));
    }
  });

  it('tür şeması formun alanlarını verir', async () => {
    const { data } = await api.GET('/sema/ortak-turu/{tur}', {
      params: { path: { tur: 'marka-elcisi' } },
    });
    expect(data?.sema).toHaveProperty('properties.sosyal_medya_hesabi');
  });
});
