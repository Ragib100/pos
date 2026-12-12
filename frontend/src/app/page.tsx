import { LandingRedirect } from "@/components/session/landing-redirect";

/** "/" opens the landing page of the signed-in role, or sign-in (PAGES.md section 2). */
export default function HomePage() {
  return <LandingRedirect />;
}
