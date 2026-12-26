/** Runs once when the server starts, with `npm run dev` and with `npm start`. */
export async function register() { if (process.env.NEXT_RUNTIME === "nodejs") await (await import("./alongside")).open(); }
