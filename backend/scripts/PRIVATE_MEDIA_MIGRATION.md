# Existing confidential Cloudinary media

This migration protects legacy confidential references in membership
applications, member signup requests, website member accounts, Ogboni members,
bank-transfer orders, consultations, member announcements, and Iledi community posts. It also
inventories public images in Cloudinary folders reserved for confidential
uploads. Unreferenced assets in those folders are included unless the same
asset is referenced by public content. Member account photos, announcements,
and Iledi feed images are confidential because these records are available to
the account holder, approved members, or administrators. Public product, blog,
and testimonial images are left untouched.

The dry run is read-only. It reads known MongoDB media-reference fields and
uses Cloudinary's read-only Admin API to enumerate image, raw, and video assets
in confidential folders. It reports aggregate counts only and does not call
Cloudinary's write API or print applicant data, record IDs, asset IDs, or media
URLs. A candidate also referenced by public content is excluded and reported
for review. Unsupported file types or formats are reported for manual review.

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
   before migrating assets. Confirm authorized document-download access using
   the established admin flow.
3. Take and verify a MongoDB backup. Keep Cloudinary asset backup/revision
   recovery available. Run the dry-run from a controlled machine with the
   production database URI, Cloudinary cloud name, API key, and API secret
   configured. The dry run reads MongoDB and Cloudinary metadata only.
4. Review the aggregate report. Any asset also referenced by public content,
   any asset with conflicting formats, any mismatch between a receipt URL and
   its companion `*PublicId` field, any unsupported file, or any unrecognized
   Cloudinary URL is excluded from automatic migration and requires manual
   review. Confirm the report's eligible count equals the expected referenced
   and unreferenced confidential image totals.
5. Get explicit approval for the production data migration. Store the journal
   at an absolute path outside the repository, then run `--apply` from the
   same controlled machine. The script renames each eligible asset, including
   unreferenced files in reserved confidential folders, to authenticated
   delivery with CDN invalidation. It verifies the Cloudinary asset identity
   and delivery type, then changes only matching media-reference fields in
   MongoDB. Receipt URL and matching companion `*PublicId` fields are changed
   together in one compare-and-set update. It does not delete assets or modify
   application/payment records beyond those references. The journal retains
   the source-to-target mapping and legacy URLs for private post-migration
   verification.
6. Re-run `--dry-run`, verify aggregate counts, log in as an administrator,
   and verify authorized signed retrieval. Check that unsigned old original and
   recorded transformed Cloudinary URLs no longer serve each migrated asset
   after invalidation. The public confidential-folder candidate count should be
   zero. Do not display or export applicant media during verification.
7. Retain the journal and database backup securely until the migration and
   administrator review are complete. Do not commit the journal.

The inventory and migration are resumable. Already authenticated assets,
including the previously secured 163-asset set, are counted as protected and
are not renamed again. A separate journal should be used for a later,
specifically approved migration so the recovery history of the earlier run is
preserved.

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
processing. Keep Cloudinary delivery authenticated. Use the journal to repair
MongoDB references to the existing authenticated target IDs, or re-key an
asset with authenticated delivery while preserving its asset ID. Do not
automatically restore public delivery. The `--rollback` command below changes
assets back to public delivery and must not be used as an automatic recovery
step. If public rollback is ever considered, it requires a separate, explicit
decision after reviewing the exposure risk.

```powershell
node .\dist\scripts\migrateLegacyPrivateMedia.js --rollback
```

The rollback command renames migrated assets back to their original public
IDs and restores confidential database fields to public Cloudinary URLs. It is
included only for a separately approved emergency decision. Prefer repairing
references while keeping the assets authenticated.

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
