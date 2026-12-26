# Racing with friends, and the poster wall

Two ways to run both. The game is the same in both.

## On the same Wi-Fi, nothing to sign up for

1. In Terminal: `npm run dev`. For a faster start on everyone's device use `npm run build`, then `npm start`. Either one also opens the rooms and the poster wall, on port 3001.
2. Open http://localhost:3000, press **Friends**, then **Make a room**.
3. Press **Copy the link** and send it. The link already holds your computer's Wi-Fi address and the code. Friends can also open the address shown under the code and type the four letters.

If a friend's page says the room server is not running, your computer's firewall is asking whether Node may accept connections. Allow it.

## Posters

Anyone who opens the game can put up the name of their business: **Posters** on the start screen. It shows on the boards beside the road on all five tracks, for everyone, within half a minute.

- **Taking one down.** On this computer you are the owner: open the Posters page at http://localhost:3000 and press **Take down** under a poster. That name cannot be put up again. Online, first set a key of your own (step 5 below), then press **I run this site** on the Posters page and type it.
- **What is refused.** Rude words, links, phone numbers, well-known companies, and the names in `OWN` in `wall.mjs`, which are yours alone. The words are in `words.mjs`; add more there.
- **Limits.** Ten new posters a day from one address, 150 a day in all, 500 at the same time. More posters than boards take turns.
- **Where they are kept.** On this computer in `rooms/posters.json`, which Git leaves out. Online in the storage of the poster wall itself.

## Over the internet, once your game is online

The rooms and the posters run on Cloudflare's free plan. You set this up once.

1. Make a free account at https://dash.cloudflare.com/sign-up
2. In Terminal, in this project's folder:

   ```
   npx wrangler@latest deploy --config rooms/wrangler.jsonc
   ```

   The first time, your browser opens and asks you to allow it. Then it asks for a name for your address; any name is fine.
3. It prints an address that ends in `workers.dev`. Tell the game about it. On your computer, make a file called `.env.local` with this line:

   ```
   NEXT_PUBLIC_ROOMS_URL=https://monsoon-gp-rooms.YOUR-NAME.workers.dev
   ```

   On Vercel, add the same name and value under Settings, Environment Variables, and deploy again.
4. To let only your own site use the rooms and the posters, write its address into `SITES` in `rooms/wrangler.jsonc` and run the command from step 2 again.
5. To be able to take down posters, choose a long password and set it as the owner's key:

   ```
   npx wrangler@latest secret put OWNER_KEY --config rooms/wrangler.jsonc
   ```

The free plan allows 100,000 requests a day. A full room of eight uses roughly 20,000 an hour.

## What travels between players

Each rider's name, number, colours, face, bike and photo, and where their bike is, about 14 times a second. It goes only to people in the same room, and nothing is stored: when the last rider leaves, the room is gone.

A poster is public: its name, second line, style and the time it went up. The address it came from is not written down, only counted in a scrambled form that is thrown away every day.

## Files

- `logic.mjs`: the rules of a room. Tested in `tests/rooms.test.ts`.
- `wall.mjs`, `words.mjs`: the rules of the poster wall. Tested in `tests/wall.test.ts`.
- `local.mjs`: the server for your own computer. `src/alongside.ts` starts it with the game; `npm run rooms` runs it alone.
- `worker.mjs`, `wrangler.jsonc`: the same on Cloudflare.
- The player's side is in `src/game/net/link.ts` and `src/game/net/wall.ts`.
