import Link from "next/link";

/** Small links at the bottom of every page. */
export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-neutral-200 px-4 py-6 text-sm text-neutral-500 dark:border-neutral-800">
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-6 gap-y-2" aria-label="Site">
        <Link href="/" className="font-semibold text-neutral-700 hover:underline dark:text-neutral-300">
          RecDraft
        </Link>
        <Link href="/about" className="hover:underline">
          About
        </Link>
        <Link href="/contact" className="hover:underline">
          Contact
        </Link>
        <Link href="/contact?topic=problem" className="hover:underline">
          Report a problem
        </Link>
      </nav>
    </footer>
  );
}
