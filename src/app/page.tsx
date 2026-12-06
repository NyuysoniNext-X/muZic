import PlayerApp from "@/components/PlayerApp";
import { getLocalLibrary, type LocalLibraryPayload } from "@/lib/localLibrary";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const library = await getLocalLibrary();
  return <PlayerApp initial={library} />;
}
