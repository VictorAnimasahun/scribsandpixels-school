// Runs the send-nudges handler once under Deno, the way pg_cron's request does, at a given
// instant, and prints the response as one JSON line. Used by scripts/check-nudges.mjs.
//   deno run -A scripts/nudges-harness.ts <ISO instant> [query, e.g. ?dry-run] [secret]
import { handle } from '../supabase/functions/send-nudges/handler.ts'

const [instant, query = '', secret = Deno.env.get('CRON_SECRET')] = Deno.args
const response = await handle(
  new Request(`http://localhost/functions/v1/send-nudges${query}`, { method: 'POST', headers: { authorization: `Bearer ${secret}` } }),
  new Date(instant),
)
const text = await response.text()
console.log(JSON.stringify({ status: response.status, body: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text }))
