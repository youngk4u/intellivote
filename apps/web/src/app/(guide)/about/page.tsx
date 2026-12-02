import { Icon } from "@/components/Icon";

export default function AboutPage() {
  return (
    <div className="space-y-4">
      <header className="ivCard p-5">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accentSoft text-accent">
          <Icon name="info" size={22} />
        </span>
        <h1 className="mt-3 text-xl font-semibold">How recommendations work</h1>
      </header>

      <article className="ivCard p-5 text-sm leading-relaxed text-ink/85">
        <p>
          For every policy topic where you&apos;ve set a stance and the candidate has a documented
          position, we compute how close your stance is to theirs (an &ldquo;agreement&rdquo; from 0 to 1),
          multiply by how important you said the topic is, sum those weighted contributions, divide by
          the total weight of the issues with evidence, and convert to a 0–100 score.
        </p>
        <p className="mt-3">
          No coefficient is ever applied for a candidate&apos;s party, name, donor list, or anything
          else. Topics you didn&apos;t rate are not counted. Every candidate stance has at least one
          source citation to count toward a match. If agreement on a dealbreaker falls below 50%, the overall score is capped at 39%.
        </p>
      </article>

      <article className="ivCard p-5 text-sm">
        <h2 className="text-base font-semibold">Pro/con community arguments</h2>
        <p className="mt-1 text-ink/85">
          Arguments are tagged Support or Oppose at submission. We surface the top arguments from each
          side using a Wilson lower-bound on upvotes, so a few highly-upvoted posts don&apos;t crowd
          out a balanced view. Every candidate page shows a balance score.
        </p>
      </article>

      <article className="ivCard p-5 text-sm">
        <h2 className="text-base font-semibold">Ads</h2>
        <p className="mt-1 text-ink/85">
          A labeled placement rotates among participating candidates in the same race. Every campaign gets the same format. Spending, party, and voter preferences play no role in rotation. Delivery counts appear on the
          <a className="ml-1 text-accent underline" href="/transparency">trust dashboard</a>.
        </p>
      </article>
    </div>
  );
}
