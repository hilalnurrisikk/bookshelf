import { AuthGuard } from '@/components/AuthGuard';
import { AuthSplitCard } from '@/components/AuthSplitCard';

export default function LoginPage() {
  return (
    <AuthGuard mode="guest">
      <AuthSplitCard mode="login" />
    </AuthGuard>
  );
}
