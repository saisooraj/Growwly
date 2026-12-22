// The AI features are for the app's owner only. The address comes from the environment:
// ADMIN_EMAIL on the server (lib/firebaseAdmin) and NEXT_PUBLIC_ADMIN_EMAIL here, because the
// browser can only see NEXT_PUBLIC_ variables. Unset means nobody is the owner.
const OWNER_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL

export function isOwner(user: { email?: string | null } | null | undefined): boolean {
  return !!OWNER_EMAIL && !!user?.email && user.email === OWNER_EMAIL
}
