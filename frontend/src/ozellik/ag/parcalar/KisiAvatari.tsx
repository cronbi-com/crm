import { EyeInvisibleOutlined } from '@ant-design/icons';
import { Avatar } from 'antd';
import stiller from './KisiAvatari.module.css';

interface KisiAvatariOzellikleri {
  basHarfler: string;
  adGizli: boolean;
  kendisi: boolean;
  boyut?: 'normal' | 'buyuk';
}

/** Kişinin baş harfleri. Ad gizliyse göz simgesi çizilir. Ekran okuyucu adı metinden okur. */
export function KisiAvatari({
  basHarfler,
  adGizli,
  kendisi,
  boyut = 'normal',
}: KisiAvatariOzellikleri) {
  return (
    <Avatar
      aria-hidden="true"
      className={stiller.kok}
      data-kendisi={kendisi || undefined}
      data-gizli={adGizli || undefined}
      data-boyut={boyut}
      icon={adGizli ? <EyeInvisibleOutlined /> : undefined}
    >
      {adGizli ? null : basHarfler}
    </Avatar>
  );
}
