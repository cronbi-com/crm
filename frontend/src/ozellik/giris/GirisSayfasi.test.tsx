import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  OTURUM_SORGU_ANAHTARI,
  OturumHatasi,
  useOturum,
  type CikisDurumu,
  type Oturum,
  type OturumPortu,
} from '@/baglanti/oturum';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { kisiTaslagiYaz, sahaSil, yeniTaslak } from '@/baglanti/saha';
import { sahaAc, sahaKapat } from '@/baglanti/saha/depo';
import { CikisDugmesi } from './CikisDugmesi';
import GirisSayfasi from './index';
import { giristeCiz } from './test/cizim';

const ayse: Oturum = {
  kullanici: { ad: 'Ayşe Yılmaz', eposta: 'ayse@ornek.test' },
  roller: ['ortak'],
  aktifRol: 'ortak',
  ortakKodu: 'istoc-cozum-05',
  proje: 'istoc',
};

function port(baslangic: Oturum | null, giris?: OturumPortu['girisYap']): OturumPortu {
  let mevcut = baslangic;
  return {
    mevcutOturum: () => Promise.resolve(mevcut),
    girisYap:
      giris ??
      vi.fn(() => {
        mevcut = ayse;
        return Promise.resolve(ayse);
      }),
    cikisYap: vi.fn(() => {
      mevcut = null;
      return Promise.resolve();
    }),
    csrfBelirteci: () => null,
  };
}

afterEach(() => {
  window.sessionStorage.clear();
  void sahaSil();
});

describe('GirisSayfasi', () => {
  it('shows one heading, the form and one primary button', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(await screen.findByRole('heading', { level: 1, name: 'Giriş' })).toBeInTheDocument();
    expect(await screen.findByLabelText('E-posta')).toBeInTheDocument();
    expect(screen.getByLabelText('Parola')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Giriş yapın' })).toHaveLength(1);
  });

  it('tells the user what to do when the e-mail is empty', async () => {
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    await kullanici.click(await screen.findByRole('button', { name: 'Giriş yapın' }));
    expect(await screen.findByText('E-posta adresinizi yazın.')).toBeInTheDocument();
    expect(screen.getByText('Parolanızı yazın.')).toBeInTheDocument();
  });

  it('shows a warning that says what to do when the password is wrong', async () => {
    const kullanici = userEvent.setup();
    const yanlis = vi.fn(() =>
      Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.girisHatali, 'x', 401)),
    );
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null, yanlis) });
    await kullanici.type(await screen.findByLabelText('E-posta'), 'ayse@ornek.test');
    await kullanici.type(screen.getByLabelText('Parola'), 'yanlis');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yapın' }));
    const uyari = await screen.findByText(/E-posta ya da parola yanlış/);
    expect(uyari.closest('[data-tur="uyari"]')).not.toBeNull();
    expect(screen.getByText('Giriş yapılamadı')).toBeInTheDocument();
  });

  it('logs in and opens the page saved when the session expired', async () => {
    window.sessionStorage.setItem('sp-donus-adresi', '/odemeler');
    window.sessionStorage.setItem('sp-oturum-goruldu', '1');
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(await screen.findByText('Oturumunuz kapandı')).toBeInTheDocument();
    await kullanici.type(screen.getByLabelText('E-posta'), 'ayse@ornek.test');
    await kullanici.type(screen.getByLabelText('Parola'), 'ornek-parola');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yapın' }));
    expect(await screen.findByText('Hedef: /odemeler')).toBeInTheDocument();
  });

  it('offers continue and logout when the session is open', async () => {
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(ayse) });
    expect(await screen.findByText('Ayşe Yılmaz olarak girdiniz.')).toBeInTheDocument();
    expect(screen.getByText('Rolünüz Ortak.')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Çıkış yapın' }));
    expect(await screen.findByText('Çıkış yaptınız')).toBeInTheDocument();
    expect(screen.getByLabelText('E-posta')).toBeInTheDocument();
  });

  it('lists the sample people in development', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(
      await screen.findByRole(
        'heading',
        { level: 2, name: 'Örnek kişiyle girin' },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    for (const ad of ['Sahip', 'Muhasebe', 'Operasyon', 'Ağ lideri', 'Marka elçisi']) {
      expect(screen.getByRole('button', { name: `${ad} olarak girin` })).toBeInTheDocument();
    }
  });
});

