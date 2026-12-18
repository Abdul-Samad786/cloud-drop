# CloudDrop AWS setup (storage)

[`storage.yml`](storage.yml) is a CloudFormation template that creates everything the
backend's file API needs in S3:

| Resource | What it is |
|---|---|
| `FilesBucket` | Private bucket `clouddrop-<env>-<account>-<region>`: Block Public Access (all four), SSE-S3 encryption, bucket-owner-enforced ownership, CORS for the frontend origins, incomplete multipart uploads aborted after 1 day. `DeletionPolicy: Retain`, so deleting the stack never deletes user files. No versioning, because deleting a file must really delete it. |
| `FilesBucketPolicy` | Denies plain HTTP and TLS older than 1.2. |
| `AppAccessPolicy` | Least-privilege IAM policy: `PutObject`/`GetObject`/`DeleteObject` on `users/*`, plus `ListBucket` so a missing object returns 404 (confirm → 400) rather than 403 (confirm → 502). |
| `DevUser` | Optional (`CreateDevUser=true`): an IAM user with that policy for local development. The template creates **no access keys**; you create one by hand. |
| `AppRoleName` (parameter) | Optional: name of an existing IAM role to attach `AppAccessPolicy` to, such as a dev assume-role profile's role, an ECS task role or an instance role. |

Nothing here is deployed automatically. You run every command below yourself.
Cost for dev usage is a few cents a month.

## 1. Prerequisites

- AWS CLI v2.
- A profile with permission to create S3, IAM and CloudFormation resources. It's
  written `<admin-profile>` below; replace it with yours.

## 2. Deploy the stack

```bash
aws cloudformation deploy \
  --template-file deploy/storage.yml \
  --stack-name clouddrop-storage-dev \
  --parameter-overrides Environment=dev \
  --capabilities CAPABILITY_IAM \
  --region ap-southeast-2 \
  --profile <admin-profile>
```

If your backend profile assumes an existing role (a profile with `role_arn` and
`source_profile`), add `AppRoleName=<that role's name>` to `--parameter-overrides` so
the role gets the policy, and skip step 3's access key.

To allow other frontend origins, add for example
`AllowedOrigins=http://localhost:5173,https://app.example.com` to
`--parameter-overrides`. Wildcards are deliberately not used.

Read the outputs:

```bash
aws cloudformation describe-stacks --stack-name clouddrop-storage-dev \
  --region ap-southeast-2 --profile <admin-profile> \
  --query "Stacks[0].Outputs" --output table
```

You'll get `BucketName`, `BucketRegion`, `AppAccessPolicyArn` and `DevUserName`.

## 3. Create the `clouddrop-dev` profile

(Skip this if you used `AppRoleName` with an assume-role profile.)

1. In the IAM console, open **Users → `<DevUserName>` → Security credentials → Create
   access key** and choose "Local code". The console shows the secret only once.
2. Store it as a profile:

   ```bash
   aws configure --profile clouddrop-dev
   # region: ap-southeast-2, output: json
   ```

3. Check it:

   ```bash
   aws sts get-caller-identity --profile clouddrop-dev
   ```

Never put the key in `.env`, the repo or chat. It lives only in `~/.aws/credentials`.

## 4. Point the backend at the bucket

In the repo-root `.env` (never committed):

```
AWS_STORAGE_BUCKET=<BucketName output>
AWS_REGION=ap-southeast-2
AWS_PROFILE=clouddrop-dev
```

Don't put a space after `=`. Settings now trim it, but other tools reading the same file may not.

`AWS_PROFILE` works for `manage.py runserver` on your machine only. A Docker container
has no `~/.aws`, so remove that line (or mount `~/.aws` read-only) when running the image.
In AWS, attach `AppAccessPolicyArn` to the task or instance role and set no profile.

## 5. Run the smoke test

```bash
cd backend
.venv/bin/python manage.py runserver            # terminal 1
.venv/bin/python scripts/smoke_test.py          # terminal 2
```

Every step should print `PASS`, ending with `RESULT: PASS`. Last verified against the dev
stack on 2026-12-18: all 9 steps passed. Separately, S3 rejected uploads one byte over
(`EntityTooLarge`) and under (`EntityTooSmall`) the declared size, and with a different
Content-Type (`AccessDenied`). This is the first time the
upload size limit and the 403 on unsigned URLs are proven against real S3.

| Failing step | Likely cause |
|---|---|
| upload bytes directly to S3 (403) | Clock skew on your machine, wrong bucket name, or the profile lacks `s3:PutObject` |
| confirm upload (502) | Profile lacks `s3:ListBucket`, so HeadObject returns 403 |
| request presigned upload (502) | `AWS_PROFILE` not found or no credentials. Check the server log |
| unsigned object URL returns 403 (gets 200) | The bucket is public. Check Block Public Access |

## Teardown

```bash
aws cloudformation delete-stack --stack-name clouddrop-storage-dev \
  --region ap-southeast-2 --profile <admin-profile>
```

Delete the dev user's access key in IAM first, or the user can't be removed. The bucket
is **retained** on purpose; if you really want it gone, empty and delete it yourself in
the S3 console.

## Production

Deploy a separate stack with `Environment=prod`, `CreateDevUser=false` and your real
`AllowedOrigins`, then attach `AppAccessPolicyArn` to the role your backend runs under.
No long-lived keys.
