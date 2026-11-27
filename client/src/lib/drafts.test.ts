import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';

const apiFetch = vi.fn();
vi.mock('./api', async (importOriginal) => ({ ...(await importOriginal<typeof import('./api')>()), apiFetch: (...a: unknown[]) => apiFetch(...a) }));

const { useDrafts, isOfflineError } = await import('./drafts');

const input = (amountPaise: number) => ({
  type: 'expense' as const,
  amountPaise,
  date: '2026-12-21',
  category: 'food' as const,
  paymentMethod: 'upi' as const,
  accountId: 'a'.repeat(24),
  creditCardId: null,
  recurrence: null,
  notes: '',
});

beforeEach(async () => {
  apiFetch.mockReset();
  for (const d of useDrafts.getState().drafts) await useDrafts.getState().discard(d.id);
});

describe('offline drafts', () => {
  it('persists drafts per user in IndexedDB', async () => {
    await useDrafts.getState().add({ id: 'key-0000000000000001', uid: 'me', input: input(100) });
    await useDrafts.getState().add({ id: 'key-0000000000000002', uid: 'someone-else', input: input(200) });
    useDrafts.setState({ drafts: [] });
    await useDrafts.getState().load('me');
    expect(useDrafts.getState().drafts.map((d) => d.id)).toEqual(['key-0000000000000001']);
    await useDrafts.getState().discard('key-0000000000000002');
  });

  it('syncs with the original idempotency key, flags rejected drafts, and stops when offline again', async () => {
    const add = useDrafts.getState().add;
    await add({ id: 'key-0000000000000010', uid: 'me', input: input(100) });
    await add({ id: 'key-0000000000000011', uid: 'me', input: input(200) });
    await add({ id: 'key-0000000000000012', uid: 'me', input: input(300) });
    await add({ id: 'key-0000000000000013', uid: 'me', input: input(400) });

    apiFetch
      .mockResolvedValueOnce({}) // synced
      .mockRejectedValueOnce(new ApiError(422, 'unknown_account', 'Choose one of your active accounts')) // rejected
      .mockRejectedValueOnce(new ApiError(0, 'network', 'offline')); // connection dropped

    const onSynced = vi.fn();
    const synced = await useDrafts.getState().sync('me', onSynced);

    expect(synced).toBe(1);
    expect(onSynced).toHaveBeenCalledOnce();
    expect(apiFetch).toHaveBeenCalledTimes(3);
    expect(apiFetch.mock.calls[0]![1].headers['Idempotency-Key']).toBe('key-0000000000000010');
    const left = useDrafts.getState().drafts;
    expect(left.map((d) => d.id)).toEqual(['key-0000000000000011', 'key-0000000000000012', 'key-0000000000000013']);
    expect(left[0]!.error).toMatch(/active accounts/);
    expect(left[1]!.error).toBeNull();

    // A later sync skips the rejected one and retries the rest with their original keys.
    apiFetch.mockResolvedValue({});
    await useDrafts.getState().sync('me');
    expect(apiFetch.mock.calls.slice(3).map((c) => c[1].headers['Idempotency-Key'])).toEqual(['key-0000000000000012', 'key-0000000000000013']);
    expect(useDrafts.getState().drafts.map((d) => d.id)).toEqual(['key-0000000000000011']);
  });

  it('never syncs another user’s drafts', async () => {
    await useDrafts.getState().add({ id: 'key-0000000000000020', uid: 'other', input: input(100) });
    apiFetch.mockResolvedValue({});
    await useDrafts.getState().sync('me');
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('recognises offline failures', () => {
    expect(isOfflineError(new ApiError(0, 'network', 'x'))).toBe(true);
    expect(isOfflineError(new ApiError(422, 'bad', 'x'))).toBe(false);
  });
});
