import { Input } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { forwardRef, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';

/** Soru kutusunun yazı alanı. Ekran okuyucu için "Sorunuz" adını taşır. */
export const SoruAlani = forwardRef<TextAreaRef, ComponentProps<typeof Input.TextArea>>(
  function SoruAlani(ozellikler, ref) {
    const { t } = useTranslation();
    return (
      <Input.TextArea {...ozellikler} ref={ref} aria-label={t('asistan:niyet.girdiEtiketi')} />
    );
  },
);
