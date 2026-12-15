import { AuthGuard } from '@/components/AuthGuard';
import { AuthSplitCard } from '@/components/AuthSplitCard';

export default function SignupPage() {
  return (
    <AuthGuard mode="guest">
      <AuthSplitCard mode="signup" />
    </AuthGuard>
  );
}
