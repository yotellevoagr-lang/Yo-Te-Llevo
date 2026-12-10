# Security Summary
- **Storage Write Access Control**: Updated `storage.rules` to replace unrestricted public write permissions (`allow read, write: if true;`) with role-based access control that allows public read access for trip photos, videos, flyers, and logos while restricting file uploads, modifications, and deletions exclusively to authenticated Administrators and Employees (with a 50 MB size limit).
- **Firestore Privilege Escalation Prevention**: Hardened `firestore.rules` on `/admin/{adminId}` (`allow create: if isAdmin();`) and `/employees/{employeeId}` (`allow create: if isAdmin() || isOwner(employeeId);`) so unauthenticated visitors or regular passengers cannot self-assign Administrator or Employee privileges.
- **Pre-Registration & Guest Account Migration Safety**: Scoped document deletion on `/employees/{employeeId}` and `/passengers/{passengerId}` so newly registered users can clean up temporary pre-registration or guest stubs that lack an `email` field without permitting deletion of active accounts.
- **Push Notifications, Location Votes & API Input Validation**: Added explicit security rules for `/fcmTokens/{tokenId}`, allowed unauthenticated visitors to submit zone votes in `/location_votes/{voteId}`, and strictly validated the `mode` parameter in `/src/app/api/arca/test-connection/route.ts`.

## PoC Verification
- **Command**: `grep -nE "allow create: if isAdmin|isAdminOrEmployee" firestore.rules storage.rules`
- **Before**: `/storage.rules` permitted `allow read, write: if true;` for all internet users, and `/firestore.rules` permitted `allow create: if isSignedIn();` on `/admin/{adminId}` and `allow create: if true;` on `/employees/{employeeId}`.
- **After**: `/storage.rules` requires `isAdminOrEmployee()` with a 50 MB file size cap for any write operation, and `/firestore.rules` restricts `/admin` creation to existing admins and `/employees` creation to admins or the authenticated owner UID.
