// Entry point of the send-nudges edge function. The work is in handler.ts (what it sends, and
// when), kept apart so scripts/check-nudges.mjs can run it against a local database with a
// fixed clock.
import { handle } from './handler.ts'

Deno.serve((request) => handle(request))
