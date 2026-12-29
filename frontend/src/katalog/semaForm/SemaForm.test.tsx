import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SemaForm } from './SemaForm';
import { kotaAyarSemasi, markaElcisiSemasi } from './ornekSemalar';
import type { FormVerisi, JsonSema } from './sema';

const tumTurler: JsonSema = {
  type: 'object',
  required: ['ad'],
  properties: {
    ad: { type: 'string', title: 'Ad', minLength: 3, 'x-sira': 1 },
    eposta: { type: 'string', format: 'email', title: 'E-posta', 'x-sira': 2 },
    yas: { type: 'integer', title: 'Yaş', 'x-sira': 3 },
    oran: { type: 'number', title: 'Oran', 'x-sira': 4 },
    etkin: { type: 'boolean', title: 'Etkin', 'x-sira': 5 },
    bolge: {
      type: 'string',
      title: 'Bölge',
      enum: ['kuzey', 'guney'],
      'x-etiketler': { kuzey: 'Kuzey', guney: 'Güney' },
      'x-sira': 6,
    },
    kanallar: {
      type: 'array',
      title: 'Kanallar',
      items: { type: 'string', enum: ['web', 'magaza'] },
      'x-sira': 7,
    },
    baslangic: { type: 'string', format: 'date', title: 'Başlangıç tarihi', 'x-sira': 8 },
    adres: {
      type: 'object',
      title: 'Adres',
      'x-sira': 9,
      properties: { il: { type: 'string', title: 'İl' } },
    },
  },
};

function ciz(sema: JsonSema, baslangic?: FormVerisi) {
  const onGonder = vi.fn<(veri: FormVerisi) => void>();
  const kullanici = userEvent.setup();
  render(
    <SemaForm
      sema={sema}
      baslangic={baslangic}
      onGonder={onGonder}
      gonderEtiketi="Bilgileri kaydedin"
      formKimligi="deneme"
    />,
  );
  const gonder = () => kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
  return { onGonder, kullanici, gonder };
}

