// Recebe as chamadas dos agentes, coloca a chave e encaminha. Não registra conteúdo nem chave.
import { createServer, request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';

const key = process.env.ANTHROPIC_API_KEY?.trim();
const upstream = new URL(process.env.UPSTREAM_URL ?? 'https://api.anthropic.com');
const ALLOWED = ['/v1/messages', '/v1/messages/count_tokens'];
const DROP = ['host', 'connection', 'authorization', 'x-api-key', 'cookie', 'proxy-authorization'];

createServer((req, res) => {
  const refuse = (status: number, type: string, message: string) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ type: 'error', error: { type, message } }));
    req.resume();
  };
  const url = new URL(req.url ?? '/', 'http://repassador');
  if (req.method === 'GET' && url.pathname === '/saude') {
    res.end('ok');
    return;
  }
  if (req.method !== 'POST' || !ALLOWED.includes(url.pathname)) return refuse(404, 'not_found_error', 'Rota não permitida');
  if (!key) return refuse(401, 'authentication_error', 'Falta ANTHROPIC_API_KEY em apps/agent-claude/.env');

  const headers: IncomingHttpHeaders = { ...req.headers };
  for (const h of DROP) delete headers[h];
  headers['x-api-key'] = key;
  const send = upstream.protocol === 'https:' ? httpsRequest : httpRequest;
  const out = send(new URL(url.pathname + url.search, upstream), { method: 'POST', headers }, (answer) => {
    res.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(res);
    answer.on('error', () => res.destroy());
  });
  out.on('error', () => (res.headersSent ? res.destroy() : refuse(502, 'api_error', 'Não consegui falar com a Anthropic')));
  res.on('close', () => out.destroy());
  req.pipe(out);
}).listen(8080, '0.0.0.0', () => console.log(key ? 'Repassador ligado' : 'Repassador ligado, mas sem chave'));
