import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="min-h-screen bg-bg-primary text-text-primary grid place-items-center px-6">
      <SignIn />
    </div>
  );
}