describe('açık oturumda çıkış', () => {
  it('cihazda yarım kayıt varsa çıkıştan önce sorar, vazgeçilince silmez', async () => {
    const k = userEvent.setup();
    const p = port(ayse);
    sahaAc({ proje: 'istoc', eposta: ayse.kullanici.eposta });
    kisiTaslagiYaz('aday:ADY-0001:yeni', {
      zaman: Date.now(),
      istek: { kimlik: 'istek-kimligi-1' },
      taslak: {
        ...yeniTaslak(),
        kisiler: [{ kimlik: 'k1', yuzler: {}, alanlar: { ad: 'Deniz Örnek' } }],
      },
    });
    // Giriş sayfasında depo açık olmayabilir. Sayı cihazdan okunur.
    sahaKapat();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: p });
    await k.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    expect(
      screen.getByText('Yarım kalan 1 kaydınız var. Çıkış yaparsanız silinir.'),
    ).toBeInTheDocument();
    expect(p.cikisYap).not.toHaveBeenCalled();
    // Basılan düğme ekrandan kalktı. Odak kaybolmaz, soruya geçer ve vazgeçince geri döner.
    const kal = screen.getByRole('button', { name: 'Çıkış yapmayın' });
    expect(kal).toHaveFocus();
    // Odak sorunun metnini de okutur.
    expect(kal).toHaveAccessibleDescription(
      'Yarım kalan 1 kaydınız var. Çıkış yaparsanız silinir.',
    );
    await k.click(screen.getByRole('button', { name: 'Çıkış yapmayın' }));
    expect(screen.getByRole('button', { name: 'Çıkış yapın' })).toHaveFocus();
    expect(JSON.stringify({ ...window.localStorage })).toContain('Deniz');
    await k.click(screen.getByRole('button', { name: 'Çıkış yapın' }));
    await k.click(screen.getByRole('button', { name: 'Silin ve çıkış yapın' }));
    expect(await screen.findByText('Çıkış yaptınız')).toBeInTheDocument();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Deniz');
  });
});

describe('CikisDugmesi', () => {
  it('logs out and opens the login page', async () => {
    const kullanici = userEvent.setup();
    const p = port(ayse);
    giristeCiz(<CikisDugmesi />, { port: p, yol: '/giris' });
    await kullanici.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    await waitFor(() => expect(p.cikisYap).toHaveBeenCalled());
  });
});

