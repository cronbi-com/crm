import { describe, expect, it } from 'vitest';
import {
  adayDurumAdiBul,
  adayDurumu,
  adayKaydi,
  adiBol,
  asamaAdiBul,
  belgeAdi,
  gorevKaydi,
  guvenliKod,
  htmlYap,
  kaynakKodu,
  kullaniciKodu,
  kurumKaydi,
  notuCoz,
  sahipKodu,
  SAHIPSIZ,
} from './esleme';

const DURUMLAR = [
  { ad: 'New', tur: 'Open' },
  { ad: 'Özel sıcak', tur: 'Ongoing' },
  { ad: 'Junk', tur: 'Lost' },
];
const not = (title: string, content: string) => ({
  name: 'n1',
  title,
  content,
  owner: 'a@ornek.test',
  creation: '2026-12-23 10:00:00',
  reference_doctype: 'CRM Lead',
  reference_docname: 'CRM-LEAD-2026-00001',
});

describe('Frappe CRM eşlemesi', () => {
  it('kurum ve kişi adını adreste bozulmayan koda çevirir ve geri okur', () => {
    const ad = 'A/B ~Tic. %5 Ltd? #1 Şti.';
    const kod = guvenliKod(ad);
    expect(kod).not.toMatch(/[/?#% ]/);
    expect(belgeAdi('kurum', kod)).toBe(ad);
    expect(belgeAdi('aday', 'CRM-LEAD-2026-00001')).toBe('CRM-LEAD-2026-00001');
    expect(kurumKaydi({ name: ad, organization_name: ad }).kod).toBe(kod);
  });

  it('durumu addan, tanımadığı durumu türünden bulur', () => {
    expect(adayDurumu({ status: 'New' }, DURUMLAR)).toBe('yeni');
    expect(adayDurumu({ status: 'Özel sıcak' }, DURUMLAR)).toBe('gorusuluyor');
    expect(adayDurumu({ status: 'New', converted: 1 }, DURUMLAR)).toBe('donustu');
    expect(adayDurumAdiBul('gorusuluyor', DURUMLAR)).toBe('Özel sıcak');
    expect(adayDurumAdiBul('uygun', DURUMLAR)).toBeNull();
    expect(asamaAdiBul('kazanildi', [{ ad: 'Won', tur: 'Won' }])).toBe('Won');
  });

  it('boş sorumluyu ve bilinmeyen kaynağı uydurmaz', () => {
    const aday = adayKaydi({ name: 'L1', lead_name: 'Ayşe', status: 'New' }, DURUMLAR);
    expect(aday).toMatchObject({ sahip_kodu: SAHIPSIZ, kurum_adi: '', kaynak: 'diger' });
    expect(kullaniciKodu(SAHIPSIZ)).toBeNull();
    expect(kullaniciKodu(sahipKodu('a@ornek.test'))).toBe('a@ornek.test');
    expect(kaynakKodu('Segika Liste 2026-12')).toBe('diger');
  });

  it('adı böler, metni HTML olarak kaçırır', () => {
    expect(adiBol(' Ayşe Nur  Can ')).toEqual({ first_name: 'Ayşe Nur', last_name: 'Can' });
    expect(adiBol('Ayşe')).toEqual({ first_name: 'Ayşe', last_name: '' });
    expect(htmlYap('<b>&\nx')).toBe('<p>&lt;b&gt;&amp;<br>x</p>');
  });

  it('notun türünü başlığından okur ve metni iki kez yazmaz', () => {
    const kisi = () => 'Ayşe';
    expect(notuCoz(not('İhtiyaç', '<p>Bordro</p>'), kisi)).toMatchObject({
      tur: 'ihtiyac',
      metin: 'Bordro',
    });
    expect(notuCoz(not('Ziyaret', '<p>Gittik</p>'), kisi)).toMatchObject({
      tur: 'gorusme',
      hareket: { tur: 'ziyaret', ozet: 'Gittik' },
    });
    expect(notuCoz(not('Bir iki x üç', htmlYap('Bir & iki <x>\nüç')), kisi)).toMatchObject({
      not: { metin: 'Bir & iki <x>\nüç', saat: '10:00' },
    });
    expect(notuCoz(not('Başlık', '<p>Gövde</p>'), kisi)).toMatchObject({
      not: { metin: 'Başlık\nGövde' },
    });
    expect(notuCoz({ name: 'n2', title: 'x' }, kisi)).toBeNull();
  });

  it('kaydı ya da günü olmayan görevi listeye almaz', () => {
    const gorev = {
      name: 1,
      title: 'Ara',
      due_date: '2026-12-24 09:00:00',
      status: 'Todo',
      reference_doctype: 'CRM Lead',
      reference_docname: 'L1',
    };
    expect(gorevKaydi(gorev)).toMatchObject({
      kod: '1',
      bitis_tarihi: '2026-12-24',
      durum: 'acik',
    });
    expect(gorevKaydi({ ...gorev, due_date: null })).toBeNull();
    expect(gorevKaydi({ ...gorev, reference_docname: null })).toBeNull();
    expect(gorevKaydi({ ...gorev, status: 'Canceled' })).toBeNull();
  });
});
