# Design

<!-- impeccable:design-schema 1 -->

## Direction

Use a two-column daily reader with one locally served print illustration for the lead edition, interactive practice and a real knowledge excerpt. Directories show three columns from 1248px, two on smaller desktops. Use actual titles, excerpts and metadata; no per-bank decoration. The Raycast Store directory informs discovery. Article title, summary and action hierarchy follows [Tailwind Nextjs Starter Blog](https://github.com/timlrx/tailwind-nextjs-starter-blog/blob/main/app/Main.tsx); the template palette is not used. DailyBits adapts that hierarchy to subscriptions; it does not import the blog engine.

The same DailyBits wordmark, 1320px shell, ink headings, neutral actions and neutral surfaces connect personal, group, creator and administrative pages. Indigo is a secondary data accent, not an alternate primary button. Use rules between content; reserve enclosed panels for settings, previews and inputs.

## Tokens

- `--primary`, `--accent`: ink for primary actions and neutral-700 for secondary emphasis. Use underlines for link hover and active navigation. Reserve color for semantic states and chart series.
- `--surface-ink`, `--surface-night`: dark ink reserved for editor and high-contrast content surfaces.
- `--surface-coral`, `--surface-citrine`, `--surface-sky`: content and status accents used sparingly.
- `--surface-paper`, `--surface-field`: cool white reading and editing surfaces.
- `--radius`: shared radius for panels, cards, forms, and tab controls.

## Components

- `Header`: light masthead, typographic wordmark, text-led navigation and predictable identity actions.
- `HomeFrame`: one-line heading and actions, unboxed channel switcher, compact search and real content directly below. No hero, redundant dashboard link or decorative date.
- `PageHeader`: unframed, concise heading and actions.
- `WorkbenchPanel`: a framed editing tool; ordinary sections remain unframed.
- `RequestState`, `AuthenticationState`: explicit loading, retry, login and permission states.
- `MetricLine`: dashboard and admin summary cells.
- `LearningCatalogCard`: shared question/knowledge entry based on the official shadcn base-nova Item, with a stretched title link, real description and inline count, creator and schedule. Subscribe is the single primary action, isolated from the stretched link. Missing descriptions stay absent.
- `DigestSubscriptionList`: channel navigation and a reading pane. Scheduling expands inline only after subscribing or editing; cancel restores the saved time and focus returns to the initiating button after saving finishes. Unknown subscriber counts are never presented as zero.
- `stream-toolbar`, `empty-slate`: shared search and recovery surfaces.

Base controls continue to use the existing shadcn/Base UI stack. Icons use `lucide-react`. No paid service or external account is required.

## Motion

A short fade accompanies route entry. No blur, decorative chart animation or hover lift. Reduced motion is respected; loading skeletons match catalogue columns.

## Page Coverage

- Home: picked edition, published questions (practice only; no answer event), knowledge and direct subscription. The signal color is reserved for the brand, active underline, reading icons and hover cues.
- Navigation: direct catalogue links, group entry, creation and card preview. Subscription dialogs show time first and disclose editable policy details on demand.
- Dashboard: compact stats and separate tabs for subscriptions, created content and history.
- Create question bank and create knowledge bank: form plus live summary panel.
- Detail and edit pages: aligned columns with non-stretching subscription controls and compact editor headers.
- Digest preview: cached real content rendered by react-markdown/remark-gfm using the exact Messaging payload formatter. No fictional card actions or fabricated samples.
- Admin: Recharts trends, answer/subscription rankings, explicit permission/error states and delivery health.
- Admin overview and group page: same headers, panels, metrics, and overflow behavior.

## Boundaries

The redesign preserves routes, APIs, Auth Hub behavior, Directory lookup, schedule semantics, card-service integration, and real Chinese copy. Styling should not change push logic or content visibility rules. For future changes, keep desktop first, but avoid page-level horizontal overflow on narrow windows.
