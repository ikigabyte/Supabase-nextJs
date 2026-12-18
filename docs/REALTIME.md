# Realtime architecture and troubleshooting

Source reviewed on 2026-12-18. Keep this file current when changing channels, recovery, or the connection indicator.

## How an update reaches the page

1. A UI action calls a server action in `utils/actions.ts`, which writes to Supabase using `utils/supabase/server.ts`. Some actions also trigger external production/Zendesk work.
2. Supabase Postgres Changes delivers authorized changes over the browser's WebSocket connection.
3. `utils/supabase/client.ts` provides one browser client per tab. Multiple channels use the same transport. Different tabs/devices have their own connections.
4. Listeners patch local React state or request a database snapshot. The mutation's HTTP response and the WebSocket event are separate: a disconnect warning does not, by itself, mean the write failed. Check the action response and saved row before repeating a change.

The production subscription effect depends on the client and queue type. Row changes, selections, browser online events and visibility changes keep the same listener mounted.

## Channels and consumers

| Channel | Table | Consumers | Update behavior |
| --- | --- | --- | --- |
| `orders_shared` | `public.orders`, all events | Navigation counts, production queues, Timeline line items | One subscription shared through `utils/supabase/orders-realtime.ts`; each consumer handles the same event locally. |
| `tracking_timeline_realtime` | `public.tracking_orders`, all events | Timeline | Patches eligible tracking rows; reconciles initial load, reconnects, incomplete deletes, and Recently Shipped's latest 100 rows. |
| `order_viewers_rt` | `public.order_viewers`, all events | Production page viewer indicators | Batches incoming selection changes after a 200 ms quiet period. Status is logged separately; viewer health does not drive the main orders indicator. |

The orders and tracking subscriptions intentionally listen across their tables. Filtering only on a queue's new status or `active=true` can miss transitions that remove rows from the current view.

Navigation refreshes the small `name_id, production_status` projection, paginated in batches of 1,000. Membership changes schedule a coalesced refresh after 2 seconds; notes-only updates do not normally query counts again. Production snapshots also paginate by 1,000. Timeline tracking reconciliation coalesces bursts over 250 ms.

Viewer selection writes use `updateOrderViewer()` in `utils/actions.ts`: delete the current user's previous viewer rows, then upsert the selected rows. Selecting many rows can therefore generate several database events; these are Postgres Changes events, not Supabase Presence messages.

## Connection lifecycle and recovery

- The browser client runs heartbeats in a Web Worker where supported and uses the SDK timer elsewhere. The SDK stops the worker on socket close. OS suspension and network outages can still interrupt delivery.
- The SDK retries transport errors, rejected joins and timeouts. A successful WebSocket upgrade alone does not confirm that a channel joined.
- After `orders_shared` reports `CLOSED`, the application recreates it after 1 second. Consecutive closures before a successful join double the delay up to 30 seconds. A successful subscription or removal of the last listener resets the delay. Obsolete callbacks are ignored.
- `reconnectOrders()` leaves healthy and joining channels alone. When the socket is down, the SDK can rejoin errored channels on the replacement socket. A channel still marked joined on a lost socket needs removal and replacement. Concurrent replacement requests share the operation.
- Production pages request recovery and fresh data on browser `online` events and when the tab becomes visible. The 15-minute visibility throttle for orders applies only after a successful subscription and initial snapshot while the socket is connected.
- After an orders error, timeout or closure, the production queue and navigation counts each check for changes over HTTP every 15 seconds while visible and online. Repeated errors keep the same polling interval. A tick skips pending or in-flight reads. Successful resubscription cancels polling and requests an immediate snapshot. Leaving the page cancels its polling. These reads never retry a user action.
- Production viewer indicators refresh on first load, successful subscription, visible tab return and network restoration. A missing or stale viewer channel is replaced independently of orders. Terminal closures retry after 1 second with doubling delays capped at 30 seconds. A delete without both viewer and order identifiers requests a fresh viewer list.
- Timeline line items, tracking rows and production viewers each use the same 15-second fallback for their own subscription. An orders failure refreshes Timeline line items for the current ID set. A tracking failure refreshes the current tracking view and retains its filters. Neither needs to wait for the other channel to recover.
- Timeline recreates a closed tracking channel after 1 second and cancels that retry when leaving or changing views. Each successful subscription stops its polling and triggers an immediate catch-up read.
- `utils/coalesced-refresh.ts` prevents an older in-flight snapshot from overwriting a newer event. Changing Timeline IDs or leaving the page cancels the previous line-item refresh and its polling.

