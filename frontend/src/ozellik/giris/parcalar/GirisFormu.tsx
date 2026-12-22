import { Form, Input } from 'antd';
import { useTranslation } from 'react-i18next';
import type { GirisBilgisi } from '@/baglanti/oturum';
import { AnaDugme } from '@/katalog/AnaDugme';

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
          { type: 'email', message: t('giris:dogrulama.epostaGecersiz') },
        ]}
      >
        <Input type="email" autoComplete="username" inputMode="email" spellCheck={false} />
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
