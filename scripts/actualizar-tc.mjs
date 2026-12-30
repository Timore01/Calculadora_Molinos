// Lee la venta SBS del dólar (serie PD04640PD del BCRP) y la guarda en Firestore: publico/tc.
// Uso: node actualizar-tc.mjs          guarda el dato
//      node actualizar-tc.mjs --ver    solo lo muestra
import { createSign } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SERIE = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04640PD/json';
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 };

export function ultimoDato(json) {
  const series = json?.config?.series ?? [];
  if (series.length !== 1 || !/venta/i.test(series[0].name)) throw new Error('La serie del BCRP no es la esperada');
  const datos = (json.periods ?? []).flatMap(p => {
    const f = String(p.name).trim().toLowerCase().match(/^(\d{1,2})[. /-]([a-z]{3})[a-z]*[. /-](\d{2}|\d{4})$/);
    const v = String(p.values?.[0] ?? '');
    if (!f || !MESES[f[2]] || !/^\d+\.\d+$/.test(v) || !(+v > 1 && +v < 20)) return []; // "n.d." en feriados
    const fecha = `${f[3].length === 2 ? '20' : ''}${f[3]}-${String(MESES[f[2]]).padStart(2, '0')}-${f[1].padStart(2, '0')}`;
    return [{ valor: (+v).toFixed(4).replace(/0$/, ''), fecha }];
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!datos.length) throw new Error('El BCRP no devolvió ningún dato válido');
  return datos.at(-1);
}

// A veces el BCRP agrega avisos en HTML alrededor del JSON: se toma solo el primer objeto.
export function soloJson(texto) {
  const inicio = texto.search(/\{\s*"/);
  let nivel = 0, enTexto = false;
  for (let i = inicio; i >= 0 && i < texto.length; i++) {
    const c = texto[i];
    if (enTexto) { if (c === '\\') i++; else if (c === '"') enTexto = false; }
    else if (c === '"') enTexto = true;
    else if (c === '{') nivel++;
    else if (c === '}' && --nivel === 0) return texto.slice(inicio, i + 1);
  }
  throw new Error('La respuesta no es JSON');
}

async function pedir(url, opciones) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000), ...opciones });
  if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
  return JSON.parse(soloJson(await r.text()));
}

// El BCRP falla de vez en cuando: se intenta hasta 5 veces, con pausas cada vez más largas.
async function leerTC() {
  for (let n = 1; ; n++) {
    try { return ultimoDato(await pedir(SERIE)); }
    catch (e) {
      if (n === 5) throw e;
      console.warn(`Intento ${n}: ${e.message}`);
      await new Promise(r => setTimeout(r, n * 3000));
    }
  }
}

async function guardar(dato) {
  const cuenta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
    iss: cuenta.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: ahora, exp: ahora + 600,
  })}`;
  const firma = createSign('RSA-SHA256').update(cuerpo).sign(cuenta.private_key, 'base64url');
  const { access_token } = await pedir('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${cuerpo}.${firma}` }),
  });
  await pedir(`https://firestore.googleapis.com/v1/projects/${cuenta.project_id}/databases/(default)/documents/publico/tc`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields: {
      valor: { stringValue: dato.valor }, fecha: { stringValue: dato.fecha },
      revisado: { stringValue: new Date().toISOString() },
    } }),
  });
}

if (fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const dato = await leerTC();
  console.log(`Venta SBS del ${dato.fecha}: S/ ${dato.valor}`);
  if (!process.argv.includes('--ver')) await guardar(dato);
}
