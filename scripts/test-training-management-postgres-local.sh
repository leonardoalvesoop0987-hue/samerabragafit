#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
bin="$(pg_config --bindir)"
dir="$(mktemp -d /tmp/samera-training-test.XXXXXXXX)"
cleanup() {
  "$bin/pg_ctl" -D "$dir/data" -m fast stop >/dev/null 2>&1 || true
  case "$dir" in /tmp/samera-training-test.*) rm -rf -- "$dir" ;; *) echo "Unexpected temporary path" >&2 ;; esac
}
trap cleanup EXIT
"$bin/initdb" -D "$dir/data" -U postgres --auth=trust --no-locale -E UTF8 >/dev/null
"$bin/pg_ctl" -D "$dir/data" -l "$dir/postgres.log" -o "-c listen_addresses='' -c unix_socket_directories='$dir' -p 55440" start >/dev/null
psql=("$bin/psql" -h "$dir" -p 55440 -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${psql[@]}" -f supabase/tests/support/local_intake_bootstrap.sql >/dev/null
"${psql[@]}" <<'SQL'
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
SQL
for migration in \
  20261206023533_identity_students_and_rls \
  20261206023604_invites_mfa_and_student_writes \
  20261206023608_training_catalog_and_routines \
  20261206023611_atomic_student_invite_requests \
  20261206023615_training_sessions_feedback \
  20261206023629_training_feedback_inbox \
  20261206023633_consulting_settings_finance_and_account_controls \
  20261206023636_staff_invites_and_membership_controls \
  20261206023649_assessments_files_notifications \
  20261206023654_move_security_definers_to_private_schema \
  20261212224857_push_notifications_delivery \
  20261216150502_training_management \
  20261216150508_training_events_and_catalog; do
  echo "Applying $migration"
  "${psql[@]}" -f "supabase/migrations/$migration.sql" >/dev/null
done
"${psql[@]}" -f supabase/tests/database/training_management_local.test.sql
