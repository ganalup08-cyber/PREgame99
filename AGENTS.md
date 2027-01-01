# PRE×GAME — project notes

## Stack
Cloudflare Worker (`worker.js`) + D1 SQLite + static assets in `public/` (vanilla JS/Canvas/CSS, no framework).

## Run
`npx wrangler dev` (needs `wrangler` global/locally; note: `workerd` binary is glibc-only, won't run under Alpine/musl — test on a glibc host or in Cloudflare dashboard).

## Key files
- `worker.js` — API + D1 schema (`ensureSchema`), economy (`settlePot`, `debitBet`, `creditRefund`).
- `public/index.html` — full app (UI + inline JS incl. race canvas, cards, new games).
- `public/game.js` — legacy standalone race runtime (not linked by index.html; keep for reference).
- `public/style.css` — stray legacy HTML file, not linked; harmless.

## Economy
- Top-ups: 90% of paid Stars are credited to the player's spendable balance; 10% are reserved in `bot_treasury.stars_earned` and are not withdrawable.
- Paid game pots: 1% commission (`settlePot`, fee = floor(pot*0.01)) in both currencies → `bot_treasury.coins_earned` / `stars_earned`; the winner receives the remaining 99%.
- Free (bet=0) games don't touch treasury/balance.
- Stars withdrawal: gift ID and price are revalidated against Telegram `getAvailableGifts`; debit is conditional and refunded if `sendGift` fails.

## Game types
Race (koth/sumo/tower/drag) + cards: durak, 21, poker, tictactoe, battleship, reaction.
All card games support free / coins / stars bets.

## Endpoints
Init: `/api/init` • car `/api/car/action` • leaderboard `/api/leaderboard`
Race rooms: `/api/rooms/{create,join,list,sync,start}` • finish `/api/race/finish`
Card rooms: `/api/cards/{create,join,list,state,action,ships}`
Stars: `/api/stars/topup` • gifts `/api/gifts/{list,withdraw}`

## Schema
`ensureSchema(db)` создаёт/мигрирует все 8 таблиц: `users`, `user_cars`, `star_payments`,
`leaderboard`, `bot_treasury`, `mp_rooms`, `mp_players`, `card_rooms`.
Колонки докидываются через `addColumn(db, table, column, ddl)` (ошибка «уже существует» глушится).
Схема готовится один раз на изолят (`schemaPromise`) и вызывается в начале `fetch` — но только
для путей `/api/*`, `/webhook`, `/setup-webhook`; статика D1 не дёргает.

## Known issues (проверено 2025-01)
- `public/game.js` не подключён к `index.html` — это legacy-рантайм гонок (дергает `/api/init`, `/api/car/action`,
  `/api/leaderboard`, `/api/race/finish`). В `index.html` своя inline-реализация.
  `btn-check-sub` — id кнопки, а НЕ эндпоинт: `/api/check-sub` никто не вызывает, подписка приходит в `/api/init`.
- `worker.js` подключается к `public/` как ASSETS, но `public/wrangler.toml` — лишний файл, не используется.