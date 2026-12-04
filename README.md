# Shepards Tyre Management

English/Hindi tyre logbook for Shepards Shipping Services. Website, Android and iOS use one shared server and require internet. Fresh native installations default to the confirmed production server **https://tyre-management-shepards.vercel.app/**; updates retain an explicitly saved HTTPS server. This is an original implementation, inspired by the requested tyre-management workflows.

## Vercel cost-report routing fix (1.13.1)

The cost report now removes Vercel's internal routing fields before validating report filters, including requests already parsed by Vercel's Node helper. This fixes the false “Choose a valid cost type, brand and grouping” error for valid selections. Stored invoices and prices are retained; the repair changes request handling only. Existing website and phone clients can retry the cost report after the server update. Admin-only access and validation of ordinary filters remain enforced.

## Excel invoice import and Nylon tyres (1.13)

Tyre import accepts ordinary whole-number invoice cells as well as text invoice references. Numeric IDs are converted to text before saving; use Text cells for leading zeros or references longer than Excel's 15-digit precision. Both invoice and amount remain required. Cached formula amounts are read without executing formulas. Preview keeps a valid invoice or amount visible when another field needs correction. Existing templates remain supported.

**Nylon** is available alongside Radial and Horse when adding, importing or correcting a tyre, with English/Hindi labels and the same history and reporting support. Existing tyre types and records are preserved. The downloadable blank template includes all three types.

## Reminder notifications (1.12)

**Team & settings → Notifications** lets each signed-in admin or staff member enable this device and separately choose NSD, inspection, driver-change and driving-licence reminders. Alerts use the admin's reminder intervals and English/Hindi preference. Lock screens show generic counts; tapping opens the dashboard. Sign-out, changing servers and removing staff revoke the relevant devices.

Installed Android/iOS apps can schedule alerts from their last synced records without a Firebase account. Local schedules include a rolling 30-day daily window and known later deadlines, up to 50 pending alerts; reopening refreshes them. They cannot learn about work recorded on another phone while closed. Real remote push uses the latest shared database: Web Push for browsers/Home Screen apps, Firebase for Android and APNs for signed iOS apps. Each device must grant permission. iPhone/iPad browser push requires adding the website to the Home Screen first.

The daily server job is prepared for around 9 AM India time (Vercel Hobby timing can vary). **The owner must add `CRON_SECRET` privately in Vercel and redeploy to activate daily remote delivery.** Android additionally requires Firebase app configuration and a service account; native iOS requires Apple signing and APNs credentials. Settings distinguish local alerts, remote delivery and missing setup. [Notification setup](docs/PUSH_SETUP.md) lists exact private configuration and device checks. Test alerts target only the requesting user's own device. No production records or accounts are replaced by this release.

## Reminder, driver and cost controls (1.11)

- **Admin → Team & settings → Reminder settings** independently controls NSD checks, periodic vehicle inspections, licence-expiry warnings and checks after a driver change. Each uses days, weeks or calendar months. Defaults are two months for NSD, two months for the new recurring inspections, one month before licence expiry and immediate checking after a driver change. Changing an interval recalculates due dates from the original measurement/inspection/fitment, rather than postponing them from the settings-change date. Reminders remain advisory; expired licences remain red.
- **Admin → Tyre details → Edit tyre details** corrects the serial number, manufacturer and construction. The stable tyre ID, history, fitments, mileage and invoice ledger are retained; corrections have before/after audit entries. Previous serials remain reserved so another tyre cannot take over an older tyre's history. Lifecycle changes still use the fitting, removal, remold and sale actions.
- **Add tyre → Import tyres from Excel** opens the existing reviewed import directly from the add screen. The new seven-column template includes **Invoice No** and **Amount (INR)**. Both are required for every new tyre record, including imported used/remold stock, and for each **completed remolding**. Dispatching a tyre to a vendor is separate from completing and invoicing the work. Enter the amount for that individual tyre, including taxes; divide a shared invoice across its tyres instead of repeating its full total. Explicit ₹0 is valid for a no-charge entry; an absent historical price stays unknown.
- **Drivers**, available to admin and staff, stores name, DOB, driving licence number and expiry date, with search and audited edits. Upcoming expiry is amber and expired licences are red, with text labels and dates. Vehicle creation and driver changes use a searchable saved-driver picker. Existing free-text driver names remain visible until explicitly linked to a saved profile; old history is not rewritten. Marking a driver unavailable hides them from new assignments without deleting records. Concurrent stale profile edits require a refresh.
- **Reports → Vehicle activity** includes separate fleet counts of new tyres purchased and completed remolding for the selected dates/staff. These garage counts appear when all vehicles/classes are selected, because purchase/remold receipts are not attributed to a particular vehicle. Existing vehicle metrics and exports retain their meaning.
- **Admin → Reports → Tyre costs** provides invoice rows, exact integer-paise totals, CSV and a responsive bar graph. Dates, purchase/remold category, manufacturer and daily/monthly grouping update the results. Older entries without a price are identified and excluded from monetary totals. The server denies staff cost-report requests and omits costing data from all staff state, action and update responses, including exports. Staff can still enter the required invoice fields when recording work.
- The redundant shield, app-name and tagline block has been removed from the sidebar. The shared website/Android/iOS interface includes all these features; the mobile navigation retains five tabs, with Drivers also accessible from Vehicles and Team & settings.

