// Point d'entrée Vercel : toutes les routes /api/* (vercel.json les redirige ici).
// Les commandes Discord répondent tout de suite et finissent le travail (PDF, messages privés) grâce à waitUntil.
import { waitUntil } from '@vercel/functions';
import { apiHandler, interactionsHandler } from '../server/api.mjs';

async function handler(req) {
  const url = new URL(req.url);
  const sub = url.searchParams.get('__path');
  if (sub !== null) { url.pathname = '/api/' + sub; url.searchParams.delete('__path'); if (url.searchParams.get('path') === sub) url.searchParams.delete('path'); req = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer() }); }
  if (url.pathname === '/api/discord/interactions') return interactionsHandler(req, { waitUntil });
  return apiHandler(req);
}

export const GET = handler, POST = handler, PUT = handler, PATCH = handler, DELETE = handler;
