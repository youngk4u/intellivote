import { redirect } from "next/navigation";
import { getSessionUser } from "@/auth";
import { prisma } from "@iv/db";

async function affirmAge(formData: FormData) {
  "use server";
  const user = await getSessionUser();
  const eighteen = formData.get("eighteen");
  if (!user || eighteen !== "yes") return;
  await prisma.user.update({
    where: { id: user.id },
    data: { ageVerifiedAt: new Date() },
  });
  redirect("/app");
}

export default async function AgeGate() {
  const user = await getSessionUser();
  if (!user) redirect("/auth/signin");
  if (user.ageVerifiedAt) redirect("/app");

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-lg bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold">Quick check</h1>
      <p className="text-sm text-slate-700">
        You must be at least 18 years old to set political preferences and submit pro/con
        arguments. This is a self-affirmation; we do not store any government ID.
      </p>
      <form action={affirmAge} className="space-y-3">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="eighteen" value="yes" required className="mt-1" />
          <span>I affirm that I am 18 years of age or older.</span>
        </label>
        <button
          type="submit"
          className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white"
        >
          Continue
        </button>
      </form>
    </div>
  );
}
