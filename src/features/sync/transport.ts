import type { Transport } from '@mm/core/sync/engine';
import type { PullResponse, PushRequest, PushResponse, ResetResponse, StatusResponse } from '@mm/core/sync/protocol';
import { authed } from '../account/api';

/** Sync endpoints of the API (server/src/routes/sync.ts), called with this phone's session. */
export const transport: Transport = {
  push: (body: PushRequest) => authed<PushResponse>('POST', '/sync/push', body),
  pull: (since: number, limit: number) => authed<PullResponse>('GET', `/sync/pull?since=${since}&limit=${limit}`),
  status: () => authed<StatusResponse>('GET', '/sync/status'),
  reset: () => authed<ResetResponse>('POST', '/sync/reset', {}),
};