Snapshots repair changes missed during an outage. A failed read can retry on a later poll or refresh trigger. A successful snapshot leaves the indicator red if the channel is still down. A green indicator confirms the subscription and does not guarantee that the latest snapshot succeeded.

The production page also queries the special `order_id=0` row every 30 minutes and compares its notes timestamp with the page's saved value. Its “page might be out of sync” message is a separate freshness signal, not a WebSocket diagnosis. That row also controls version/maintenance banners, which can take priority over the displayed connection warning.

## What the indicator means

`utils/supabase/realtime-status.ts` maps SDK statuses to the UI:

| UI state | Meaning |
| --- | --- |
| Amber `CONNECTING` / `connecting` | Subscription has not yet been confirmed. |
| Green `ACTIVE` / `live` | Orders channel subscribed; Timeline requires both its orders and tracking channels. |
| Amber `RECONNECTING` / `reconnecting` | An error, timeout, or closure occurred less than 5 seconds ago. Live updates may be delayed. |
| Red `DISCONNECTED` / `disconnected` | The interruption has continued for at least 5 seconds. Automatic recovery continues. Visible, online pages check affected data over HTTP every 15 seconds. |

Repeated failures do not extend the 5-second grace period. Recovery cancels the pending warning immediately. Production checkbox clicks during recovery remain available and show a brief warning about delayed updates. The older `REALTIME_IDLE_MS` constant in `order-organizer.tsx` is unused and has no effect on disconnect detection.

## Capture the next occurrence

After running a build containing these changes:

1. Open browser Developer Tools on the affected page. Enable **Preserve log** in Console and Network.
2. In Network, select **WS**, then the Supabase `/realtime/v1/websocket` request. Keep its Messages view open. Note the time, page, action, and whether the tab had been idle/backgrounded.
3. Perform the usual action. Inspect its HTTP/server-action response separately from the WebSocket. Avoid changing real orders solely as a test; use a designated test order if one is available.
4. In Console, inspect the diagnostic history:

   ```js
   console.table(window.stickerbeatRealtimeDiagnostics ?? [])
   ```

   To copy the history using Chrome/Arc DevTools:

   ```js
   copy(JSON.stringify(window.stickerbeatRealtimeDiagnostics ?? [], null, 2))
   ```

5. Match that UTC timestamp against the project's Supabase **Realtime logs** and **Realtime Reports**. Compare connection errors, channel joins, connected clients, and event volume at the time of the interruption.

Diagnostics keep the last 100 events in this tab's memory, including UTC timestamps, channel/heartbeat/transport/auth status, document visibility, `navigator.onLine`, subscription error messages, and available WebSocket close code/reason. They reset on a full reload. `navigator.onLine=true` does not prove the Supabase endpoint is reachable.

Healthy heartbeat entries are recorded without console warnings. Failures emit `[realtime]` warnings. Raw SDK payloads, row data, session objects, and connection URLs are not logged by this diagnostic code. WebSocket messages/HAR exports can contain credentials and private order data; use the compact diagnostic history for sharing instead.

`RECONNECT_REQUESTED` on `orders_shared` or `order_viewers_rt` marks application-initiated recovery. Distinguish it from a server/SDK `CLOSED` record when reviewing the sequence.

## Interpret the evidence before changing settings