This is an additive version-1 JSON-state update, with no destructive database migration. Existing fleet records, accounts, drivers' historical names and unknown historical prices are preserved. **Install the updated APK before recording new tyres or completed remolding**, since older app forms do not have the now-required invoice fields. Full backups retain driver profiles, reminder settings and the private cost ledger; UI record exports remain reports rather than complete account backups.

## iPhone and iPad (1.10)

Without a Mac or Apple developer account, open **https://tyre-management-shepards.vercel.app/** in Safari, choose **Share → Add to Home Screen**, enable **Open as Web App** if offered, and tap **Add**. Open the new icon and use your existing account. Installation help is also available on the iPhone login screen and in Team & settings. This installed website uses the existing fleet records and requires internet.

The shared interface now adapts to iOS with system typography, large titles, a floating translucent tab bar, inset cards, 44-point touch targets, keyboard-friendly form text, light/dark appearance and safe-area spacing. It retains English/Hindi, full tyre identifiers, the horizontally scrolling map, the supplied branding and every existing fleet workflow. The glass effect uses web materials inside Capacitor, rather than UIKit's native Liquid Glass controls. Android and desktop retain their existing design.

The native iOS project lives in `ios/App/App.xcodeproj`, targets **iOS/iPadOS 18 or newer**, and uses Swift Package Manager. [iOS build instructions](docs/IOS_BUILD.md) explain local Xcode and cloud builds. A Linux workspace cannot compile or sign an iPhone app. The downloadable iOS project ZIP is source, **not an installable IPA**. The macOS GitHub workflow builds an unsigned simulator app; the separate manual signing workflow requires the owner's Apple team, distribution certificate and provisioning profile before it can produce a device IPA. App Store/TestFlight publication remains a separate Apple account step.

The iOS browser suite covers 116 screen/workflow checks across iPhone portrait/landscape and iPad, English/Hindi and light/dark, including full 11–20-character tyre IDs, 44-pixel controls, installation guidance and native-origin bearer login/reopening against an isolated server. These are Chromium emulation checks; actual Safari, nonzero hardware safe areas, the keyboard and WKWebView sharing still need device testing.

Future feature changes must cover all three clients, as recorded in [AGENTS.md](AGENTS.md). [Release instructions](docs/RELEASING.md) cover synchronized versions, web/Android/iOS checks and artifacts. Normal client updates use the same Neon database and do not clear fleet records or accounts. This release contains no database migration.

## Accounts and live records

