# Shadow Life Android

旧安装的迁移与恢复保留在此目录。Android 新功能、模型生成、测试与发版统一在 [Shadow App](https://github.com/Cylunex/shadow-app) 维护。以下命令适用于历史版本。

Android is the primary daily client. It is a native Kotlin/Jetpack Compose application with package ID
`com.shadow.life`; it does not host the product Web UI or a Basic Auth prompt.

The standalone `app` and the Shadow Android host both consume `:embedded`. This Android library compiles the
same Compose screens, navigation, workers, resources, and feature metadata from `app/src` and `client/features`.
It depends on `core:model` for presentation and session models, `core:data` for encrypted Room/session storage,
`core:designsystem` for Compose components, and `devices` for device protocols and sync logic. Each application
owns its Android package, launcher, login callback registration and system share entry.
Life restores encrypted sessions in the background. If the device keystore is inaccessible, the Life screen
offers retry and return, and device capture pauses until it can verify an active account.

The Life home shows common services, recent records/messages, and the configurable card feed in that order.
The top-left module picker switches Life, Health, Meals, Money, Travel, Items and Library. Each module keeps its
own navigation and saved page state; the service center searches both functions and records and opens specific
sections directly. Contextual quick capture preserves the current module. See the
[module navigation delivery](../../docs/execution/life-module-navigation-2026-11-05.md).
Manual forms for expense, meal, health, visit and library
capture remain available without an Agent. The same composer can start and continue a native Agent conversation;
only Executor-authenticated operation events are presented as committed results. Records use the paginated
server-side `life.search` capability, and detail pages render explicit domain sections instead of recursive JSON.
If the mobile SSE subscription drops, Android resumes the durable Agent run from its last persisted sequence,
deduplicates Executor receipts, and waits for a terminal or input-required state instead of presenting a partial
transport response as complete.
Timeline, search, and domain lists retain server cursors for incremental loading. Editable meal, money, manual
health, trip, and library details submit version-checked correction commands through the same encrypted queue.
Manual capture keeps the local fact date editable. Expense capture preserves optional category and payment
method. Refund capture selects a visible CNY transaction. Foreign refunds can be linked through the Life CLI
or Losna. The foreign money screen supports original-currency capture and bank settlement for both expenses and refunds. Meal capture accepts multiple food lines and optional decimal
quantity/unit pairs without fabricating nutrition values. Library capture accepts content without forcing a title
and derives a bounded default from its first line.
Reads use typed presentation models backed by the Life API, while
writes first enter the account-bound encrypted command queue and retain their command ID until the authoritative
receipt is known.
Settings exposes account-scoped pending, reconciling, failed, completed and encrypted-attachment counts. Retry
keeps the original command identities; clearing terminal rows requires an inline destructive confirmation and
never removes pending or unknown-outcome work.
The settings flow includes a native reminder inbox. Business notification state, inbox read state and per-device
delivery state are independent; Android requests notification permission only when reminders are enabled and
keeps generic reminder content in the in-app inbox when permission is denied.
Health, money, travel, meal and library entries open native domain workspaces with their own source, planning,
trip, shopping or content summary while retaining server-side search, pagination and typed detail navigation.
The dedicated Library root also retains its server cursor, deduplicates appended pages and keeps search paging
separate from the unfiltered list. Review details retain metric values, original currency labels, coverage and
openable evidence instead of reducing a review to JSON keys. Health cards distinguish missing permission, no
record, partial read failure and real values; unavailable measurements are never rendered as zero.

The device layer also carries the verified Shadow Health integrations. Xiaomi Body Composition Scale 2
(`XMTZC05HM`) and S400 (`MJTZC01YM`) advertisements are parsed locally in an on-demand foreground BLE session;
stable weight, impedance, optional heart rate and profile-derived body composition enter the encrypted Life
command queue before upload. S400 bindkeys and the optional sex/birth-date/height profile are stored with the
Android Keystore and never embedded in source or server configuration. Samsung Health Data SDK 1.1.0 requests all
25 supported read permissions and paginates every directly readable type. Provider-native records preserve common
metadata and every public SDK field, including continuous series, exercise routes/logs and swimming intervals, in
raw archive revisions even when Life does not project the field yet. Steps, activity and goal aggregates are archived
as well. Oversized route payloads are split into ordered, lossless archive chunks below the command-body limit. When
the optional Health Connect integration is explicitly enabled and the matching permission is already granted,
Samsung steps/sleep/exercise and weight remain archived but are not projected into both paths, avoiding duplicate
dashboard facts. Health Connect is disabled by default; Samsung direct sync remains the primary health source.
After Samsung permission has been granted, returning to Life requests an immediate sync and keeps the 30-minute
background schedule. The reader checkpoints each processed page and completed type and starts upload while it
continues reading. Settings shows read and upload timestamps separately, plus queued failures by source and reason. Xiaomi Scale 2/S400 scanning reports scan start, first matching advertisement, stable measurement, local
queueing and server commit in the same visible panel; the latest accepted weight remains visible after the service
notification closes.

Android `ACTION_SEND` and `ACTION_SEND_MULTIPLE` enter an account-assignment confirmation before any business
write. Shared text is captured with a stable command identity. Every shared attachment is copied immediately
from its temporary content URI into an app-private encrypted file, receives its own stable upload/command
identity, and is later uploaded and captured by the recoverable sync worker.
The share ingress identity survives activity/process recreation, while an explicit discard remains discarded.

A library detail can share a reference such as `shadow://life/library/library_example?revision=2`.
Opening it requests the item from the active account in a read-only view. The app displays a changed-revision
notice when the saved reference no longer matches and requires an online permission check before showing content.
Original display names are retained in the encrypted attachment workflow and become the default library title.

## Daily planning and offline travel

Food stock now shows the server's expiry decisions, date/time zone and loaded coverage, with filters for
upcoming, past, unknown and empty batches. Corrections retain the original batch/revision and notes.
The owned-items section searches names and storage paths, filters return/warranty windows, and preserves
unknown dates and truncated coverage in both the list and detail.

Money planning supports previous/next month and return-to-current-month navigation. Budget editing keeps its
original category identity and labels gross expense usage explicitly. Recurring occurrences show original
and adjusted dates, unknown amounts, pending/all states and coverage; marking an occurrence handled does not
create a payment. Offline itineraries retain out-of-range arrangements, overnight lodging, end/arrival times,
confirmation details and distinct packed/skipped/needed checklist states.

See [native and Agent delivery](../../docs/execution/native-agent-daily-2026-10-22.md) and
[reference projects](../../docs/research/native-agent-reference-2026-10-22.md).

## App experience

The native app keeps a configurable home card feed, including the weighing receiver, with pinning, drag ordering and compact metric cards. Quick capture and the assistant have separate entries. Account-scoped encrypted capture drafts, version-bound corrections, searchable selectors, original-file export, inline food corrections and a persistent capture status strip keep tasks recoverable. See the [experience design](../../docs/architecture/android-experience-design.md) and [delivery scope](../../docs/execution/android-experience-complete-2026-10-30.md).

## Local configuration

Set deployment-specific values in the user Gradle properties file or on the Gradle command line. Do not commit
real endpoints, subject mappings, credentials or signing paths.

```properties
SHADOW_API_BASE=https://api.example.com
SHADOW_OIDC_ISSUER=https://identity.example.com
SHADOW_OIDC_CLIENT_ID=REPLACE_PUBLIC_CLIENT_ID
SHADOW_OIDC_REDIRECT_URI=com.shadow.life:/oauth2redirect
SHADOW_OIDC_REDIRECT_SCHEME=com.shadow.life
SHADOW_OIDC_RESOURCE=https://api.example.com
HEALTH_CONNECT_ENABLED=false
SAMSUNG_HEALTH_DATA_AAR=/absolute/local/path/samsung-health-data-api-1.1.0.aar
AMAP_MAPS_API_KEY=REPLACE_ANDROID_AMAP_KEY
GOOGLE_MAPS_API_KEY=REPLACE_ANDROID_GOOGLE_MAPS_KEY
```

Alternatively, set `SHADOW_MAP_KEYS_FILE` in the ignored Android `local.properties` file to an external Java
properties file. The build accepts `AMAP_MAPS_API_KEY` / `GOOGLE_MAPS_API_KEY` there and also the legacy local
aliases `amap-key` / `googlemap-apikey`. Values from `-P` or direct `local.properties` entries take precedence.
The AMap Web `jscode` value is deliberately not consumed by the native Android SDK.

The travel map can switch between native AMap and Google Maps. Use Android-app keys restricted to the
`com.shadow.life` package and its signing certificate; never reuse a browser or Web Service key. Missing keys
do not break the build: the app keeps a coordinate/track preview and labels that provider as unconfigured.
AMap is initialized only after the user accepts its first-use privacy disclosure.

The Samsung AAR is vendor-distributed and intentionally ignored by Git. Builds without the property remain
valid but expose Samsung direct sync as unavailable. Release builds must point at the reviewed local AAR. Samsung
Health Data SDK 1.1.0 requires Android 10, so the unified app uses `minSdk 29`. Xiaomi Scale 2 needs no key; S400
requires its 32-hex-character BLE bindkey in the in-app encrypted scale settings.

When building from the Shadow host, pass `-PSHADOW_LIFE_CONFIG_FILE=/absolute/path/to/life.properties` for
the Life API, OIDC and map settings. The host registers the `com.shadow.app` scheme and Life defaults to
`com.shadow.app:/life/oauth2redirect`. Register that callback for the Life public OIDC client and authorize
map keys for the host package and signing certificate. Supply the optional Samsung SDK with a Gradle property
named `SAMSUNG_HEALTH_DATA_AAR` in either build. The standalone Life app keeps its own callback and configuration.

The OIDC client is public and uses Authorization Code + PKCE/S256. The authorization request asks for the exact
Life API resource. Android treats the access token as an opaque bearer and activates an account only after
`GET /api/me` returns the server-owned Life subject mapping. Session generation fences late login and refresh
callbacks after logout or account switching.
Local logout increments the session generation first, cancels account-specific sync work, clears usable local
tokens, and then makes a best-effort refresh-token revocation when the provider advertises that endpoint.
The versioned authenticated `/api/project-links` directory is supplied by the server's local
`SHADOW_PROJECT_LINKS_FILE` (preferred) or inline `SHADOW_PROJECT_LINKS` configuration. App Links first target an installed Android package and then fall back to an HTTPS Custom Tab;
browser links open directly in a Custom Tab. Life credentials are never appended to either URL.

## Verification

Use JDK 17 and an Android 36 SDK:

```bash
gradle :app:compileDebugKotlin :app:testDebugUnitTest :core:data:testDebugUnitTest :devices:testDebugUnitTest :app:lintDebug
```

When `HEALTH_CONNECT_ENABLED=true`, Health Connect requests the background-read permission only when the installed
provider advertises that feature; otherwise it is neither scheduled nor exposed in the native UI. Production request
construction and round-state regressions remain available through
`pnpm test:android-health`; `:devices:testDebugUnitTest` covers the retained Scale 2/S400 frames and Xiaomi body
composition formula. Compilation is not physical-device acceptance. Signed builds, Samsung registration and BLE
hardware validation remain release gates.

## Activity capture

Records includes app usage and captured activities, with optional account-scoped periodic collection, system usage-access settings, and an explicitly selected-app screen-text service. Captures enter the existing encrypted command queue and are read through Life API; missing intervals are not inferred as zero usage. Capture also includes encrypted audio segments, transcript playback/correction, observed stays, scoped order association, source-linked day/week/month reviews, and an Android 11+ screenshot Quick Settings tile. See [usage and processor configuration](../../docs/guides/android-capture-suite.md), [reference projects and screenshot steps](../../docs/research/android-capture-shortcuts-2026-10-30.md), and [delivery boundaries](../../docs/execution/android-life-capture-2026-10-30.md).