describe('sunucudaki çıkışın sonucu', () => {
  const portlu = (durum: CikisDurumu) => ({
    ...port(null),
    cikisDurumu: () => durum,
    cikisiTamamla: vi.fn(() => Promise.resolve()),
  });

  it('çıkış bitince parolanın sorulacağını söyler', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: portlu('tamam') });
    expect(await screen.findByText(/Yeniden girerken parolanız sorulur/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Giriş yapın' })).toBeInTheDocument();
  });

  it.each([
    ['yarim', 'Çıkış tamamlanmadı', 'Çıkışı tamamlayın', 'Açık hesapla girin'],
    ['baska-hesap', 'Tarayıcıda başka bir hesap açık', 'O hesaptan çıkın', 'O hesapla girin'],
    ['acik-hesap', 'Tarayıcıda bir hesap açık', 'Açık hesaptan çıkın', 'Açık hesapla girin'],
  ] as const)('%s: kişi seçmeden kimse içeri alınmaz', async (durum, baslik, cikin, girin) => {
    const kullanici = userEvent.setup();
    const p = portlu(durum);
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: p });
    expect(await screen.findByText(baslik)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Giriş yapın' })).toBeNull();
    // Başka hesap açık olsa da kişinin kendi hesabı kapanmıştır. Bu ayrıca söylenir.
    expect(screen.queryAllByText('Çıkış yaptınız')).toHaveLength(durum === 'baska-hesap' ? 1 : 0);
    expect(screen.getByRole('button', { name: girin })).toBeInTheDocument();
    expect(p.girisYap).not.toHaveBeenCalled();
    await kullanici.click(screen.getByRole('button', { name: cikin }));
    expect(p.cikisiTamamla).toHaveBeenCalledOnce();
  });

  it.each([
    'tamam',
    'yarim',
    'baska-hesap',
    'acik-hesap',
    'izinsiz-hesap',
    'sunucuda-acik',
  ] as const)('%s: ekran okuyucu sonucu bir kez duyar', async (durum) => {
    const { container } = giristeCiz(<GirisSayfasi adresKimligi="giris" />, {
      port: portlu(durum),
    });
    // Odak sonuca gelir. Sonucu ayrıca duyuran bir canlı bölge yoktur.
    const sonuc = await screen.findByRole('group', { name: /^(Bilgi|Uyarı)/ });
    await waitFor(() => expect(sonuc).toHaveFocus());
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(0);
    for (const bolge of container.querySelectorAll('[aria-live]'))
      expect(bolge).toBeEmptyDOMElement();
  });

  it.each([
    ['oturum-baglanti-yok', /Çıkış tamamlanamadı\. İnternet bağlantınızı/],
    ['oturum-sunucu-hatasi', /Çıkış tamamlanamadı\. Sistemde bir sorun/],
  ])('%s: çıkış tamamlanamazsa kişi aynı ekranda yeniden dener', async (kod, metin) => {
    const kullanici = userEvent.setup();
    const p = portlu('baska-hesap');
    p.cikisiTamamla.mockRejectedValueOnce(new OturumHatasi(kod, 'x'));
    const { container } = giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: p });
    const dugme = await screen.findByRole('button', { name: 'O hesaptan çıkın' });
    const bolge = container.querySelector('[aria-live="polite"]');
    await kullanici.click(dugme);
    // Hata, düğmeye basmadan önce de sayfada olan tek bölgeye yazılır.
    expect((await screen.findByText(metin)).closest('[aria-live]')).toBe(bolge);
    expect(bolge?.querySelector('[role="status"]')).toBeNull();
    expect(dugme).toHaveFocus();
    expect(dugme).not.toHaveClass('ant-btn-loading');
    await kullanici.click(dugme);
    expect(p.cikisiTamamla).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(metin)).toBeNull();
  });

  it('izni olmayan hesapta tek uyarı çıkar ve çıkış yolunu anlatır', async () => {
    const kullanici = userEvent.setup();
    const p = {
      ...portlu('izinsiz-hesap'),
      mevcutOturum: () =>
        Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.hesapYok, 'izin yok', 403)),
    };
    const { container } = giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: p });
    expect(await screen.findByText('Bu hesabın izni yok')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-tur="uyari"]')).toHaveLength(1);
    expect(screen.queryByText(/başka bir hesap açık/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Giriş yapın' })).toBeNull();
    await kullanici.click(screen.getByRole('button', { name: 'Bu hesaptan çıkın' }));
    expect(p.cikisiTamamla).toHaveBeenCalledOnce();
  });

  it('sunucu oturumu kapanmadıysa parola sorulacağını söylemez', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: portlu('sunucuda-acik') });
    expect(await screen.findByText('Bu ekrandan çıktınız')).toBeInTheDocument();
    expect(screen.getByText(/Hesabınız bu tarayıcıda hâlâ açık olabilir/)).toBeInTheDocument();
    expect(screen.queryByText(/parolanız sorulur/)).toBeNull();
    expect(screen.queryByText(/çerez/)).toBeNull();
    const sonuc = screen.getByRole('group', { name: /^Uyarı/ });
    expect(within(sonuc).getAllByRole('listitem')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Giriş yapın' })).toBeInTheDocument();
  });

  it('menüden çıkan kişi de giriş sayfasında sonucu görür', async () => {
    const kullanici = userEvent.setup();
    let acik: Oturum | null = ayse;
    const p: OturumPortu = {
      ...port(ayse),
      mevcutOturum: () => Promise.resolve(acik),
      cikisYap: () => {
        acik = null;
        return Promise.resolve();
      },
    };
    function Ekran() {
      const { oturum } = useOturum();
      return oturum ? <CikisDugmesi /> : <GirisSayfasi adresKimligi="giris" />;
    }
    // Oturum baştan bilinir. Yoksa basılan düğme, oturum gelirken değişen ekranda kalabilir.
    const istemci = new QueryClient();
    istemci.setQueryData(OTURUM_SORGU_ANAHTARI, ayse);
    giristeCiz(<Ekran />, { port: p, istemci });
    await kullanici.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    expect(await screen.findByText('Çıkış yaptınız')).toBeInTheDocument();
  });

  it.each([
    ['oturum-sunucu-hatasi', /Sistemde bir sorun var/, /İnternet/],
    ['oturum-sonuc-belirsiz', /Hesabınız açık kalmış olabilir/, /hâlâ açık/],
  ])('%s: çıkışın neden olmadığını doğru anlatır', async (kod, var_, yok) => {
    const kullanici = userEvent.setup();
    const p = { ...port(ayse), cikisYap: vi.fn(() => Promise.reject(new OturumHatasi(kod, 'x'))) };
    const { container } = giristeCiz(<CikisDugmesi />, { port: p });
    const dugme = await screen.findByRole('button', { name: 'Çıkış yapın' });
    const bolge = container.querySelector('[aria-live="polite"]');
    expect(bolge).toBeEmptyDOMElement();
    await kullanici.click(dugme);
    expect((await screen.findByText(var_)).closest('[aria-live]')).toBe(bolge);
    expect(bolge?.querySelector('[role="status"]')).toBeNull();
    expect(screen.queryByText(yok)).toBeNull();
  });

  it('çıkış olmazsa hesabın açık kaldığını söyler', async () => {
    const kullanici = userEvent.setup();
    const p = {
      ...port(ayse),
      cikisYap: vi.fn(() => Promise.reject(new OturumHatasi('oturum-baglanti-yok', 'x'))),
    };
    giristeCiz(<CikisDugmesi />, { port: p });
    await kullanici.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    expect(await screen.findByText(/Çıkış yapılamadı. Hesabınız hâlâ açık/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Çıkış yapın' })).toBeEnabled();
  });
});
