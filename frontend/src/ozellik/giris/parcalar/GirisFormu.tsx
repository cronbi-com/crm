import { Form, Input } from 'antd';
import { useTranslation } from 'react-i18next';
import type { GirisBilgisi } from '@/baglanti/oturum';
import { AnaDugme } from '@/katalog/AnaDugme';

/**
 * Frappe'nin ilk sistem yöneticisi. Her yeni sitede vardır ve adı e-posta değildir.
 * Yapay zekâ anahtarlarını kurulumdan sonra bu hesap yazar.
 */
const ILK_YONETICI = 'administrator';

/** Backend'in kabul ettiği iki ad: e-posta adresi ya da ilk sistem yöneticisinin adı. */
function yoneticiAdiMi(deger: unknown): boolean {
  return typeof deger === 'string' && deger.trim().toLowerCase() === ILK_YONETICI;
}

/** E-posta ve parola formu. Ekranın tek ana düğmesi "Giriş yapın" düğmesidir. */
export function GirisFormu({
  gonder,
  gonderiliyor,
}: {
  gonder: (bilgi: GirisBilgisi) => void;
  gonderiliyor: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Form<GirisBilgisi>
      layout="vertical"
      requiredMark={false}
      onFinish={gonder}
      aria-label={t('giris:rotalar.giris.baslik')}
    >
      <Form.Item
        label={t('giris:form.eposta')}
        name="eposta"
        rules={[
          { required: true, message: t('giris:dogrulama.epostaGerekli') },
          ({ getFieldValue }) =>
            yoneticiAdiMi(getFieldValue('eposta'))
              ? {}
              : { type: 'email', message: t('giris:dogrulama.epostaGecersiz') },
        ]}
      >
        {/* `type="email"` kullanılmaz: tarayıcının kendi denetimi yönetici adını reddeder. */}
        <Input
          type="text"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </Form.Item>
      <Form.Item
        label={t('giris:form.parola')}
        name="parola"
        rules={[{ required: true, message: t('giris:dogrulama.parolaGerekli') }]}
      >
        <Input.Password autoComplete="current-password" />
      </Form.Item>
      <AnaDugme htmlType="submit" block loading={gonderiliyor}>
        {t('giris:form.girisYapin')}
      </AnaDugme>
    </Form>
  );
}