- A new database seeds the requested **admin** owner account and fleet name **Shepards Shipping Services**. Use the initial password supplied by the owner. Existing server accounts and changed passwords are preserved on deployment/restart when the database is on persistent storage. There is no setup key.
- Only the admin can create staff accounts under **Team & settings → Add staff**, entering a unique username, password and confirmation. Usernames are case-insensitive and remain reserved after removal. Staff sign in directly with their assigned credentials. Public signup and invitation-code signup are disabled.
- Only the admin can add vehicles manually or import vehicles from Excel; the server rejects staff requests for both actions. Staff can view vehicles and record tyre work.
- Only the admin can **Remove staff**. This revokes all that staff member's sessions, including waiting live connections. Historical entries are retained. Staff can change their own passwords and record inventory movements, but cannot create/remove accounts.
- Every vehicle/tyre entry, fitment, removal, remold, scrap, odometer update and imported vehicle is recorded with the authenticated username and server timestamp. Clients cannot choose a different author. The logbook and CSV/JSON reports retain this attribution.
- All accounts using the same database share the same fleet records; the cost ledger and cost reports are admin-only. PostgreSQL/Vercel clients poll committed records every five seconds while the app is visible, and refresh when reopened. Older APKs remain compatible through bounded waiting requests. SQLite installations retain immediate in-process notifications. Database transactions recheck the current session and revision so conflicting staff writes cannot overwrite records.
- There is no offline-login or offline-entry option. Losing connectivity displays **You are offline. Please connect to the internet.** (with a Hindi translation) and blocks entries. Reconnecting refreshes shared records. The app shell can cache only so this warning can be shown when offline; API data is not service-worker cached.
- Upgrading from the older offline APK ignores its local-mode preference. Existing IndexedDB records are not erased or automatically uploaded; they are separate from the live server. Export any needed local records using the old version before upgrading. Do not uninstall/clear storage to update.

## Tyres and vehicles

- Unique tyre IDs, manufacturer dropdown with Other, Radial / Horse construction, New / Used / Remold condition and scrap history. Size is hidden; historical sizes remain preserved. The dropdown contains MRF, Apollo, CEAT, JK Tyre, Bridgestone, Michelin and Goodyear, plus Custom / other. The seven original high-resolution images provided by the owner are bundled unchanged under `public/brands`, preserving their original formats and proportions. CSS sizes each image for its context; there are no external favicon requests. Custom and historical manufacturer names remain intact, with initials when no logo is available. `public/brands/sources.json` records source-file checksums.
- **Tyre Location** numbers 18 road positions from right to left on each row: 1–2, 3–6, 7–10, 11–14 and 15–18. Rows 1–2 are grouped as **Horse** (positions 1–6); rows 3–5 are grouped as **Trolley** (positions 7–18), with a larger labelled separation between the two sections. Optional spare remains SP. Stable internal slot IDs preserve older assignments and history.
- A fitted tyre can be removed directly to stock, out for remolding or scrap. Each removal saves fitting/removal odometers, kilometres since fitting, lifetime kilometres and destination. A New tyre becomes Used on removal. Spare tyres accrue no road kilometres.
- Tyres out for remolding are counted separately and cannot be fitted until **Record remolding** returns them to stock. Mileage is preserved; completed remolding increments its cycle count. Sending and completing remolding record the vendor: Sharvayu, Guardex MRF, or Other with a custom name. Every cycle retains its vendor history.
- Scrap requires a dropdown reason: burst, worn tread, sidewall damage, cuts, bead damage, tread separation, age cracks, irreparable puncture, failed remold, or Other with required text. Reasons remain on the tyre, in history and in exports.
- Daily closing totals use India time and carry balances forward on days without movement. Active total = fitted + garage stock + out for remolding. Scrapped tyres stay in history.
- **Vehicles → Import from Excel** downloads a blank `.xlsx` template and previews ready/skipped rows before saving. Registration is required; route/name, separate driver name and BS3/BS4/BS6 vehicle class are optional in Excel, blank odometer is 0 and blank spare is No. Maximum 200 vehicle rows / 2 MB. Duplicate registrations (case, spaces and hyphens ignored) and invalid rows are skipped. Multiple worksheets, common English/Hindi headings and Hindi Yes/No values are supported. Existing vehicles are not overwritten. Imported vehicles have empty 18-position layouts; tyres are not created. The ready batch is atomic, with one attributed log entry per vehicle.
- **Tyre inventory → Import tyres from Excel** downloads a blank template, validates and previews up to 200 rows / 2 MB, and imports Ready rows into garage stock. Required columns: Tyre ID (text to preserve leading zeros), Manufacturer, Invoice No (text or a whole number up to 15 digits) and Amount (INR). Use text for leading zeros and longer invoice IDs. Optional columns: Condition (New/Used/Remold, default New), Tyre Type (Radial/Horse/Nylon, default Radial), Previous km (default 0). Custom manufacturer names are supported. Duplicates, including IDs belonging to sold/scrapped tyres, are skipped; existing tyres are never overwritten. Each imported tyre has its own username-attributed receipt event.
- **Record tyre sale** is available on stock and scrapped tyres. Fitted tyres must first be removed with their mileage; tyres away for remolding must first return. The inventory opens on **Active tyres**, excluding sold/scrapped records. Sold tyres leave active inventory and remain in **Sold** with brand, construction, condition, mileage, NSD, remold/scrap history, sale timestamp, staff username and optional buyer/reference notes. Sales cannot be entered twice and IDs remain reserved. Active total = stock + fitted + out for remolding.
- **Admin only → Vehicle → Vehicle Sold** reviews the currently fitted tyres, asks for the final odometer, optional buyer/reference notes and a confirmation. The vehicle moves out of active lists/counts and into **Sold vehicles**. Its fitted road tyres and spare move to tyre **Sold** together, with final cycle/lifetime kilometres and per-tyre sale entries linked to the vehicle sale. Garage stock is unaffected. History remains in read-only vehicle detail and reports. Sold registrations and tyre IDs stay reserved, and the server rejects new fitments/inspections/odometer/driver changes for sold vehicles. Changing the fitted tyres while a sale form is open requires reopening/reviewing it; backward odometers and stale revisions fail without partial changes.
- CSV log reports and JSON inventory exports are available; there is no JSON restore/import screen. Movements cannot be edited/deleted in the UI.

