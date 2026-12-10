#!/usr/bin/env bash
# DMeet rule checks. Run from anywhere: bash .claude/skills/dmeet-review/check.sh [--full]
# Prints each check with its hits. "--full" also runs typecheck, unit tests and npm audit.
# Exit code: number of failed rule checks (0 = clean).
cd "$(dirname "$0")/../../.." || exit 1
fails=0
SRC="apps/web/src packages/*/src middleware/src services/*/src"

check() { # check "<title>" "<allowed: yes|no>" <command...>
  local title=$1 allowed=$2; shift 2
  local out; out=$("$@" 2>/dev/null | grep -v -E 'routeTree\.gen\.ts|/dist/|node_modules' | head -20)
  if [ -z "$out" ]; then echo "PASS  $title"; else
    if [ "$allowed" = no ]; then echo "FAIL  $title"; fails=$((fails+1)); else echo "LOOK  $title"; fi
    echo "$out" | sed 's/^/      /'
  fi
}

echo "== Shared code stays platform-free"
check "No react-dom, react-native, sonner or DOM globals in shared packages" no \
  grep -rn -E "from 'react-dom|from 'react-native|from 'sonner|\bwindow\.|\bdocument\.|navigator\.mediaDevices" packages/shared/src packages/react/src packages/i18n/src
check "localStorage in shared packages only as the guarded default adapter" yes \
  grep -rn -E "localStorage" packages/shared/src packages/react/src packages/i18n/src
check "No DOM globals in the SDK core" no grep -rn -E "\bwindow\.|\bdocument\.|localStorage" packages/core/src
check "SDK has zero runtime dependencies" no node -e "const d=require('./packages/core/package.json').dependencies;if(d&&Object.keys(d).length)console.log(JSON.stringify(d))"

