import { redirect } from 'next/navigation'

// Tasks became Plans (in Planning): old links and home-screen bookmarks land there
export default function TasksPage() {
  redirect('/planning/plans')
}