## Inspections, reminders and reports (1.8)

- The company logo and wordmark are permanently bundled in the website, login, main navigation, Android launcher and splash assets. Cleaned artwork was prepared from the supplied reference images. No account upload or branding setup is required. Earlier uploaded branding remains in the database for compatibility but is no longer used by this client. Smaller text is larger and condition/status colours use brighter green, amber, purple and blue alongside the red company theme.
- New vehicles require BS3, BS4 or BS6, and allow a separate current driver name. Older vehicle records with no class remain unclassified rather than receiving an invented class.
- **Vehicle → Record tyre inspection** records the performed date, all-tyres-checked status, positional issues (including misalignment and Other), notes and optional tread readings. The vehicle shows its latest inspection and issue summary. Tyre history also includes inspections involving that tyre.
- NSD uses **one average tread remaining percentage, 0–100%**. New and freshly remolded tyres receive an automatic 100% baseline. Manual updates are available only for fitted tyres, in their detail screen or vehicle inspection. Used stock without a reading remains unknown until fitted and measured. Existing three-point readings are displayed as their arithmetic average without rewriting their history. Remolding resets current NSD to 100% and retains earlier measurements and kilometres. By default, the next advisory check is two calendar months after first fitting a fresh tyre or after its latest reading, clamped at month end; the admin can choose another NSD interval in settings. Backdated readings do not postpone a newer reminder or replace a fresh remold baseline. Reminders appear while using the connected app and do not block work; there are no background phone notifications.
- **Change driver** records old/new names and shows an advisory to check all tyres. Staff can continue other work. A current inspection marked **All tyres checked** completes the reminder and records who checked it; older inspections cannot clear a newer driver change.
- **Vehicle report** and **Reports** count fitments, inspections, issues, NSD readings, removals, driver changes/checks vehicle sales and recorded tyre kilometres from removals/vehicle sales. Filter by vehicle, BS class, staff and dates: This month, Last month, Last year (previous calendar year), or Custom. Summary and detailed CSV exports are available. Inspection/NSD report dates use the performed date, while the logbook retains the recorded timestamp. Tyre kilometres sum completed removal/vehicle-sale cycles in the selected period, not distance driven during that period.
- Display dates and CSV report dates use **dd/mm/yyyy**, with timestamps in India time. Internal JSON dates retain ISO format for compatibility. Existing records/accounts remain intact.