| Evidence | Likely direction | Next step |
| --- | --- | --- |
| `heartbeat: timeout`, then transport close and multiple channel errors | Transport heartbeat was not acknowledged. | Compare idle/visibility timing, Wi-Fi/VPN/proxy behavior, worker errors, and Supabase incidents/logs. Compare another network/device. |
| All channels fail at the same time | Shared WebSocket/network/service issue is more likely than one row handler. | Inspect transport close and server logs first. |
| One channel fails, others/heartbeats continue | Channel-specific authorization, publication, or server subscription problem. | Read the channel error and Realtime system messages; inspect publication and SELECT/RLS permissions. |
| `TOKEN_REFRESHED` or sign-in events coincide with failures | Auth refresh might be involved; timing alone is not proof. | Check auth request outcomes and channel authorization errors without logging JWTs. |
| Rate/connection/join limit errors in WS messages or Supabase logs | Project limit was reached. | Confirm measured peaks; reduce duplicate tabs/subscriptions or burst traffic before changing limits. |
| WebSocket close `1006` | Abnormal closure; the code does not identify the cause. | Correlate heartbeat, network, and server records. |
| Action HTTP request fails while heartbeats/channels remain healthy | Mutation/server-action failure. | Diagnose the action response and server logs separately. |
| `Background refresh failed:` after reconnection | Socket may be restored while reconciliation failed. | Inspect query/auth errors and refresh; consider bounded query retries if failures recur. |

For read-only publication inspection in Supabase SQL Editor:

```sql
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime'
  and schemaname = 'public'
  and tablename in ('orders', 'tracking_orders', 'order_viewers');
```

An absent table needs investigation before any publication change. Existing SELECT/RLS rules also govern delivered changes. No database, publication, policy, or service-limit changes are part of this source patch.

## SDK and connection diagnosis

Both lockfiles now resolve `@supabase/ssr` **0.10.3**, `@supabase/supabase-js` and Realtime **2.107.0**, and `@supabase/phoenix` **0.4.5**. The SDK defaults to a 25-second heartbeat. Diagnostics use `heartbeatCallback` and retain only selected transport and worker events from the logger. To check the runtime dependency chain, resolve each package from its importer.

```sh
node -e 'const p=require("path"); let dir=process.cwd(); for(const name of ["ssr","supabase-js","realtime-js","phoenix"]) { const entry=require.resolve("@supabase/"+name,{paths:[dir]}); console.log(entry); dir=p.dirname(entry) }'
```

The previous pnpm build used Realtime 2.11.2, while npm locked 2.107.0. In a controlled test, the older client could stay in `joining` after an initial rejection. It also left three workers active after two simulated reconnects. Simultaneous ticks triggered a false heartbeat timeout. The updated client retried the rejected join, retained one worker and stopped it on cleanup. These are reproducible failure modes. The cause of an individual production disconnect still requires the affected tab's diagnostics.

## Validation and remaining boundaries

Local checks:

```sh
node --test tests/*.test.cjs
npx tsc --noEmit
npm run build
git diff --check
```

All 32 tests, TypeScript, the local production build and the diff check passed on 2026-12-18. The SDK regression test exercises a rejected join and worker cleanup using an in-memory transport.

The Dia check used the Print and Timeline components with the installed Supabase client, a local HTTP and WebSocket simulator, and a fictional `TEST-REALTIME` order. The Print socket closed while hidden and both channels still reported joined. Returning restored the viewer subscription, cleared the missed exit and displayed subsequent viewer events. A viewer-only closure also recovered. With joins withheld for 17 seconds, both pages stayed red while the viewer, Timeline note and ticket status updated on the 15-second poll. Both pages reconciled further changes on rejoin, then stopped polling.

The Chrome checks used built Print and Cut pages with synthetic sessions, intercepted WebSockets, accelerated worker ticks and fixture data. A sustained rejected join turned red, polling reconciled a missed removal, and recovery restored the queue. Two subsequent socket drops left one worker running. Both pages and their counts agreed on a simulated move from Print to Cut. Simulated visibility and online events recovered a failed subscription without a reload.

