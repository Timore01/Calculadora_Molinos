// Guarda en Firestore (publico/tc) la venta del dólar que publica la SBS.
// Primero la pide a Decolecta, que la entrega por fecha; el respaldo es la serie PD04640PD del BCRP,
// que trae el mismo dato con uno o dos días hábiles de retraso. Se queda con el más reciente.
// Uso: node actualizar-tc.mjs             guarda el dato
//      node actualizar-tc.mjs --ver       solo lo muestra
//      node actualizar-tc.mjs --comparar  compara Decolecta con el BCRP en las últimas 5 fechas
import { createSign } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DECOLECTA = 'https://api.decolecta.com/v1/tipo-cambio/sbs/average?currency=USD&date=';
const DIAS_MAX = 10, DIFERENCIA_MAX = 0.05;
const SERIE = 'https://estadisticas.bcrp.gob.pe/estadisticas/series/api/PD04640PD/json';
const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, set: 9, sep: 9, oct: 10, nov: 11, dic: 12 };

const formato = v => (+v).toFixed(4).replace(/0$/, '');
export const hoyLima = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);

export function datosBcrp(json) {
  const series = json?.config?.series ?? [];
  if (series.length !== 1 || !/venta/i.test(series[0].name)) throw new Error('La serie del BCRP no es la esperada');
  const datos = (json.periods ?? []).flatMap(p => {
    const f = String(p.name).trim().toLowerCase().match(/^(\d{1,2})[. /-]([a-z]{3})[a-z]*[. /-](\d{2}|\d{4})$/);
    const v = String(p.values?.[0] ?? '');
    if (!f || !MESES[f[2]] || !/^\d+\.\d+$/.test(v) || !(+v > 1 && +v < 20)) return []; // "n.d." en feriados
    const fecha = `${f[3].length === 2 ? '20' : ''}${f[3]}-${String(MESES[f[2]]).padStart(2, '0')}-${f[1].padStart(2, '0')}`;
    return [{ valor: formato(v), fecha, fuente: 'bcrp' }];
  }).sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!datos.length) throw new Error('El BCRP no devolvió ningún dato válido');
  return datos;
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

// Los servicios fallan de vez en cuando: se intenta varias veces, con pausas cada vez más largas.
async function insistir(nombre, veces, tarea) {
  for (let n = 1; ; n++) {
    try { return await tarea(); }
    catch (e) {
      console.warn(`${nombre}, intento ${n}: ${e.message}`);
      if (n === veces) return null;
      await new Promise(r => setTimeout(r, n * 3000));
    }
  }
}

export function datoDecolecta(d, hoy) {
  const v = String(d?.sell_price ?? ''), fecha = String(d?.date ?? '');
  if (d?.base_currency !== 'USD' || d?.quote_currency !== 'PEN' || !/^\d+(\.\d+)?$/.test(v) || !(+v > 1 && +v < 20)) throw new Error('respuesta sin un valor válido');
  const dias = (Date.parse(hoy) - Date.parse(fecha)) / 864e5;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || !(dias >= 0 && dias <= DIAS_MAX)) throw new Error(`fecha fuera de rango: ${fecha}`);
  return { valor: formato(v), fecha, fuente: 'decolecta' };
}
const pedirDecolecta = fecha => pedir(DECOLECTA + fecha, { headers: { authorization: `Bearer ${process.env.DECOLECTA_TOKEN}`, accept: 'application/json' } });

export function elegir(sbs, bcrp) {
  if (sbs && bcrp && Math.abs(sbs.valor / bcrp.valor - 1) > DIFERENCIA_MAX) {
    console.warn(`Decolecta (${sbs.valor}) y el BCRP (${bcrp.valor}) difieren demasiado: se usa el BCRP.`);
    return bcrp;
  }
  return sbs && (!bcrp || sbs.fecha >= bcrp.fecha) ? sbs : bcrp;
}

async function leerTC() {
  const hoy = hoyLima();
  const [sbs, bcrp] = await Promise.all([
    process.env.DECOLECTA_TOKEN ? insistir('Decolecta', 2, async () => datoDecolecta(await pedirDecolecta(hoy), hoy)) : null,
    insistir('BCRP', 5, async () => datosBcrp(await pedir(SERIE)).at(-1)),
  ]);
  const dato = elegir(sbs, bcrp);
  if (!dato) throw new Error('Ninguna fuente respondió');
  return dato;
}

async function comparar() {
  if (!process.env.DECOLECTA_TOKEN) throw new Error('Falta DECOLECTA_TOKEN');
  const datos = await insistir('BCRP', 5, async () => datosBcrp(await pedir(SERIE)));
  if (!datos) throw new Error('El BCRP no respondió');
  let distintos = 0;
  for (const b of datos.slice(-5)) {
    const d = await pedirDecolecta(b.fecha), igual = d.date === b.fecha && Math.abs(d.sell_price - b.valor) < 0.0005;
    if (!igual) distintos++;
    console.log(`${b.fecha}  BCRP ${b.valor}  Decolecta ${d.sell_price} (${d.date})  ${igual ? 'igual' : 'DISTINTO'}`);
  }
  if (distintos) process.exitCode = 1;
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
  const url = `https://firestore.googleapis.com/v1/projects/${cuenta.project_id}/databases/(default)/documents/publico/tc`;
  const headers = { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' };
  // Si una fuente falla hoy, no se reemplaza un dato más nuevo por uno más viejo.
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!r.ok && r.status !== 404) throw new Error(`Firestore respondió ${r.status}`);
  const previa = r.ok ? (await r.json()).fields?.fecha?.stringValue : '';
  if (previa > dato.fecha) { console.log(`Ya está guardado un dato más nuevo (${previa}).`); return; }
  await pedir(url, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ fields: {
      valor: { stringValue: dato.valor }, fecha: { stringValue: dato.fecha }, fuente: { stringValue: dato.fuente },
      revisado: { stringValue: new Date().toISOString() },
    } }),
  });
}

if (fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  if (process.argv.includes('--comparar')) await comparar();
  else {
    const dato = await leerTC();
    console.log(`Venta SBS del ${dato.fecha}: S/ ${dato.valor} (fuente: ${dato.fuente})`);
    if (!process.argv.includes('--ver')) await guardar(dato);
  }
}
