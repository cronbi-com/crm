// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  jsonMetni,
  kaynaklariOku,
  kurus,
  tarihMetni,
  tutarMetni,
  uret,
  yaz,
  yuzdeMetni,
} from './fixtur-uret.mjs';

const SAYISAL_TARIH = /\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b|\b\d{4}-\d{2}(-\d{2})?\b/;

describe('fixtur-uret', () => {
  let kaynak;
  let dosyalar;
  const klasorler = [];

  beforeAll(() => {
    kaynak = kaynaklariOku();
    dosyalar = uret(kaynak);
  });

  afterAll(() => {
    for (const k of klasorler) rmSync(k, { recursive: true, force: true });
  });

  it('biçim yardımcıları Türkçe yazar', () => {
    expect(tutarMetni(44137.38)).toBe('44.137,38 ₺');
    expect(tutarMetni(30000)).toBe('30.000 ₺');
    expect(yuzdeMetni(0.2)).toBe('%20');
    expect(yuzdeMetni(0.025)).toBe('%2,5');
    expect(tarihMetni('2026-11-30')).toBe('30 Kasım 2026 Pazartesi');
    expect(kurus(1.005)).toBe(1.01);
  });

  it('iki çalıştırma aynı dosyaları birebir üretir', () => {
    const a = mkdtempSync(path.join(tmpdir(), 'fixtur-a-'));
    const b = mkdtempSync(path.join(tmpdir(), 'fixtur-b-'));
    klasorler.push(a, b);
    yaz(a, kaynak);
    yaz(b, kaynak);
    const adlar = readdirSync(a).sort();
    expect(adlar).toEqual(readdirSync(b).sort());
    expect(adlar.length).toBeGreaterThanOrEqual(15);
    for (const ad of adlar) {
      expect(readFileSync(path.join(a, ad), 'utf8')).toBe(readFileSync(path.join(b, ad), 'utf8'));
    }
  });

  it('her ortağın hakediş toplamı CSV toplamına eşittir', () => {
    const csvToplam = new Map();
    for (const s of kaynak.csv) {
      csvToplam.set(s.ortak, (csvToplam.get(s.ortak) ?? 0) + Number(s.hakedis));
    }
    const satirToplam = new Map();
    for (const s of dosyalar['hakedis-satirlari.json']) {
      satirToplam.set(s.ortak_kodu, (satirToplam.get(s.ortak_kodu) ?? 0) + s.hakedis);
    }
    const aylikToplam = new Map();
    for (const a of dosyalar['aylik-ozetler.json'].ortaklar) {
      if (a.katki === null) continue;
      aylikToplam.set(a.ortak_kodu, (aylikToplam.get(a.ortak_kodu) ?? 0) + a.toplam_hakedis);
    }
    expect(dosyalar['hakedis-satirlari.json']).toHaveLength(kaynak.csv.length);
    expect([...satirToplam.keys()].sort()).toEqual([...csvToplam.keys()].sort());
    for (const [ortak, toplam] of csvToplam) {
      expect(kurus(satirToplam.get(ortak))).toBeCloseTo(kurus(toplam), 2);
      expect(kurus(aylikToplam.get(ortak))).toBeCloseTo(kurus(toplam), 2);
      // ozet2.json da aynı toplamı söyler.
      expect(kaynak.ozet.ortak[ortak].nakit_hakedis).toBeCloseTo(kurus(toplam), 2);
    }
  });

  it('iz adımları sıralıdır, sonuç adımıyla biter ve sayısal tarih içermez', () => {
    for (const satir of dosyalar['hakedis-satirlari.json']) {
      expect(satir.iz[0].blok).toBe('olay');
      expect(satir.iz.at(-1).blok).toBe('sonuc');
      for (const adim of satir.iz) {
        expect(adim.aciklama).not.toMatch(SAYISAL_TARIH);
        expect(adim.aciklama).not.toMatch(/[;—]/);
      }
    }
  });

  it('iz cümleleri simülasyonun sayılarını kullanır', () => {
    const satir = dosyalar['hakedis-satirlari.json'].find(
      (s) => s.ortak_kodu === 'istoc-cozum-02' && s.odeme_kimligi === 'IST-0002-01',
    );
    expect(satir.hakedis).toBe(4413.74);
    expect(satir.iz.map((a) => a.aciklama)).toEqual([
      expect.stringMatching(/ 23 Ekim 2024 Çarşamba günü 22\.068,69 ₺ ödedi\.$/),
      'Bu satışı siz kapattınız.',
      'Ekim 2024 ayında toplam 44.137,38 ₺ tahsilat yaptınız. Bu yüzden oranınız %20 oldu.',
      '22.068,69 ₺ × %20 = 4.413,74 ₺ hakediş kazandınız.',
    ]);
  });

  it('dört ortak türü alan şemasıyla gelir', () => {
    const turler = dosyalar['turler.json'];
    expect(turler.map((t) => t.kod)).toEqual([
      'cozum-ortagi',
      'kadrolu-uzman',
      'mevcut-musteri',
      'marka-elcisi',
    ]);
    const tur = (kod) => turler.find((t) => t.kod === kod);
    expect(tur('marka-elcisi').alan_semasi.properties).toHaveProperty('sosyal_medya_hesabi');
    expect(tur('kadrolu-uzman').alan_semasi.properties).toHaveProperty('sgk_sicil_no');
  });

  it('kural setleri yeni planın eşiklerini taşır', () => {
    const istocCozum = dosyalar['kural-setleri.json'].find(
      (k) => k.proje === 'istoc' && k.tur === 'cozum-ortagi' && k.surum === 1,
    );
    const kota = istocCozum.bloklar.find((b) => b.tur === 'kota').ayarlar;
    expect(kota.kapatir).toEqual({
      esikler: [30000, 70000, 120000],
      oranlar: [0.15, 0.2, 0.25, 0.3],
    });
    expect(kota.tanistir.esikler).toEqual([30000, 60000, 100000]);
    const segika = dosyalar['kural-setleri.json'].find(
      (k) => k.proje === 'segika' && k.tur === 'cozum-ortagi' && k.surum === 1,
    );
    expect(segika.bloklar.find((b) => b.tur === 'kota').ayarlar.tanistir.esikler).toEqual([
      30000, 70000, 100000,
    ]);
  });

  it('ortak cümlelerinde noktalı virgül ve sayısal tarih yoktur', () => {
    const metinler = [
      ...dosyalar['kararlar.json'].flatMap((k) => [k.baslik, k.aciklama]),
      ...dosyalar['senaryolar.json'].map((s) => s.ozet_cumlesi),
      ...dosyalar['ay-kapanislari.json'].flatMap((k) => k.engeller),
    ];
    for (const metin of metinler) {
      expect(metin).not.toMatch(SAYISAL_TARIH);
      expect(metin).not.toMatch(/[;—]/);
    }
  });

  it('JSON metni her kaydı bir satıra yazar', () => {
    expect(jsonMetni([{ a: 1 }, { b: 2 }])).toBe('[\n{"a":1},\n{"b":2}\n]\n');
  });
});
