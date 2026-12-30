import { HomeShell } from "@/components/HomeShell";
import { Bone, Outline } from "@/components/ui/Outline";

export default function LoadingProfile() {
  return (
    <HomeShell activeTab="profile" title="Travel profile" narrow>
      <Outline className="mt-6 space-y-4">
        {[0, 1, 2].map((card) => (
          <Bone key={card} className="h-44 rounded-2xl" />
        ))}
      </Outline>
    </HomeShell>
  );
}
