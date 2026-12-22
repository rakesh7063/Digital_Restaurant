import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRef,
  useState,
  useEffect,
  type ReactNode,
  type ComponentProps,
} from 'react';
import { z } from 'zod';
import { ApiError, staff, session } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import { Notice, Loading } from '@/components/shared';
export function useSave(scope: string[], successToast?: string) {
  const client = useQueryClient();
  const lock = useRef(false);
  const [busy, set] = useState(false);
  const [error, fail] = useState('');
  const [message, tell] = useState('');
  async function save(
    path: string,
    body: unknown,
    method = 'PATCH',
    message = 'Changes saved',
  ) {
    if (lock.current) return false;
    lock.current = true;
    set(true);
    fail('');
    tell('');
    try {
      const result = await staff(path, z.unknown(), method, body);
      if (path === 'staff' && method === 'POST')
        message = z.object({ invitationSent: z.boolean() }).parse(result)
          .invitationSent
          ? 'Staff added. Private setup link emailed.'
          : 'Staff added. Setup email could not be sent. Check email settings and ask them to use Forgot password.';
      if (successToast) toast.success(successToast);
      else tell(message);
      return true;
    } catch (e) {
      fail(
        e instanceof ApiError && e.status === 409
          ? 'Conflict. Check for duplicate names, existing records or an unsettled session.'
          : e instanceof Error
            ? e.message
            : 'Unable to save. Refresh to check the latest data.',
      );
      return false;
    } finally {
      if (session.active()) await client.invalidateQueries({ queryKey: scope });
      lock.current = false;
      set(false);
    }
  }
  return {
    save,
    busy,
    error,
    clear: () => {
      fail('');
      tell('');
    },
    feedback: (
      <>
        {error && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="rounded-xl bg-teal-50 p-3 text-teal-900">
            {message}
          </p>
        )}
      </>
    ),
  };
}
export function Panel({
  children,
  title,
  close,
  busy = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-md space-y-5 bg-white p-6 text-foreground backdrop:bg-slate-950/50"
    >
      <header className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{title}</h2>
        <Button variant="outline" disabled={busy} onClick={close}>
          Cancel
        </Button>
      </header>
      {children}
    </dialog>
  );
}
export function Field({
  label,
  ...props
}: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="block space-y-2">
      <span>{label}</span>
      <Input required maxLength={100} {...props} />
    </label>
  );
}
export function Fields({
  children,
  busy,
  submit,
  label = 'Save',
}: {
  children: ReactNode;
  busy: boolean;
  submit: (d: FormData) => void;
  label?: string;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {children}
        <Button className="w-full">{busy ? 'Saving…' : label}</Button>
      </fieldset>
    </form>
  );
}
export function Pending({
  query,
}: {
  query: { error: Error | null; refetch: () => unknown };
}) {
  return query.error ? (
    <Notice title={query.error.message} retry={query.refetch} />
  ) : (
    <Loading />
  );
}
export const value = (data: FormData, key: string) =>
  String(data.get(key) ?? '').trim();
export const selectStyle =
  'mt-2 block min-h-12 w-full rounded-xl border border-border bg-white px-3';
export const urlProps = {
  type: 'url',
  pattern: 'https://.*',
  maxLength: 2048,
  required: false,
  placeholder: 'https://…',
};
export function Row({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-4 last:border-0">
      {children}
    </div>
  );
}
