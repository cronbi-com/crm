import { Navigate } from '@tanstack/react-router';

/**
 * Eski "Özet" adresi (`/yonetim`). Özet artık "Bugün" ekranının içindedir.
 * Paylaşılmış bağlantılar çalışsın diye adres durur. Adres "Bugün" ekranına yönlenir.
 * Yönlenme geçmişte yeni kayıt açmaz. Böylece geri düğmesi önceki ekrana döner.
 */
export default function YonetimOzetiYonlendirmesi() {
  return <Navigate to="/" replace />;
}
