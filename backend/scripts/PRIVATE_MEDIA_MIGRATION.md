# Existing confidential Cloudinary media

This migration applies only to legacy confidential references in membership
applications, member signups, Ogboni members, bank-transfer orders, and
consultations. General account photos and public product, blog, announcement,
testimonial, and member-feed images are left untouched.

The dry run is read-only. It reports aggregate counts only and does not call
Cloudinary's write API or print applicant data, record IDs, asset IDs, or media
URLs. Its inventory is limited to known MongoDB media-reference fields. It does
not enumerate Cloudinary assets, so unreferenced Cloudinary files require a
separate read-only Cloudinary Console review and cannot be included in its
counts.

The apply journal is written to a unique temporary file, flushed before an
atomic rename, and the parent directory is flushed on platforms that support
directory synchronization through Node.js. The `0600` file mode is effective on
POSIX. On Windows, the journal inherits the containing directory's ACL, and
Node.js cannot flush the directory entry, so use a user-only directory and keep
the verified backup and journal on the controlled machine until completion.

## Safe sequence

1. Keep the current production service unchanged until the matching backend
   security code is deployed and live. The deployed backend must recognize
   `private-legacy/<format>/<sha256>` references and issue short-lived signed
   Cloudinary downloads to authorized administrators.
2. Confirm admin login and verify the existing applicant and payment screens
   before migrating assets.
3. Take and verify a MongoDB backup. Keep Cloudinary asset backup/revision
   recovery available. Run the dry-run from a controlled machine with the
   production database URI and Cloudinary cloud name configured. The dry run
   only reads MongoDB.
4. Review the aggregate report. Any asset also referenced by public content,
   any asset with conflicting formats, any mismatch between a receipt URL and
   its companion `*PublicId` field, or any unrecognized Cloudinary URL is
   excluded from automatic migration and requires manual review.
5. Get explicit approval for the production data migration. Store the journal
   at an absolute path outside the repository, then run `--apply` from the
   same controlled machine. The script renames each eligible asset to the
   authenticated delivery type with CDN invalidation, verifies its Cloudinary
   asset ID and delivery type, then changes only the matching media-reference
   fields in MongoDB. Receipt URL and matching companion `*PublicId` fields are
   changed together in one compare-and-set update. It does not delete assets or
   modify application/payment records beyond those references.
6. Re-run `--dry-run`, verify aggregate counts, log in as an administrator,
   and open sample applicant images and transfer receipts. Check that unsigned
   old original and previously used transformed Cloudinary URLs no longer serve
   each migrated asset after invalidation.
7. Retain the journal and database backup securely until the migration and
   administrator review are complete. Do not commit the journal.

Example commands, run from `backend` after `npm run build`:

```powershell
node .\dist\scripts\migrateLegacyPrivateMedia.js --dry-run
```

For an explicitly approved migration, set `PRIVATE_MEDIA_MIGRATION_JOURNAL` to
an absolute path outside the repository and set
`PRIVATE_MEDIA_MIGRATION_APPROVAL` to the exact phrase
`I_APPROVE_PRIVATE_MEDIA_MIGRATION`, then run:

```powershell
node .\dist\scripts\migrateLegacyPrivateMedia.js --apply
```

The CLI approval guard is an additional safeguard. It does not replace the
required human approval, verified backup, or deployment sequence. Never place
Cloudinary credentials or the journal in Git.

## Rollback

If admin access fails after migration, preserve the journal and stop further
processing. Restore the affected Cloudinary assets and database references
from the verified backups, or use the matching rollback command with the same
approval environment variable and journal:

```powershell
node .\dist\scripts\migrateLegacyPrivateMedia.js --rollback
```

Rollback renames migrated assets back to the original public IDs and restores
their confidential database fields to public Cloudinary URLs. This restores
functionality while re-exposing those files, so treat rollback as an emergency
recovery only and re-apply the security migration after correcting the issue.

Cloudinary CDN invalidation usually propagates in seconds to minutes, but
previously cached copies outside Cloudinary may remain accessible longer.

## Cloudinary Free-plan compatibility test

The dummy-only compatibility runner exercises authenticated upload and signed
download, an ordinary unsigned denial, link expiry, public delivery, the same
Cloudinary rename-to-authenticated operation and invalidation used by the
migration, old original and transformed URL checks, the reverse rename used by
rollback, and deletion of only the assets created during that run. The rollback
check exercises the Cloudinary reverse-rename operation without running the
production rollback routine or changing MongoDB. The runner never connects to
MongoDB or calls the production migration. The local image is a small
solid-color PNG with no personal information.

Before running it, compare the configured Cloudinary cloud name in the local
backend environment, the Ajangbile Cloudinary Console, and Render's backend
environment. Set `EXPECTED_CLOUDINARY_CLOUD_NAME` to that verified name. The
runner refuses to upload unless the configured and expected names match and
Cloudinary's read-only API reports the Free plan. Keep credentials in
`backend/config.env` or another protected environment file. Never put them in
the command line.

Run from PowerShell on a machine that can reach Cloudinary:

```powershell
Set-Location "C:\Users\user\Desktop\Okanran-Ajangbile-master\backend"
$env:CONFIG_ENV_PATH = (Resolve-Path .\config.env).Path
$env:EXPECTED_CLOUDINARY_CLOUD_NAME = Read-Host 'Enter the cloud name verified in both Cloudinary Console and Render'
$env:CLOUDINARY_TEST_APPROVAL = 'I_APPROVE_DUMMY_ASSET_TEST'
try {
  npm.cmd test
  if ($LASTEXITCODE -ne 0) { throw "Backend tests failed" }
  node.exe .\dist\scripts\testCloudinaryFreePlanSecurity.js --run
  if ($LASTEXITCODE -ne 0) { throw "Compatibility test failed or is unverified" }
} finally {
  Remove-Item Env:\CONFIG_ENV_PATH, Env:\EXPECTED_CLOUDINARY_CLOUD_NAME, Env:\CLOUDINARY_TEST_APPROVAL -ErrorAction SilentlyContinue
}
```

Do not proceed if the runner reports an account mismatch. If the read-only
ping or usage check cannot complete, no upload is attempted. If connectivity
fails later, the runner attempts cleanup and reports the random test folder if
cleanup cannot be verified. Inspect only that folder and remove only assets
created by that run after matching their immutable asset IDs.
