// Gives one account the admin role, which opens /admin and the owner-only features.
// Changes that sign-in account only; it never touches Firestore.
//
//   node --env-file=.env.local scripts/set-admin.mjs you@example.com            show who it is
//   node --env-file=.env.local scripts/set-admin.mjs you@example.com --yes      give the role
//   node --env-file=.env.local scripts/set-admin.mjs you@example.com --remove   take it away
import { cert, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

const [email, flag] = process.argv.slice(2)
if (!email || (flag && flag !== '--yes' && flag !== '--remove')) {
  console.error('Usage: node --env-file=.env.local scripts/set-admin.mjs <email> [--yes | --remove]')
  process.exit(1)
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
initializeApp(process.env.FIREBASE_AUTH_EMULATOR_HOST ? { projectId } : {
  credential: cert({
    projectId,
    clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
    privateKey: (process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? '').replace(/^["']|["']$/g, '').replace(/\\n/g, '\n'),
  }),
})

const auth = getAuth()
const user = await auth.getUserByEmail(email)
console.log(`Project   ${projectId}`)
console.log(`Account   ${user.email} (${user.uid})`)
console.log(`Sign-in   ${user.providerData.map(p => p.providerId).join(', ')}`)
// Anyone can sign up with a password under an address they don't own, so that alone is no proof.
// Google linked under the same address is: Firebase just doesn't set emailVerified when it is
// linked to an account that also has a password.
const viaGoogle = user.providerData.some(p => p.providerId === 'google.com' && p.email?.toLowerCase() === user.email?.toLowerCase())
const owned = user.emailVerified || viaGoogle
console.log(`Verified  ${owned ? `yes (${user.emailVerified ? 'email confirmed' : 'Google sign-in linked'})` : 'no'}`)
console.log(`Admin     ${user.customClaims?.admin === true}`)

if (!flag) {
  console.log('\nNothing changed. Add --yes to make this account the admin.')
} else if (flag === '--yes' && !owned) {
  console.error('\nRefused: this account never proved it owns that email. Link Google to it in Settings, or confirm the email.')
  process.exit(1)
} else {
  const { admin: _old, ...others } = user.customClaims ?? {}
  await auth.setCustomUserClaims(user.uid, flag === '--yes' ? { ...others, admin: true } : others)
  console.log(flag === '--yes' ? '\nDone: this account is now the admin. Open /admin/login to start using it.' : '\nDone: admin role removed.')
}
