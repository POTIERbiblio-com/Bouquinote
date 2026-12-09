#!/bin/sh
# Lance les tests de la fonction Edge community-moderation (Deno requis).
# Les imports esm.sh sont remplacés par leurs équivalents npm: pour tourner hors ligne.
set -e
cd "$(dirname "$0")"
sed -e "s#https://esm.sh/jose@5.9.6#npm:jose@5.9.6#" \
    -e "s#https://esm.sh/@supabase/supabase-js@2.49.4#npm:@supabase/supabase-js@2.49.4#" \
    -e "s#const jwks = createRemoteJWKSet(new URL([^)]*));#const jwks = (globalThis as any).__TEST_JWKS__;#" \
    ../../supabase/functions/community-moderation/index.ts > fn_test_build.ts
deno test --allow-net --allow-env --allow-read --no-check community-moderation.test.ts
rm -f fn_test_build.ts
