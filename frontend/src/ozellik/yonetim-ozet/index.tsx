import { Navigate } from '@tanstack/react-router';

/**
 * Eski "Özet" adresi (`/yonetim`). Özet artık Dashboard sayfasının "Hakediş" bölümündedir.
 * Paylaşılmış bağlantılar çalışsın diye adres durur. Adres Dashboard sayfasına yönlenir.
 * Yönlenme geçmişte yeni kayıt açmaz. Böylece geri düğmesi önceki ekrana döner.
 */
export default function YonetimOzetiYonlendirmesi() {
  return <Navigate to="/dashboard" replace />;
}
