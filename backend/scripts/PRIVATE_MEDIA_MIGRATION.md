# Existing confidential Cloudinary media

This migration applies only to legacy confidential references in membership
applications, member signups, Ogboni members, bank-transfer orders, and
consultations. General account photos and public product, blog, announcement,
testimonial, and member-feed images are left untouched.

The dry run is read-only. It reports aggregate counts only and does not call
Cloudinary's write API or print applicant data, record IDs, asset IDs, or media
URLs.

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
   any asset with conflicting formats, or any unrecognized Cloudinary URL is
   excluded from automatic migration and requires manual review.
5. Get explicit approval for the production data migration. Store the journal
   at an absolute path outside the repository, then run `--apply` from the
   same controlled machine. The script renames each eligible asset to the
   authenticated delivery type with CDN invalidation, verifies its Cloudinary
   asset ID and delivery type, then changes only the matching media-reference
   fields in MongoDB. It does not delete assets or modify application/payment
   records beyond those references.
6. Re-run `--dry-run`, verify aggregate counts, log in as an administrator,
   and open sample applicant images and transfer receipts. Check that an
   unsigned old Cloudinary URL no longer serves the asset after invalidation.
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
