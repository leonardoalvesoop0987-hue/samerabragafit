#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bin="$(pg_config --bindir)"
dir="$(mktemp -d /tmp/samera-intake-test.XXXXXXXX)"
cleanup() {
  "$bin/pg_ctl" -D "$dir/data" -m fast stop >/dev/null 2>&1 || true
  case "$dir" in /tmp/samera-intake-test.*) rm -rf -- "$dir" ;; *) echo "Unexpected temporary path" >&2 ;; esac
}
trap cleanup EXIT
"$bin/initdb" -D "$dir/data" -U postgres --auth=trust --no-locale -E UTF8 >/dev/null
"$bin/pg_ctl" -D "$dir/data" -l "$dir/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories='$dir' -p 55439" start >/dev/null
psql=("$bin/psql" -h "$dir" -p 55439 -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${psql[@]}" -f supabase/tests/support/local_intake_bootstrap.sql
for migration in \
  supabase/migrations/20261206023533_identity_students_and_rls.sql \
  supabase/migrations/20261206023604_invites_mfa_and_student_writes.sql \
  supabase/migrations/20261206023608_training_catalog_and_routines.sql \
  supabase/migrations/20261206023611_atomic_student_invite_requests.sql \
  supabase/migrations/20261206023615_training_sessions_feedback.sql \
  supabase/migrations/20261206023629_training_feedback_inbox.sql \
  supabase/migrations/20261206023654_move_security_definers_to_private_schema.sql \
  supabase/migrations/20261215231530_student_access_and_intake.sql; do
  echo "Applying $migration"
  "${psql[@]}" -f "$migration" >/dev/null
done
"${psql[@]}" -f supabase/tests/database/student_access_and_intake.test.sql
