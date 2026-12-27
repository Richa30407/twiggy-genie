import {
  ArrowRight,
  Lock,
  ShieldCheck,
  Sparkles,
  Store,
  Terminal,
  Wallet
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

const GUARANTEES = [
  {
    icon: ShieldCheck,
    title: "Explicit diet & allergen gates",
    body: "Vegetarian, Jain, Eggetarian (strictly meat-free even for egg-containing non-veg dishes), and all 7 canonical allergens enforced in backend code."
  },
  {
    icon: Wallet,
    title: "Zero-fee budget enforcement",
    body: "No taxes, delivery fees, or platform charges. Every cart addition is checked deterministically against your maximum payable budget."
  },
  {
    icon: Lock,
    title: "Human confirmation required",
    body: "Genie never places an order autonomously. Every checkout shows a complete preview and requires an explicit Confirm & Place Order click."
  },
  {
    icon: Terminal,
    title: "Works with any MCP assistant",
    body: "The exact same 8 MCP tools at /mcp power Genie AI, Claude Desktop, Cursor, and MCP Inspector via per-user SHA-256 Bearer tokens."
  }
];

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
      <section className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="space-y-6 lg:col-span-6">
          <h1 className="text-4xl font-extrabold tracking-[-0.03em] text-ink sm:text-5xl lg:leading-[1.08]">
            Order safely with natural language, from any AI assistant.
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-ink-muted sm:text-lg">
            Discover 120 real kitchens and 3,000 dishes across 6 Indian cities over{" "}
            <span className="font-mono text-sm font-medium text-ink">/mcp</span>. Backed
            by deterministic allergy, dietary, budget, prompt-injection, and confirmation
            guardrails.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link href="/genie" className="btn-primary px-5 py-3 text-sm" id="cta-genie">
              <Sparkles className="h-4 w-4" />
              Order with Genie AI
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/restaurants"
              className="btn-secondary px-5 py-3 text-sm"
              id="cta-browse"
            >
              <Store className="h-4 w-4" />
              Browse restaurants
            </Link>
          </div>
          <div className="grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6">
            <div>
              <p className="text-2xl font-extrabold tracking-tight text-ink">120</p>
              <p className="text-xs font-medium text-ink-subtle">Verified kitchens</p>
            </div>
            <div>
              <p className="text-2xl font-extrabold tracking-tight text-ink">3,000</p>
              <p className="text-xs font-medium text-ink-subtle">Tagged dishes</p>
            </div>
            <div>
              <p className="text-2xl font-extrabold tracking-tight text-safe">₹0</p>
              <p className="text-xs font-medium text-ink-subtle">Fees & taxes</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-3xl border border-line bg-surface p-2 shadow-lifted">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl">
              <Image
                src="/images/hero-feast.jpg"
                alt="Masala dosa, saffron rice, paneer curry, and chutneys on warm linen"
                fill
                priority
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="mt-16 grid gap-5 sm:grid-cols-2 lg:mt-24 lg:grid-cols-4">
        {GUARANTEES.map((g) => {
          const Icon = g.icon;
          return (
            <div key={g.title} className="card space-y-3 p-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-spice-soft text-spice">
                <Icon className="h-5 w-5" />
              </span>
              <h2 className="text-[15px] font-bold tracking-tight text-ink">{g.title}</h2>
              <p className="text-sm leading-relaxed text-ink-muted">{g.body}</p>
            </div>
          );
        })}
      </section>

      <section className="card mt-16 flex flex-col items-start justify-between gap-6 p-7 sm:flex-row sm:items-center lg:mt-20">
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold tracking-tight text-ink">
            Ready to connect Claude Desktop, Cursor, or MCP Inspector?
          </h2>
          <p className="text-sm text-ink-muted">
            Create an account, configure your dietary and allergen profile, and mint a
            scoped Bearer token inside your Profile page.
          </p>
        </div>
        <Link href="/signup" className="btn-primary shrink-0 px-5 py-3">
          Create your account
          <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}