A separate read-only check joined all three channels with the public client and received a heartbeat reply. Signed-in production delivery, background suspension and token rotation still require verification with authorized sessions.

## Pre-deployment browser checklist

Use a local/preview build containing the patch, two independent authorized browser sessions, and designated test data. A local frontend can still point to the production database and invoke production webhooks; verify the test environment before moving or deleting orders.

| Test | Expected result |
| --- | --- |
| Normal changes | Change notes, assignee, and queue status in session A. Session B updates without reload. A moved order leaves the old queue and enters the new one; navbar counts settle after their existing 2-second delay. |
| Missed updates during an outage | Interrupt session A's connection, change the test order in B, then restore A. A catches up automatically, including removals and changes that happened while disconnected. |
| Brief and sustained interruptions | After a channel failure is detected, amber appears immediately; recovery within 5 seconds avoids a red banner. A longer failure becomes red, and recovery clears the banner and checkbox warning toast. The 5-second timer starts at failure detection, not when connectivity was physically lost. |
| Rejected join with HTTP available | Keep the orders join failing for over 15 seconds. The visible production queue and counts catch up on the next poll and stay red until subscribed. Verify that polling stops after recovery. |
| Overlapping changes and queries | Slow snapshot queries while B updates or removes a test row. A must not restore the removed row or revert newer data when an older request finishes. A full initial/reconnect refresh must eventually finish under realistic event traffic. |
| Timeline and navigation | Repeat recovery in Active, Recently Shipped, and Sync Conflicts views. Switch views/routes during recovery; verify correct rows and no accumulating channels or repeated late warnings from the previous page. |
| Idle tab and auth refresh | Background A for at least 16 minutes, make changes in B, then return. Repeat across an auth token refresh and confirm subsequent changes still arrive. |
| Viewer indicators | Change selected rows in B and verify A's viewer names still update after recovery. Investigate viewer-only staleness separately from the orders indicator. |

Capture `window.stickerbeatRealtimeDiagnostics` before reloading if anything fails. A saved mutation must not be repeated merely because its realtime delivery was delayed.

## Tradeoffs and remaining risks

- The red banner is delayed by 5 seconds after detection. Amber still signals delayed updates, and checkbox actions remain allowed while reconnecting; the grace period does not guarantee current data.
- Successful subscriptions request complete queue snapshots. Initial connection and unstable/repeated reconnects can increase database reads and briefly delay rendering large queues.
- Snapshot invalidation favors newer events. Sustained table activity can repeatedly discard an in-flight snapshot and postpone completion of initial/catch-up loading, even when the events concern another queue.
- Repeated terminal tracking-channel closures schedule repeated 1-second joins. Monitor channel-join/error volume if a persistent authorization or service problem causes a reconnect loop.
- During a sustained outage each affected dataset can trigger four extra snapshots per minute per visible, online tab. Paginated snapshots may require multiple HTTP reads. HTTP outages also prevent these reads. A successful subscription ends polling even if a later snapshot fails.
- Diagnostics are limited to 100 in-memory events. Reloads erase them and prolonged failure loops can produce many console warnings.

Deployment gate: both sessions must agree on saved order state after reconnection without a manual reload, and realistic event traffic must not leave initial/catch-up loading stalled. Automated checks alone do not establish those properties in a real browser.

Official references: [heartbeat monitoring](https://supabase.com/docs/guides/troubleshooting/realtime-heartbeat-messages), [background disconnections](https://supabase.com/docs/guides/troubleshooting/realtime-handling-silent-disconnections-in-backgrounded-applications-592794), [Realtime limits](https://supabase.com/docs/guides/realtime/limits), and [Realtime reports](https://supabase.com/docs/guides/observability/reports). Current documentation can describe APIs newer than this project's resolved SDK.
