#!/usr/bin/env python3
"""Store the first admin's email and password in Secrets Manager for the admin:bootstrap task.

    python3 infra/scripts/set-admin-bootstrap-secret.py [--secret-id ID] [--region REGION] [--dry-run]

The password is typed at a hidden prompt (twice) and handed to the AWS CLI on stdin, so it
never appears in shell history, in the process list, or in a file. Uses your current AWS
session (aws login). --dry-run checks the input and prints what would be stored, minus the
password, without calling AWS.
"""
import argparse
import getpass
import json
import re
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
parser.add_argument("--secret-id", default="aurelia/staging/admin-bootstrap")
parser.add_argument("--region", default="ap-southeast-2")
parser.add_argument("--dry-run", action="store_true")
args = parser.parse_args()

print("Admin email: ", end="", file=sys.stderr, flush=True)
email = sys.stdin.readline().strip().lower()
if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
    sys.exit("That isn't an email address; nothing was saved.")

password = getpass.getpass("Admin password (hidden): ")
if password != getpass.getpass("Repeat the password: "):
    sys.exit("The passwords differ; nothing was saved.")
if len(password) < 12:
    # admin:bootstrap applies the full password rules; this only catches obvious mistakes
    sys.exit("Use at least 12 characters; nothing was saved.")

secret = json.dumps({"SEED_ADMIN_EMAIL": email, "SEED_ADMIN_PASSWORD": password})

if args.dry_run:
    print(f"dry run: would store SEED_ADMIN_EMAIL={email} and a {len(password)}-character "
          f"SEED_ADMIN_PASSWORD in {args.secret_id} ({args.region})", file=sys.stderr)
    sys.exit(0)

result = subprocess.run(
    ["aws", "secretsmanager", "put-secret-value", "--region", args.region,
     "--secret-id", args.secret_id, "--secret-string", "file:///dev/stdin",
     "--query", "VersionId", "--output", "text"],
    input=secret, text=True, capture_output=True,
)
if result.returncode != 0:
    sys.exit(f"AWS refused: {result.stderr.strip()}")
print(f"Stored in {args.secret_id} (version {result.stdout.strip()}).", file=sys.stderr)