describe('SemaForm', () => {
  it('bağlı alan değişince uymayan değer kalkar, alanın altında yazar ve gönderilmez', async () => {
    const kullanici = userEvent.setup();
    const onGonder = vi.fn();
    const onDegis = vi.fn();
    render(
      <SemaForm
        sema={{
          type: 'object',
          properties: {
            sehir: { type: 'string', title: 'Şehir', 'x-oneri': 'sehir', 'x-sira': 1 },
            ilce: { type: 'string', title: 'İlçe', 'x-oneri': 'ilce', 'x-sira': 2 },
          },
        }}
        baslangic={{ sehir: 'İzmir', ilce: 'Konak' }}
        oneriler={{
          sehir: { yerel: () => [], bagli: 'sehir' },
          ilce: {
            yerel: () => [],
            bagli: 'sehir',
            uymaz: (ilce, sehir) => ilce === 'Konak' && sehir === 'Van',
            kalktiMetni: (adlar, sehir) => `${sehir} şehrinde yok: ${adlar.join(', ')}.`,
          },
        }}
        onGonder={onGonder}
        onDegis={onDegis}
        gonderEtiketi="Kaydedin"
      />,
    );
    const bildirim = screen.getByRole('status');
    expect(bildirim).toBeEmptyDOMElement();
    const sehir = screen.getByRole('combobox', { name: 'Şehir' });
    await kullanici.clear(sehir);
    await kullanici.type(sehir, 'Va');
    expect(screen.getByRole('combobox', { name: 'İlçe' })).toHaveValue('Konak');
    await kullanici.type(sehir, 'n');
    expect(screen.getByRole('combobox', { name: 'İlçe' })).toHaveValue('');
    expect(bildirim).toHaveTextContent('Van şehrinde yok: Konak.');
    expect(onDegis).toHaveBeenLastCalledWith({ sehir: 'Van' });
    await kullanici.click(screen.getByRole('button', { name: 'Kaydedin' }));
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ sehir: 'Van' }));
  });

  it('kayıt sürerken düğme odağı korur, ikinci gönderim olmaz, sonuç düğmenin üstünde durur', async () => {
    const kullanici = userEvent.setup();
    const onGonder = vi.fn();
    const form = (gonderiliyor: boolean) => (
      <SemaForm
        sema={{ type: 'object', properties: { ad: { type: 'string', title: 'Ad' } } }}
        onGonder={onGonder}
        gonderEtiketi="Kaydedin"
        gonderiliyor={gonderiliyor}
        sonuc={<p>Kaydedildi.</p>}
      />
    );
    const { rerender } = render(form(false));
    const dugme = screen.getByRole('button', { name: 'Kaydedin' });
    await kullanici.click(dugme);
    await waitFor(() => expect(onGonder).toHaveBeenCalledOnce());
    rerender(form(true));
    expect(dugme).toHaveFocus();
    expect(dugme).toBeEnabled();
    await kullanici.type(screen.getByRole('textbox', { name: 'Ad' }), 'x{Enter}');
    await new Promise((coz) => setTimeout(coz, 50));
    expect(onGonder).toHaveBeenCalledOnce();
    const sonuc = screen.getByText('Kaydedildi.');
    expect(sonuc.compareDocumentPosition(dugme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('her alan türünü onaylı kontrole eşler', () => {
    ciz(tumTurler);
    expect(screen.getByRole('textbox', { name: /^Ad/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'E-posta' })).toHaveAttribute('type', 'email');
    expect(screen.getByRole('spinbutton', { name: 'Yaş' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Oran' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Etkin' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Bölge' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Kanallar' })).toBeInTheDocument();
    expect(screen.getByLabelText('Başlangıç tarihi')).toBeInTheDocument();
    const adres = screen.getByRole('group', { name: 'Adres' });
    expect(within(adres).getByRole('textbox', { name: 'İl' })).toBeInTheDocument();
    expect(document.querySelector('select')).toBeNull();
  });

  it('alanları x-sira sırasıyla çizer ve zorunluluğu kelimeyle yazar', () => {
    ciz(markaElcisiSemasi);
    const etiketler = Array.from(document.querySelectorAll('label')).map((e) => e.textContent);
    expect(etiketler).toEqual([
      'Sosyal medya hesabı (zorunlu)',
      'Takipçi sayısı',
      'Uzmanlık alanı (zorunlu)',
    ]);
  });

  it('yardım metnini gösterir ve alana bağlar', () => {
    ciz(markaElcisiSemasi);
    const alan = screen.getByRole('spinbutton', { name: 'Takipçi sayısı' });
    expect(alan).toHaveAccessibleDescription('Hesabınızı takip eden kişi sayısını yazın.');
  });

  it('gönderimde Türkçe hata mesajlarını gösterir', async () => {
    const { onGonder, gonder, kullanici } = ciz(tumTurler);
    await gonder();
    expect(await screen.findByText('Bu alanı doldurun.')).toBeInTheDocument();
    const ad = screen.getByRole('textbox', { name: /^Ad/ });
    expect(ad).toHaveAttribute('aria-invalid', 'true');
    expect(ad).toHaveAttribute('aria-required', 'true');
    expect(onGonder).not.toHaveBeenCalled();

    await kullanici.type(ad, 'Al');
    await kullanici.type(screen.getByRole('textbox', { name: 'E-posta' }), 'ayse');
    await gonder();
    expect(await screen.findByText('En az 3 karakter yazın.')).toBeInTheDocument();
    expect(await screen.findByText('Geçerli bir e-posta yazın.')).toBeInTheDocument();
    expect(onGonder).not.toHaveBeenCalled();
  });

  it('sayı sınırını Türkçe söyler ve ondalığı virgülle alır', async () => {
    const sema: JsonSema = {
      type: 'object',
      properties: {
        oran: { type: 'number', title: 'Oran', maximum: 50 },
        adet: { type: 'integer', title: 'Adet', minimum: 2 },
      },
    };
    const { onGonder, gonder, kullanici } = ciz(sema);
    await kullanici.type(screen.getByRole('spinbutton', { name: 'Oran' }), '60');
    await kullanici.type(screen.getByRole('spinbutton', { name: 'Adet' }), '1');
    await gonder();
    expect(await screen.findByText('En çok 50 yazın.')).toBeInTheDocument();
    expect(await screen.findByText('En az 2 yazın.')).toBeInTheDocument();

    const oran = screen.getByRole('spinbutton', { name: 'Oran' });
    await kullanici.clear(oran);
    await kullanici.type(oran, '12,5');
    const adet = screen.getByRole('spinbutton', { name: 'Adet' });
    await kullanici.clear(adet);
    await kullanici.type(adet, '3');
    await gonder();
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ oran: 12.5, adet: 3 }));
  });

  it('seçim kutusu klavyeyle açılır ve seçilir', async () => {
    const { onGonder, gonder, kullanici } = ciz(markaElcisiSemasi, {
      sosyal_medya_hesabi: 'https://instagram.com/ayse',
    });
    const secim = screen.getByRole('combobox', { name: /Uzmanlık alanı/ });
    // Tab ile alana gelinir. Sonra yalnız klavye kullanılır.
    await kullanici.tab();
    await kullanici.tab();
    await kullanici.tab();
    expect(secim).toHaveFocus();
    // rc-select ok tuşunu eski `which` alanından okur. jsdom bu alanı user-event ile doldurmaz.
    // Bu yüzden ok tuşu, tarayıcının gönderdiği alanlarla elle gönderilir.
    const asagi = { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40, which: 40 };
    fireEvent.keyDown(secim, asagi);
    expect(secim).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('option', { name: 'Teknoloji' })).toBeInTheDocument();
    fireEvent.keyDown(secim, asagi);
    fireEvent.keyDown(secim, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 });
    await gonder();
    await waitFor(() =>
      expect(onGonder).toHaveBeenCalledWith({
        sosyal_medya_hesabi: 'https://instagram.com/ayse',
        uzmanlik: 'teknoloji',
      }),
    );
  });

  it('seçim yapılmazsa listeden seçin der', async () => {
    const { gonder } = ciz(markaElcisiSemasi);
    await gonder();
    expect(await screen.findByText('Listeden bir seçenek seçin.')).toBeInTheDocument();
  });

  it('liste satırı ekler ve siler', async () => {
    const { onGonder, gonder, kullanici } = ciz(kotaAyarSemasi, {
      ciro_tanimi: 'yeni_satis',
      uygulama: 'dilim',
    });
    await gonder();
    expect(await screen.findByText('En az 1 satır ekleyin.')).toBeInTheDocument();

    const ekle = screen.getByRole('button', { name: 'Satır ekleyin' });
    await kullanici.click(ekle);
    await kullanici.click(ekle);
    expect(screen.getByRole('group', { name: '1. satır' })).toBeInTheDocument();
    const ikinci = screen.getByRole('group', { name: '2. satır' });
    await kullanici.type(
      within(ikinci).getByRole('spinbutton', { name: 'Aylık ciro eşiği (₺) (zorunlu)' }),
      '100000',
    );
    await kullanici.type(
      within(ikinci).getByRole('spinbutton', { name: 'Eklenen puan (zorunlu)' }),
      '5',
    );

    await kullanici.click(screen.getByRole('button', { name: '1. satırı silin' }));
    expect(screen.queryByRole('group', { name: '2. satır' })).toBeNull();
    expect(screen.getByRole('group', { name: '1. satır' })).toBeInTheDocument();

    await gonder();
    await waitFor(() =>
      expect(onGonder).toHaveBeenCalledWith({
        ciro_tanimi: 'yeni_satis',
        uygulama: 'dilim',
        esikler: [{ esik: 100000, oran: 5 }],
      }),
    );
  });

  it('iç içe nesneyi başlıklı alan grubu olarak çizer', () => {
    ciz(tumTurler);
    const grup = screen.getByRole('group', { name: 'Adres' });
    expect(grup.tagName).toBe('FIELDSET');
    expect(within(grup).getByText('Adres').tagName).toBe('LEGEND');
  });

  it('tarihi Türkçe uzun biçimde gösterir ve YYYY-MM-DD gönderir', async () => {
    const sema: JsonSema = {
      type: 'object',
      properties: { baslangic: { type: 'string', format: 'date', title: 'Başlangıç tarihi' } },
    };
    const { onGonder, gonder } = ciz(sema, { baslangic: '2026-11-30' });
    expect(screen.getByLabelText('Başlangıç tarihi')).toHaveValue('30 Kasım 2026 Pazartesi');
    await gonder();
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ baslangic: '2026-11-30' }));
  });

  it('bilinmeyen türde görünür uyarı verir', () => {
    const uyari = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    ciz({ type: 'object', properties: { gizem: { type: 'gizem', title: 'Gizemli alan' } } });
    expect(screen.getByText('Uyarı')).toBeInTheDocument();
    expect(
      screen.getByText(
        '“Gizemli alan” alanı bu formda gösterilemiyor. Bu durumu destek ekibine bildirin.',
      ),
    ).toBeInTheDocument();
    expect(uyari).toHaveBeenCalled();
  });

  it('gizli alanı çizmez ama değerini gönderir', async () => {
    const sema: JsonSema = {
      type: 'object',
      properties: {
        surum: { type: 'integer', title: 'Sürüm', 'x-gizli': true },
        ad: { type: 'string', title: 'Ad' },
      },
    };
    const { onGonder, gonder } = ciz(sema, { surum: 4, ad: 'Ayşe' });
    expect(screen.queryByText('Sürüm')).toBeNull();
    await gonder();
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ surum: 4, ad: 'Ayşe' }));
  });

  it('evet hayır alanı durumunu yazıyla gösterir', async () => {
    const { onGonder, gonder, kullanici } = ciz({
      type: 'object',
      properties: { etkin: { type: 'boolean', title: 'Etkin' } },
    });
    expect(screen.getByText('Hayır')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('switch', { name: 'Etkin' }));
    expect(screen.getByText('Evet')).toBeInTheDocument();
    await gonder();
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ etkin: true }));
  });

  it('yalnız şemaya eklenen yeni alanı kod yazmadan çizer', () => {
    const yeniSema: JsonSema = {
      ...markaElcisiSemasi,
      properties: {
        ...markaElcisiSemasi.properties,
        vergi_dairesi: { type: 'string', title: 'Vergi dairesi', 'x-sira': 4 },
      },
    };
    ciz(yeniSema);
    expect(screen.getByRole('textbox', { name: 'Vergi dairesi' })).toBeInTheDocument();
  });

  it('devre dışıyken alanlar düzenlenemez', () => {
    render(
      <SemaForm
        sema={markaElcisiSemasi}
        onGonder={() => undefined}
        gonderEtiketi="Bilgileri kaydedin"
        devreDisi
      />,
    );
    expect(screen.getByRole('textbox', { name: /Sosyal medya hesabı/ })).toBeDisabled();
  });

  it('onDegis her değişiklikte formun canlı değerini verir', async () => {
    const kullanici = userEvent.setup();
    const degisti = vi.fn();
    const sema: JsonSema = {
      type: 'object',
      properties: { ad: { type: 'string', title: 'Adınız' } },
    };
    render(<SemaForm sema={sema} onGonder={vi.fn()} onDegis={degisti} gonderEtiketi="Kaydedin" />);
    await kullanici.type(screen.getByRole('textbox', { name: /Adınız/ }), 'Ay');
    await waitFor(() => expect(degisti).toHaveBeenLastCalledWith({ ad: 'Ay' }));
  });

  describe('gönder düğmesi formun dışında', () => {
    const disSema: JsonSema = {
      type: 'object',
      required: ['ad', 'soyad'],
      properties: {
        ad: { type: 'string', title: 'Ad', 'x-sira': 1 },
        not: { type: 'string', title: 'Not', 'x-sira': 2 },
        soyad: { type: 'string', title: 'Soyad', 'x-sira': 3 },
      },
    };

    function disaridaCiz(baslangic?: FormVerisi) {
      const gonder = vi.fn();
      const sonuc = render(
        <>
          <SemaForm
            sema={disSema}
            baslangic={baslangic}
            onGonder={gonder}
            gonderEtiketi="Bilgileri kaydedin"
            formKimligi="dis-form"
            gonderYeri="disari"
          />
          {/* Çekmecenin sabit alt alanındaki gerçek düğme böyledir. */}
          <button type="submit" form="dis-form">
            Bilgileri kaydedin
          </button>
        </>,
      );
      return { gonder, ...sonuc };
    }

    it('form düğme çizmez, dışarıdaki düğmeye basınca form bir kez gönderilir', async () => {
      const kullanici = userEvent.setup();
      const { gonder, container } = disaridaCiz({ ad: 'Deneme', soyad: 'Kişi' });
      const form = container.querySelector('form');
      expect(form).toHaveAttribute('id', 'dis-form');
      expect(form?.querySelector('button[type="submit"]')).toBeNull();
      await kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
      await waitFor(() => expect(gonder).toHaveBeenCalledTimes(1));
      expect(gonder).toHaveBeenCalledWith({ ad: 'Deneme', soyad: 'Kişi' });
    });

    // "Alanda Enter formu bir kez gönderir" sınaması gerçek tarayıcıdadır: testler/e2e/kabuk-320.spec.ts.
    // Test kitaplığı formun dışındaki gönder düğmesini varsayılan düğme saymaz.

    it('eksik alan varsa hata yazar, alanı işaretler ve odağı ilk hatalı alana taşır', async () => {
      const kullanici = userEvent.setup();
      const { gonder } = disaridaCiz({ ad: 'Deneme' });
      const dugme = screen.getByRole('button', { name: 'Bilgileri kaydedin' });
      await kullanici.click(dugme);
      // Hata alanın altında yazar ve alana bağlıdır. Özet cümlesi ekran okuyucuya duyurulur.
      expect(await screen.findByText('Bu alanı doldurun.')).toBeInTheDocument();
      const uyari = await screen.findByRole('alert');
      expect(uyari).toHaveTextContent('Form gönderilmedi. 1 alanı düzeltin.');
      const soyad = screen.getByRole('textbox', { name: /Soyad/ });
      expect(soyad).toHaveAttribute('aria-invalid', 'true');
      expect(screen.getByRole('textbox', { name: /Ad/ })).not.toHaveAttribute(
        'aria-invalid',
        'true',
      );
      // Düğme sabit alt alandadır. Kullanıcı hatayı görsün diye odak ilk hatalı alana gider.
      await waitFor(() => expect(soyad).toHaveFocus());
      expect(soyad).toHaveAccessibleDescription(/Bu alanı doldurun\./);
      expect(gonder).not.toHaveBeenCalled();
      // Kullanıcı alanı düzeltince özet kalkar. Eski hata yeniden okunmaz.
      await kullanici.type(soyad, 'Kişi');
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });
  });
});

