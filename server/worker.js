// Schedario-Server – Einstieg für Cloudflare Workers.
// Die App (public/) wird direkt ausgeliefert, alles unter /api/ läuft hier durch.
import { DurableObject } from 'cloudflare:workers';
import { Backend, SqlDb } from './app.js';
import { handleFetch } from './edge.js';

/* Ein einziges Durable Object hält Karten, Push-Abo und Einstellungen (SQLite) */
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.backend = new Backend(new SqlDb(ctx.storage.sql), env, { fetch: (...a) => fetch(...a) });
  }
  async api(method, path, text) { return this.backend.api(method, path, text); }
  async tick() { return this.backend.tick(Date.now()); }
}

const store = (env) => env.STORE.get(env.STORE.idFromName('schedario'));

export default {
  fetch(req, env) { return handleFetch(req, env, { fetch: (...a) => fetch(...a), store: () => store(env) }); },
  scheduled(event, env, ctx) { ctx.waitUntil(store(env).tick()); }
};
