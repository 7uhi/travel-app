import { HomeShell } from "@/components/HomeShell";
import { Bone, Outline } from "@/components/ui/Outline";

export default function LoadingTrips() {
  return (
    <HomeShell activeTab="trips" title="Your trips">
      <Outline className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((card) => (
          <Bone key={card} className="h-64 rounded-2xl" />
        ))}
      </Outline>
    </HomeShell>
  );
}
