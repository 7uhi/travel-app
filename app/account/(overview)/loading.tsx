import { HomeShell } from "@/components/HomeShell";
import { Bone, Outline } from "@/components/ui/Outline";

export default function LoadingAccount() {
  return (
    <HomeShell activeTab="account" title="Your account" narrow>
      <Outline className="mt-6 space-y-8">
        <Bone className="h-40 rounded-2xl" />
        <Bone className="h-44 rounded-2xl" />
        <Bone className="h-64 rounded-2xl" />
      </Outline>
    </HomeShell>
  );
}