echo "== SDK error contract"
check "SDK throws DMeetError, not plain Error" no grep -rn -E "throw new Error|reject\(new Error" packages/core/src
check "Every public SDK method is in the README" no node -e "
const fs=require('fs');const s=fs.readFileSync('packages/core/src/meeting.ts','utf8');const r=fs.readFileSync('packages/core/README.md','utf8');
const m=[...new Set([...s.matchAll(/^  (?:async )?([a-z][A-Za-z]+)\(/gm)].map(x=>x[1]))].filter(n=>!['constructor','emit','on','off'].includes(n)&&!r.includes(n+'('));
if(m.length)console.log('missing: '+m.join(', '))"

echo "== Web UI rules"
check "Logical spacing only (ms/me/ps/pe/start/end), no left/right" no \
  grep -rn -o -E "\b(ml|mr|pl|pr|left|right)-[0-9\[][^ \"']*|\btext-(left|right)\b" apps/web/src --include=*.tsx
check "Semantic colour tokens (raw colours only over video, avatars, logo)" yes \
  grep -rn -o -E "(bg|text|border|from|to|ring)-(blue|red|green|gray|slate|zinc|emerald|teal|orange|amber)(-[0-9]+)?|#[0-9a-fA-F]{6}\b" apps/web/src --include=*.tsx
check "No hard-coded English in JSX attributes" no \
  grep -rn -E "(placeholder|title|aria-label|alt)=\"[A-Za-z][a-z]+ [a-z]" apps/web/src --include=*.tsx
check "Icon buttons have labels" no grep -rn -E "<IconButton(?![^>]*label=)" apps/web/src --include=*.tsx -P

echo "== Type safety and hygiene"
check "No any / ts-ignore" no grep -rn -E ": any\b|as any\b|@ts-ignore" $SRC
check "No console.log in app code (pino or the Notifier instead)" no \
  grep -rn -E "console\.(log|debug)\(" apps/web/src packages/shared/src packages/react/src middleware/src services/api/src/routes services/api/src/lib services/worker/src
check "TODO / FIXME left behind" yes grep -rn -E "TODO|FIXME|HACK" $SRC

echo "== Server rules"
check "Every company route calls requireOrg/requireAuth/requirePermission" no node -e "
const fs=require('fs');for(const f of fs.readdirSync('services/api/src/routes')){const s=fs.readFileSync('services/api/src/routes/'+f,'utf8');
const parts=s.split(/(?=app\.(?:get|post|patch|put|delete)[<(])/).slice(1);
for(const p of parts){const head=p.slice(0,140).split('\n')[0];if(!/require(Org|Auth|Permission)\(|load\(req\)|activeOrg\(req|activeCompany\(req|loadSession\(req|by-code|\/auth\/|\/health|\/invitations\/:token|\/invite/.test(p.slice(0,900)))console.log(f+': '+head)}}"
check "No Date passed into a Drizzle sql template" no grep -rn -E "sql\`[^\`]*\\\$\{(new Date\([^)]*\)|[A-Za-z_.]+Date)\}" services packages/db/src
check "No database access from the DMeet server" no grep -rn -E "@dmeet/db|drizzle|postgres" middleware/src
check "Media server not named outside setup/streamhub" no bash -c "grep -rn -i -E 'jan[u]s' apps packages middleware services frontend docs deploy tests CLAUDE.md README.md --include=*.ts --include=*.tsx --include=*.js --include=*.mjs --include=*.md --include=*.sh --include=*.json -l | grep -v node_modules"

J="node .claude/skills/dmeet-review/checks.mjs"
echo "== Architecture"
check "Server data is fetched through hooks in @dmeet/shared (F13)" no $J shared-queries
check "Query keys come from one queryKeys list, not inline (F13)" no $J query-keys
check "Old data is deleted on a schedule (F17)" no $J retention
check "StreamHub has one source of truth (F20)" no $J streamhub-source
check "Lists without a cursor that stop at a fixed size (F18)" yes $J list-caps

echo "== Standards"
check "Every error id has a translated message in en and ar (F23)" no $J error-registry
check "Errors are thrown with a registry entry, not a string" no $J error-ids
check "Thrown messages built from other errors' messages (put them in cause)" yes $J error-messages
check "SDK browser build within its size budget" no $J sdk-size
check "Workspaces share strict TypeScript settings (F21)" no $J tsconfig
check "Configuration is checked at startup, not raw Number(process.env) (F22)" no $J config
check "SDK packages ship a licence and changelog (F15)" no $J sdk-release

echo "== Tests"
check "SDK, shared packages and the DMeet server have unit tests (F8, F14)" no $J package-tests

echo "== Repository and operations"
check "Linter configured (F7)" no bash -c "compgen -G 'eslint.config.*' >/dev/null || compgen -G '.eslintrc*' >/dev/null || echo 'no ESLint config (review F7)'"
check "CI configured (F8)" no bash -c "ls .github/workflows/*.yml >/dev/null 2>&1 || echo 'no CI workflow (review F8)'"
check "Pre-commit checks and dependency updates (F27)" no bash -c "{ [ -e lefthook.yml ] || [ -d .husky ] || [ -x .githooks/pre-commit ] || [ -f .githooks/pre-commit ] || echo 'no pre-commit hooks'; }; { [ -e .github/dependabot.yml ] || [ -e renovate.json ] || echo 'no Dependabot or Renovate'; }"
check "One Node version pinned (F24)" no $J node-pin
check "Services expose metrics (F26)" no $J metrics
check "Main web bundle size (F25)" yes $J bundle
check "Translations: en and ar have the same keys" no bash -c "npm run -s typecheck -w @dmeet/i18n >/dev/null 2>&1 || echo 'missing or extra keys: run npm run typecheck -w @dmeet/i18n'"

if [ "$1" = "--full" ]; then
  echo "== Build health"
  npm run -s typecheck >/dev/null 2>&1 && echo "PASS  typecheck" || { echo "FAIL  typecheck"; fails=$((fails+1)); }
  npm run -s test:unit >/dev/null 2>&1 && echo "PASS  unit tests" || { echo "FAIL  unit tests"; fails=$((fails+1)); }
  npm audit --omit=dev 2>&1 | grep -q 'found 0 vulnerabilities' && echo "PASS  npm audit (production)" || { echo "FAIL  npm audit"; fails=$((fails+1)); }
fi

echo
echo "Failed checks: $fails"
exit $fails
