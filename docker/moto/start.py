"""Runs Moto (local S3) and creates the media bucket: a stand-in for the AWS resources in infra/.

LOCAL ONLY: the public-read bucket policy below is a development shortcut. On AWS the media
bucket stays private (block public access) and is served through CloudFront with Origin
Access Control; S3_PUBLIC_URL is the CloudFront URL there.

Moto keeps everything in memory, so the bucket is created on every start. It ignores the
rules in the upload form (size, expiry, type, key, pending tag): tests/unit/upload-form.test.ts
checks the form, and scripts/check-upload-rules.ts checks that real S3 enforces it.
"""

import json
import os
import pathlib
import subprocess
import sys
import time

import boto3
from botocore.exceptions import EndpointConnectionError

BUCKET = os.environ.get("S3_BUCKET", "aurelia-media")
REGION = os.environ.get("AWS_DEFAULT_REGION", "ap-southeast-2")
PORT = "4566"
READY = pathlib.Path("/tmp/ready")  # the healthcheck looks for this

READY.unlink(missing_ok=True)
server = subprocess.Popen(["moto_server", "-H", "0.0.0.0", "-p", PORT])

s3 = boto3.client(
    "s3",
    endpoint_url=f"http://localhost:{PORT}",
    region_name=REGION,
    aws_access_key_id="test",
    aws_secret_access_key="test",
)
for attempt in range(60):
    try:
        s3.list_buckets()
        break
    except EndpointConnectionError:
        if server.poll() is not None:
            sys.exit("moto_server stopped while starting")
        time.sleep(0.5)
else:
    sys.exit("moto_server didn't answer within 30 seconds")

s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})

# Browser uploads (presigned POST) and the 360° viewer's texture fetch come from the app origin.
# :3100 is the Playwright server.
s3.put_bucket_cors(
    Bucket=BUCKET,
    CORSConfiguration={
        "CORSRules": [
            {
                "AllowedOrigins": ["http://localhost:3000", "http://localhost:3100"],
                "AllowedMethods": ["GET", "HEAD", "POST"],
                "AllowedHeaders": ["*"],
                "ExposeHeaders": ["ETag"],
                "MaxAgeSeconds": 3000,
            }
        ]
    },
)

# LOCAL ONLY: anonymous reads of finished media so <img> and next/image can load it.
s3.put_bucket_policy(
    Bucket=BUCKET,
    Policy=json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "LocalPublicReadMedia",
                    "Effect": "Allow",
                    "Principal": "*",
                    "Action": "s3:GetObject",
                    "Resource": [f"arn:aws:s3:::{BUCKET}/{prefix}/*" for prefix in ("listings", "tours", "agents")],
                }
            ],
        }
    ),
)

READY.touch()
print(f"start.py: bucket {BUCKET} ready in {REGION}", flush=True)
sys.exit(server.wait())