describe('SemaForm grupları', () => {
  const sema = {
    type: 'object',
    properties: {
      ad: { type: 'string', title: 'Ad' },
      adres: { type: 'string', title: 'Adres' },
      yeni: { type: 'string', title: 'Yeni alan' },
    },
  } as const;

  it('alanları başlıklara ayırır, gruplanmayan alanı kaybetmez', () => {
    render(
      <SemaForm
        sema={sema}
        onGonder={() => undefined}
        gonderEtiketi="Kaydedin"
        gruplar={[
          { baslik: 'Kişi', alanlar: ['ad', 'olmayan'] },
          { baslik: 'Yer', alanlar: ['adres'] },
          { baslik: 'Boş grup', alanlar: ['hic'] },
        ]}
        digerBasligi="Diğer ayarlar"
      />,
    );
    const kisi = screen.getByRole('group', { name: 'Kişi' });
    expect(within(kisi).getByLabelText('Ad')).toBeInTheDocument();
    expect(within(kisi).queryByLabelText('Adres')).not.toBeInTheDocument();
    const diger = screen.getByRole('group', { name: 'Diğer ayarlar' });
    expect(within(diger).getByLabelText('Yeni alan')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Boş grup' })).not.toBeInTheDocument();
  });
});

describe('SemaForm telefon alanı', () => {
  const telefonlu: JsonSema = {
    type: 'object',
    properties: {
      ad: { type: 'string', title: 'Ad' },
      telefon: { type: 'string', format: 'telefon', title: 'Telefon', maxLength: 20 },
    },
  };

  it('numarayı ülke koduyla gönderir', async () => {
    const { onGonder, kullanici } = ciz(telefonlu);
    await kullanici.type(screen.getByRole('textbox', { name: 'Telefon' }), '05551234567');
    await kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ telefon: '+90 555 123 45 67' }));
  });

  it('boş telefon formu engellemez ve veriye konmaz', async () => {
    const { onGonder, kullanici } = ciz(telefonlu);
    await kullanici.type(screen.getByRole('textbox', { name: 'Ad' }), 'Ayşe');
    await kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
    await waitFor(() => expect(onGonder).toHaveBeenCalledWith({ ad: 'Ayşe' }));
  });

  it('eksik numarada hatayı gösterir', async () => {
    const { onGonder, kullanici } = ciz(telefonlu);
    await kullanici.type(screen.getByRole('textbox', { name: 'Telefon' }), '555');
    await kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
    expect(await screen.findByText(/Numarayı 10 hane olarak yazın/)).toBeInTheDocument();
    expect(onGonder).not.toHaveBeenCalled();
  });

  it('dokunulmayan eski numara öteki alanın kaydını engellemez', async () => {
    const { onGonder, kullanici } = ciz(telefonlu, { telefon: '+90 555 12' });
    await kullanici.type(screen.getByRole('textbox', { name: 'Ad' }), 'Ayşe');
    await kullanici.click(screen.getByRole('button', { name: 'Bilgileri kaydedin' }));
    await waitFor(() =>
      expect(onGonder).toHaveBeenCalledWith({ ad: 'Ayşe', telefon: '+90 555 12' }),
    );
  });
});
