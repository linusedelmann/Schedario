// Recap-Server – Einstieg für Cloudflare Workers.
// Die App (public/) wird direkt ausgeliefert, alles unter /api/ läuft hier durch.
import { DurableObject } from 'cloudflare:workers';
import { Backend, SqlDb } from './app.js';
import { handleFetch } from './edge.js';

/* Ein einziges Durable Object hält Konten, Karten, Guthaben, Push-Abos und Einstellungen (SQLite) */
export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.backend = new Backend(new SqlDb(ctx.storage.sql), env, { fetch: (...a) => fetch(...a) });
  }
  async api(method, path, text, auth) { return this.backend.api(method, path, text, auth); }
  async authorize(auth) { return this.backend.authorize(auth); }
  async charge(u, model, usage) { return this.backend.charge(u, model, usage); }
  async tick() { return this.backend.tick(Date.now()); }
  async langStart(auth, code, force) { return this.backend.langStart(auth, code, force); }
  async langFinish(u, code, text, usage) { return this.backend.langFinish(u, code, text, usage); }
  async langAbort(u, code, usage) { return this.backend.langAbort(u, code, usage); }
  async ttsStart(auth, key) { return this.backend.ttsStart(auth, key); }
  async ttsPut(key, b64) { return this.backend.ttsPut(key, b64); }
  async checkReject(auth, body) { return this.backend.checkReject(auth, body); }
  async checkStart(auth, body) { return this.backend.checkStart(auth, body); }
  async checkFinish(u, key, ans, verdict, usage) { return this.backend.checkFinish(u, key, ans, verdict, usage); }
}

const store = (env) => env.STORE.get(env.STORE.idFromName('schedario'));

export default {
  fetch(req, env, ctx) { return handleFetch(req, env, { fetch: (...a) => fetch(...a), store: () => store(env), waitUntil: (p) => ctx.waitUntil(p) }); },
  scheduled(event, env, ctx) { ctx.waitUntil(store(env).tick()); }
};