## Layout review (1.8)

Tyre details have a dedicated identity section and a separate status/condition/construction row. Known brand names stay together; long custom names can wrap. Inventory entries and movement histories use separate cards, with stable label/value spacing. Settings, staff controls, inspection rows and reports handle long text in either language. Logo and wordmark panels share one explicit height at each breakpoint.

The tyre map preserves the Horse/Trolley positions and shows full tyre IDs on one line in a readable monospace font. Four full identifiers cannot fit across a narrow phone screen without making the text too small, so only the diagram scrolls horizontally; swipe it to see both sides. The rest of the page remains within the screen. Tile width adapts to the longest fitted identifier. No IDs are shortened with ellipses.

`test:layout` uses an isolated database and covers all seven brands × three conditions × two constructions × five statuses in English and Hindi, plus the exact reported regression and long custom values. It reviews 562 screen/form states across 320, 360, 390, 430, 700, 701, 960, 1200 and 1440 pixels, including branding alignment, full map IDs, metric text, long staff names, inspection and sale dialogs, card/control overlaps and page overflow. Viewport screenshots and a coverage summary are saved in ignored `artifacts/layout-review/`. These are automated Chromium checks; actual Android font/display settings and touch scrolling still need phone verification.

Version **1.8.1** removes the redundant Fleet Workspace/company/live-records block from the sidebar. The sidebar scrolls independently when a short window or browser zoom leaves too little height, keeping all six menu items and the profile/settings button accessible by mouse and keyboard. Sidebar branding adapts to its available width. `test:sidebar` covers admin/staff accounts, English/Hindi, desktop widths 701–1440 and heights 320–768, plus the mobile navigation.

## Android update

