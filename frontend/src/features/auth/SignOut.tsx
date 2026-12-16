import * as Alert from '@radix-ui/react-alert-dialog';
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { logout } from '@/lib/api';
import { toast } from 'sonner';
export default function SignOut() {
  const [busy, set] = useState(false);
  async function leave() {
    set(true);
    try {
      await logout();
      toast.success('Signed out');
    } catch {
      toast.error(
        'Signed out on this device. Server revocation could not be confirmed.',
      );
    } finally {
      set(false);
    }
  }
  return (
    <Alert.Root>
      <Alert.Trigger asChild>
        <Button disabled={busy} variant="outline">
          <LogOut />
          Sign out
        </Button>
      </Alert.Trigger>
      <Alert.Portal>
        <Alert.Overlay className="fixed inset-0 bg-primary/60" />
        <Alert.Content className="fixed top-1/2 left-1/2 w-[min(90%,26rem)] -translate-1/2 space-y-4 rounded-2xl bg-white p-6">
          <Alert.Title className="text-xl font-bold">
            End your session?
          </Alert.Title>
          <Alert.Description>
            Sign out before handing this device to another team member.
          </Alert.Description>
          <div className="flex justify-end gap-3">
            <Alert.Cancel asChild>
              <Button variant="outline">Cancel</Button>
            </Alert.Cancel>
            <Alert.Action asChild>
              <Button onClick={leave}>Confirm sign out</Button>
            </Alert.Action>
          </div>
        </Alert.Content>
      </Alert.Portal>
    </Alert.Root>
  );
}