[Download Shepards Tyre Management 1.11.0](https://github.com/daco1703/Tyre-Management/blob/main/downloads/Shepards-Tyre-Management-1.11-test.apk?raw=true).

Version **1.10.0** adds the iOS project and iPhone/iPad appearance to the shared client. Fresh Android/iOS installations use **https://tyre-management-shepards.vercel.app/**. Existing saved HTTPS addresses are preserved, including the company domain; the old Render default migrates to the working production address and requires fresh sign-in. Server selection does not move or erase records.

Version **1.9.0** uses **https://www.shepards-tyre-management.com/** for new installations and migrates phones using the old default or a saved `https://tyre-management.onrender.com` address. The phone saves the new address and clears its old bearer token before its first network request, so sign in again after updating. Separately chosen custom HTTPS servers remain selected. The app now supports the Vercel/PostgreSQL backend, accurate server-error messages and five-second shared updates. Changing the address does not copy records between different databases or provision DNS/HTTPS. Browser requests continue to use the website's own origin.

Install as an update over the earlier APK. The package ID and test signing certificate are unchanged. Open the app and sign in directly to the live server with admin or assigned staff credentials. **Forgot username/password** displays **Contact the admin.** Under Team & settings, admin can add/remove staff. Existing offline preferences do not restore offline access. **Change server** can configure another HTTPS origin if needed.

This is a debug-signed test APK. Automated browser checks include Android-platform routing, bearer authentication and reopening; Android installation, file choosing, sharing and hardware-back navigation must also be checked on a phone. Native compilation/signature verification do not replace device testing.

## Development and validation

Node.js 24 (the supported major version is pinned in `package.json`):

```sh
npm ci
npm run dev
npm test
npm run build
# Supply an installed Chromium, or install it with npx playwright install chromium.
BROWSER_PATH=/usr/bin/chromium npm run test:ui
BROWSER_PATH=/usr/bin/chromium npm run test:login
BROWSER_PATH=/usr/bin/chromium npm run test:layout
BROWSER_PATH=/usr/bin/chromium npm run test:sidebar
BROWSER_PATH=/usr/bin/chromium npm run test:ios
BROWSER_PATH=/usr/bin/chromium npm run test:management
npm run check:versions
```

The development server listens on port 3000 and seeds an admin only for a new database. Do not expose the development server publicly. Browser suites use temporary databases/test-only passwords on ports 3100/3120/3135/3140/3145, not real fleet data. Screenshots go in ignored `artifacts/`. The iOS browser suite uses Chromium device emulation; actual Safari/WebKit, native file sharing and device installation also need iPhone/iPad verification.

Tests cover vehicle-sale permissions/atomicity/final mileage/spares, active fleet exclusion, source-logo checksums, average NSD/defaults/legacy readings, stock-only sales, tyre import validation/atomicity, admin-only vehicle creation/import, inventory/mileage invariants, scrap reasons, positions, Excel normalization/atomicity, accounts and permissions, session revocation, backups, conflicting writes and live updates. Browser checks cover the delayed-startup login regression, failed initial data load/retry, admin-created staff, cross-user live logbook updates, Android bearer login/reopen, English/Hindi layouts and internet-required behavior.

For Android, install JDK 21, Android platform 35 and Build Tools 35.0.0; set JAVA_HOME and ANDROID_HOME. The Gradle wrapper is checksum-pinned.

```sh
npm run android:build
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`. Keep the same signing key for updates; do not commit keystores. Use a protected release keystore for production distribution. Android cleartext traffic and device/cloud backups are disabled. Fonts are bundled.

## Vercel + PostgreSQL deployment (1.9)

Vercel hosts both the website and its API. A durable external PostgreSQL database, such as **Neon**, stores accounts, sessions, vehicles, tyres and log entries. `vercel.json` routes `/api/*` to the bundled Node function `api/index.js`. SQLite remains available for local development and older standalone installations, and is never used as a fallback inside Vercel.

### Connect the database and publish

1. Open the Vercel project, choose **Storage → Create Database** (or browse **Marketplace**) and select **Neon / PostgreSQL**. Create or select a database, then connect it to this project. Review the provider's plan in that UI. The integration should add a private **DATABASE_URL** environment variable. **POSTGRES_URL** is also supported. Do not add a `VITE_` prefix or put credentials in source/chat.
2. Enable the database connection for **Production** and for **Preview** if testing preview deployments. Production staff should use the production company domain. Provider-managed preview branches may have separate test records; they do not automatically share production data.
3. Deploy the latest `main` commit. Use the repository root, **Vite**, build command **npm run build**, output directory **dist**, and Node **24.x**. The API creates its tables and seeds the admin exactly once on first connection; changed passwords/accounts are preserved across cold starts and redeploys.
4. Under **Settings → Domains**, add **www.shepards-tyre-management.com**. Apply the exact DNS targets Vercel displays at the domain registrar and wait for its domain/HTTPS status to become valid. Do not guess a CNAME or IP address.
5. Under **Settings → Deployment Protection**, allow public access on the deployment used by staff/Android. App sign-in still protects fleet data. A redirect to a Vercel account-login page prevents the Android API from working.
6. Open **https://tyre-management-shepards.vercel.app/api/health** (or the connected company domain). It should return **`{"ok":true,"version":"1.11.0"}`**. This performs a live database query. `databaseNotConfigured` means connect the database/environment variable and redeploy; `databaseUnavailable` means the configured database could not be reached. These failures return JSON 503, never a new temporary database.

Connecting a new database starts a new fleet unless a full existing backup is imported. Keep existing records/accounts or a full database backup until migration is verified. Changing the app's address does not copy old records. The old server hostname remains only in the Android preference migration so older installations can switch to the current company domain.

### Shared writes and authentication

Each Vercel instance uses a bounded PostgreSQL pool with certificate verification enabled. Initial schema/seed creation and all account/session/fleet writes share a transaction-scoped advisory lock. A write revalidates the authenticated user and session inside that transaction, checks the revision and commits the full action atomically. Removing staff, changing passwords and revoking sessions therefore applies across instances. Login limits are stored in the database as well. A failed initialization can retry on the next request without poisoning a warm instance.

The frontend uses a five-second polling interval and stops polling when hidden or signed out. Each poll reads authoritative committed records; it does not rely on another function's memory. Existing APKs that lack polling hints receive bounded waiting responses. The company origin, exact main-branch preview, and exact deployment hostnames injected by Vercel are accepted for this fleet. Other websites and spoofed forwarding headers remain rejected. An explicit **PUBLIC_ORIGIN** for another fleet disables these automatic fleet origins. Set **TRUST_PROXY=0/1** only to override the platform's standard proxy detection.

A missing database, suspended/failed service or an HTML error page is shown as a server problem. The offline message is reserved for the device's offline state. The initial connection allows up to 60 seconds; Retry fetches authoritative records and resumes updates. None of this configures the Vercel account, DNS or database integration automatically.

### Validation

The default **npm test** suite retains the SQLite/model/API regressions and serverless missing-configuration checks. Optional real PostgreSQL tests require an isolated **local** disposable instance with a role allowed to create test databases; they create/drop unique child databases and refuse a non-loopback test host:

```sh
# Set TEST_DATABASE_URL securely to a disposable local PostgreSQL instance.
npm run test:postgres
# Include the real React + Vercel handler + two-instance browser check:
BROWSER_PATH=/usr/bin/chromium npm run test:postgres
```

Checks cover concurrent initialization, persistence after a cold restart, duplicate/revision races, atomic import/vehicle sales, cross-instance staff/password revocation, native bearer auth, rewritten API paths, recovery refusal/rollback and spaced browser polling. Local tests are not verification of the live Vercel project, provider integration, DNS or deployment-protection settings.

## Backup, migration and recovery

UI JSON/CSV exports are reports: they omit staff password hashes and are **not** the complete backup format used below. The PostgreSQL recovery tools preserve users (including password hashes), fleet settings and all log records. They deliberately omit sessions/rate limits; everyone signs in again after import. Automated off-server backup scheduling and provider recovery retention are separate from the connection setup.

Use **DATABASE_URL** privately in the operator's environment (or **POSTGRES_URL** for the runtime); never put it in shell arguments or committed files. Every destination backup file must be new; files are created with private permissions. Keep dated copies off the application host.

```sh
# Full PostgreSQL account + fleet backup:
npm run backup:postgres -- /secure/backups/fleet-backup.json

# Migrate a supplied COMPLETE SQLite backup into a pristine PostgreSQL database:
npm run migrate:postgres -- /secure/backups/old-fleet.sqlite

# Restore a full PostgreSQL JSON backup into a pristine PostgreSQL database:
npm run restore:postgres -- /secure/backups/fleet-backup.json
```

Imports are atomic and refuse a target with existing records, changed admin credentials, additional staff/settings, or a prior-import marker. They preserve user IDs, usernames, hashes, vehicle/tyre IDs and history, reset the user sequence, and revoke sessions. Invalid data or a failed import rolls back. Test recovery against a separate database before relying on a backup. These tools never write to the old source database or overwrite live PostgreSQL data.

For an older standalone SQLite installation, **npm run backup -- /secure/backups/fleet.sqlite** creates a consistent SQLite backup. Preserve the live database and WAL/SHM files before any manual replacement. The SQLite backup and password-reset commands explicitly refuse PostgreSQL configuration so an operator cannot accidentally back up/reset an unrelated local file.

### Account recovery

After a full backup, an operator can reset an active account without printing the new password:

```sh
read -r -s -p 'New password (10+ characters): ' FLEET_ADMIN_PASSWORD
export FLEET_ADMIN_PASSWORD
npm run reset-password:postgres -- your_username
unset FLEET_ADMIN_PASSWORD
```

This revokes all of that user's sessions. For a standalone SQLite installation without PostgreSQL configured, use **node server/reset-password.js your_username** with the same private environment variable.

### Standalone development/legacy hosting

**npm run dev** uses SQLite at **./data/tyresaathi.sqlite** by default. Set **DATABASE_URL** to use PostgreSQL on a continuously running Node server as well. Docker/Compose/Caddy files support optional standalone hosting; production uses Vercel and Neon. SQLite hosting needs a persistent disk/volume and one instance. Never rely on a temporary filesystem for business records or remove the data volume during an upgrade.

## Limits

One fleet per database. Large histories or many concurrent users may need a normalized database later. GPS tracking, purchase costs, automatic remote backups, Play Store publication and automatic migration of old phone-only records are not included. Keep dated off-server backups and verify restoration.
